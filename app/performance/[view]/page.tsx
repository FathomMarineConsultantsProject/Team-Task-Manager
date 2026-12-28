"use client";

import { notFound, useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { VIEWS, type Save } from "@/components/performance/views";
import { FmcSwitch, useFmcOnly } from "@/components/ui/FmcSwitch";
import type { Period, Report } from "@/lib/performance";
import { useIsSuperAdmin, usePerformanceApi } from "@/lib/performanceClient";

const LABELS: Record<Period, string> = { today: "Today", week: "This week", month: "This month", quarter: "This quarter", year: "This year", all: "All time" };
// Reports take a few seconds to build, so switching screens reuses the last one for five minutes.
const cache = new Map<string, { at: number; report: Report }>();

export default function PerformancePage() {
  const { view } = useParams<{ view: string }>();
  const screen = VIEWS[view];
  const allowed = useIsSuperAdmin();
  const call = usePerformanceApi();
  const [chosen, setChosen] = useState<Period>("month");
  const period: Period = view === "today" ? "today" : screen?.period ? chosen : "month";
  const fmcOnly = useFmcOnly();
  const key = `${period}:${fmcOnly}`;
  // Kept with its key, so a report for the other choice is never shown.
  const [loaded, setLoaded] = useState<{ key: string; report: Report } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    async (fresh = false) => {
      const kept = cache.get(key);
      if (!fresh && kept && Date.now() - kept.at < 300_000) return setLoaded({ key, report: kept.report });
      setError("");
      try {
        const next = await call<Report>(`/api/performance?period=${period}${fmcOnly ? "&team=fmc" : ""}${fresh ? "&fresh=1" : ""}`);
        cache.set(key, { at: Date.now(), report: next });
        setLoaded({ key, report: next });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not load the report.");
      }
    },
    // `call` is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  useEffect(() => {
    if (allowed !== false) void load();
  }, [allowed, load]);

  const save: Save = async (body) => {
    try {
      await call("/api/performance", body);
      cache.clear();
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save.");
    }
  };

  if (!screen) notFound();
  if (allowed === false) return <p className="text-sm text-slate-600">Only the super admin can see performance reports.</p>;
  const shown = loaded?.key === key ? loaded.report : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{screen.title}</h1>
        <div className="flex flex-wrap gap-2">
          <FmcSwitch />
          {screen.period && (
            <select aria-label="Period" value={chosen} onChange={(e) => setChosen(e.target.value as Period)} className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-900">
              {(Object.keys(LABELS) as Period[]).map((key) => <option key={key} value={key}>{LABELS[key]}</option>)}
            </select>
          )}
          <button type="button" onClick={() => void load(true)} className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50">Refresh</button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-700">{error}</p>}
      {shown?.setupNeeded && (
        <p role="status" className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-800">
          Some settings can&apos;t be saved yet. Run database-sql/performance_module.sql in Supabase.
        </p>
      )}
      {shown ? screen.render({ r: shown, save }) : !error && (
        <div role="status" className="space-y-4">
          <span className="sr-only">Building the report</span>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />)}
          </div>
          <div className="h-64 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />
        </div>
      )}
    </div>
  );
}
