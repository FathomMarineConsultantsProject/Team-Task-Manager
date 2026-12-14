"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { dayOf } from "@/lib/companyDay";

type Item = { id: string; title: string; done: boolean; day: string; routine_id: string | null };
type Routine = { id: string; title: string; every_day: boolean };
type Due = { id: string; title: string | null; project_id: string; end_date: string };

const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
const nextWorkday = (day: string) => {
  let next = day;
  do next = new Date(Date.parse(`${next}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  while (isWeekend(next));
  return next;
};
const field = "min-h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-900";
const panel = "rounded-2xl border border-slate-200 bg-white p-5";

export default function ChecklistPage() {
  const { supabase, profile } = useAppData();
  const [items, setItems] = useState<Item[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [due, setDue] = useState<Due[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "setup" | "error">("loading");
  const [text, setText] = useState("");
  const [routineText, setRoutineText] = useState("");
  const [everyDay, setEveryDay] = useState(false);
  const today = dayOf(Date.now());

  const load = useCallback(async () => {
    if (!profile?.id) return;
    const extra = await supabase.from("task_assignees").select("task_id").eq("user_id", profile.id);
    const extraIds = (extra.data ?? []).map((r) => r.task_id as string).slice(0, 300);
    const tasks = await supabase
      .from("tasks")
      .select("id, title, project_id, end_date")
      .or(extraIds.length ? `assigned_to.eq.${profile.id},id.in.(${extraIds.join(",")})` : `assigned_to.eq.${profile.id}`)
      .is("completed_at", null)
      .neq("status", "done")
      .lte("end_date", today)
      .order("end_date", { ascending: false })
      .limit(20);
    setDue((tasks.data ?? []) as Due[]);

    const saved = await supabase.from("checklist_routines").select("id, title, every_day").order("created_at");
    if (saved.error) return setState(["42P01", "PGRST205"].includes(saved.error.code) ? "setup" : "error");
    const list = (saved.data ?? []) as Routine[];
    setRoutines(list);

    // Today's copy of each routine. The unique key stops doubles.
    const todays = list.filter((r) => r.every_day || !isWeekend(today));
    if (todays.length) {
      await supabase.from("checklist_items").upsert(
        todays.map((r) => ({ user_id: profile.id, routine_id: r.id, day: today, title: r.title })),
        { onConflict: "routine_id,day", ignoreDuplicates: true },
      );
    }
    const rows = await supabase.from("checklist_items").select("id, title, done, day, routine_id").gte("day", today).order("created_at");
    if (rows.error) return setState("error");
    setItems((rows.data ?? []) as Item[]);
    setState("ready");
  }, [supabase, profile?.id, today]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (change: PromiseLike<{ error: unknown }>) => {
    const { error } = await change;
    if (error) return setState("error");
    await load();
  };

  const mine = items.filter((i) => i.day === today);
  const later = items.filter((i) => i.day > today);
  const done = mine.filter((i) => i.done).length;
  const unfinished = mine.filter((i) => !i.done && !i.routine_id);
  const tomorrow = nextWorkday(today);

  if (state === "setup") {
    return <p className="text-sm text-slate-600">The checklist isn&apos;t set up yet. An administrator needs to run database-sql/performance_module.sql in Supabase.</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My checklist</h1>
        <p className="text-sm text-slate-500">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
      </div>
      {state === "error" && (
        <p role="alert" className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-700">
          Couldn&apos;t load or save your checklist. <button type="button" className="font-semibold underline" onClick={() => void load()}>Try again</button>
        </p>
      )}

      <section className={panel}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Today</h2>
          <p className="text-sm font-semibold tabular-nums text-emerald-700">{done} of {mine.length} done</p>
        </div>
        <div aria-hidden="true" className="mt-2 h-2.5 rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%` }} />
        </div>
        <ul className="mt-3 divide-y divide-slate-100">
          {mine.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2">
              <label className="flex min-h-9 flex-1 cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5 accent-emerald-500" checked={item.done} onChange={() => void run(supabase.from("checklist_items").update({ done: !item.done }).eq("id", item.id))} />
                <span className={item.done ? "text-slate-500 line-through" : "text-slate-900"}>{item.title}</span>
              </label>
              {item.routine_id ? (
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-700">Routine</span>
              ) : (
                <button type="button" className="text-sm text-slate-500 hover:text-red-700" onClick={() => void run(supabase.from("checklist_items").delete().eq("id", item.id))}>Remove</button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || !profile?.id) return;
            void run(supabase.from("checklist_items").insert({ user_id: profile.id, day: today, title: text.trim() })).then(() => setText(""));
          }}
        >
          <input aria-label="New item for today" placeholder="Add something for today" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} className={`${field} min-w-0 flex-1`} />
          <button type="submit" className="min-h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white">Add</button>
        </form>
        {unfinished.length > 0 && (
          <button
            type="button"
            className="mt-3 min-h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            onClick={() => void run(supabase.from("checklist_items").update({ day: tomorrow }).in("id", unfinished.map((i) => i.id)))}
          >
            Close the day ({unfinished.length} to the next working day)
          </button>
        )}
        {later.filter((i) => !i.routine_id).length > 0 && (
          <p className="mt-3 text-sm text-slate-500">Waiting for later: {later.filter((i) => !i.routine_id).map((i) => i.title).join(", ")}</p>
        )}
      </section>

      <section className={panel}>
        <h2 className="text-base font-semibold text-slate-900">Tasks due today or earlier</h2>
        <ul className="mt-2 divide-y divide-slate-100">
          {due.length === 0 && <li className="py-2 text-sm text-slate-500">Nothing is due.</li>}
          {due.map((task) => (
            <li key={task.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <Link href={`/project/${task.project_id}/board`} className="min-w-0 truncate text-slate-900 hover:underline">{task.title ?? "Untitled"}</Link>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${task.end_date.slice(0, 10) < today ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                {task.end_date.slice(0, 10) < today ? "Overdue" : "Today"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={panel}>
        <h2 className="text-base font-semibold text-slate-900">Routines</h2>
        <ul className="mt-2 divide-y divide-slate-100">
          {routines.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="text-slate-900">{r.title} <span className="text-slate-500">{r.every_day ? "every day" : "weekdays"}</span></span>
              <button type="button" className="text-slate-500 hover:text-red-700" onClick={() => void run(supabase.from("checklist_routines").delete().eq("id", r.id))}>Remove</button>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!routineText.trim() || !profile?.id) return;
            void run(supabase.from("checklist_routines").insert({ user_id: profile.id, title: routineText.trim(), every_day: everyDay })).then(() => setRoutineText(""));
          }}
        >
          <input aria-label="New routine" placeholder="Something you do regularly" value={routineText} onChange={(e) => setRoutineText(e.target.value)} maxLength={200} className={`${field} min-w-0 flex-1`} />
          <label className="flex min-h-10 items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={everyDay} onChange={(e) => setEveryDay(e.target.checked)} /> Weekends too
          </label>
          <button type="submit" className="min-h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-900">Add routine</button>
        </form>
      </section>
    </div>
  );
}
