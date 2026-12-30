"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";

type Request = {
  id: string; taskId: string; projectId: string; task: string; project: string; requestedBy: string;
  currentEnd: string | null; proposedEnd: string; reason: string; status: "pending" | "approved" | "rejected";
  decidedBy: string | null; decidedAt: string | null; note: string | null; review: string | null; reviewedBy: string | null; createdAt: string;
};
type Loaded = { canDecide: boolean; requests: Request[] };

const day = (value: string | null) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "No date";
const STATUS: Record<Request["status"], string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-100 text-red-700",
};

function ReviewBox({ request, value, onChange, onSave, busy, canDecide }: { request: Request; value: string | undefined; onChange: (v: string) => void; onSave: () => void; busy: boolean; canDecide: boolean }) {
  if (!canDecide) return request.review ? <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-slate-700"><span className="font-semibold">Review from {request.reviewedBy ?? "the CEO"}:</span> {request.review}</p> : null;
  return (
    <div className="mt-3 flex flex-wrap items-start gap-2">
      <textarea
        aria-label={`Review for ${request.requestedBy} about ${request.task}`}
        value={value ?? request.review ?? ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Leave a review for them (optional)"
        maxLength={1000}
        rows={2}
        className="min-w-[12rem] flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
      />
      <button type="button" disabled={busy || !(value ?? "").trim()} onClick={onSave} className="min-h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">Save review</button>
    </div>
  );
}

export default function DueDateRequestsPage() {
  const { supabase } = useAppData();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reviews, setReviews] = useState<Record<string, string>>({});

  const token = useCallback(async () => (await supabase.auth.getSession()).data.session?.access_token ?? "", [supabase]);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/due-date-requests", { headers: { Authorization: `Bearer ${await token()}` }, cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not load the requests.");
      setData(result as Loaded);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the requests.");
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const answer = async (id: string, decision?: "approve" | "reject") => {
    setBusy(id);
    setError("");
    try {
      const response = await fetch(`/api/due-date-requests/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: decision ? notes[id] ?? "" : undefined, review: reviews[id] ?? undefined }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not save the answer.");
      setReviews((current) => { const next = { ...current }; delete next[id]; return next; });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the answer.");
    } finally {
      setBusy(null);
    }
  };

  const pending = data?.requests.filter((r) => r.status === "pending") ?? [];
  const decided = data?.requests.filter((r) => r.status !== "pending") ?? [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Date requests</h1>
      {error && <p role="alert" className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!data && !error && <div role="status" className="h-40 rounded-2xl bg-slate-100 motion-safe:animate-pulse"><span className="sr-only">Loading</span></div>}
      {data && (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-700">{data.canDecide ? "Waiting for you" : "Waiting for the CEO"} ({pending.length})</h2>
            {!pending.length && <p className="rounded-2xl border border-slate-200 bg-white px-4 py-6 text-sm text-slate-500">No requests are waiting.</p>}
            {pending.map((r) => (
              <article key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link href={`/project/${r.projectId}/board`} className="font-semibold text-slate-900 hover:underline">{r.task}</Link>
                    <p className="text-xs text-slate-500">{r.project}{data.canDecide ? ` · asked by ${r.requestedBy}` : ""}</p>
                  </div>
                  <p className="text-sm text-slate-700"><span className="text-slate-500">{day(r.currentEnd)}</span> to <strong>{day(r.proposedEnd)}</strong></p>
                </div>
                <p className="mt-3 whitespace-pre-wrap rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">{r.reason}</p>
                <ReviewBox request={r} value={reviews[r.id]} onChange={(v) => setReviews((c) => ({ ...c, [r.id]: v }))} onSave={() => void answer(r.id)} busy={busy === r.id} canDecide={data.canDecide} />
                {data.canDecide && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      aria-label={`Note to ${r.requestedBy} about ${r.task}`}
                      value={notes[r.id] ?? ""}
                      onChange={(e) => setNotes((current) => ({ ...current, [r.id]: e.target.value }))}
                      placeholder="Add a note (optional)"
                      maxLength={500}
                      className="min-h-10 min-w-[12rem] flex-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-900"
                    />
                    <button type="button" disabled={busy === r.id} onClick={() => void answer(r.id, "reject")} className="min-h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">Reject</button>
                    <button type="button" disabled={busy === r.id} onClick={() => void answer(r.id, "approve")} className="min-h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">Approve and change the date</button>
                  </div>
                )}
              </article>
            ))}
          </section>
          {!!decided.length && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-700">Answered</h2>
              {decided.map((r) => (
                <article key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link href={`/project/${r.projectId}/board`} className="font-semibold text-slate-900 hover:underline">{r.task}</Link>
                      <p className="text-xs text-slate-500">{r.project}{data.canDecide ? ` · asked by ${r.requestedBy}` : ""}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[r.status]}`}>{r.status === "approved" ? "Approved" : "Rejected"}{r.decidedBy ? ` by ${r.decidedBy}` : ""}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-700"><span className="text-slate-500">{day(r.currentEnd)}</span> to <strong>{day(r.proposedEnd)}</strong></p>
                  <p className="mt-1 text-sm text-slate-600">{r.reason}</p>
                  {r.note && <p className="mt-1 text-sm text-slate-500">Note: {r.note}</p>}
                  <ReviewBox request={r} value={reviews[r.id]} onChange={(v) => setReviews((c) => ({ ...c, [r.id]: v }))} onSave={() => void answer(r.id)} busy={busy === r.id} canDecide={data.canDecide} />
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
