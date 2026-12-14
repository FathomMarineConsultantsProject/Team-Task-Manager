// Building a report reads most of the database. Screens opened together share one
// build, and it is kept for five minutes. Refresh asks for a new one.
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildReport, type Period, type Report } from "@/lib/performance";

const cache = new Map<string, { at: number; report: Promise<Report> }>();

export function getReport(db: SupabaseClient, period: Period, fresh = false, fmcOnly = false) {
  const key = `${period}:${fmcOnly}`;
  const kept = cache.get(key);
  // Even Refresh reuses one built in the last few seconds.
  if (kept && Date.now() - kept.at < (fresh ? 10_000 : 300_000)) return kept.report;
  const report = buildReport(db, period, fmcOnly);
  const entry = { at: Date.now(), report };
  cache.set(key, entry);
  report.catch(() => cache.get(key) === entry && cache.delete(key));
  return report;
}

export const clearReports = () => cache.clear();
