// Building a report reads most of the database. Screens opened together share one
// build, and it is kept for five minutes. Refresh asks for a new one.
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildReport, type Period, type Report } from "@/lib/performance";

const cache = new Map<Period, { at: number; report: Promise<Report> }>();

export function getReport(db: SupabaseClient, period: Period, fresh = false) {
  const kept = cache.get(period);
  // Even Refresh reuses one built in the last few seconds.
  if (kept && Date.now() - kept.at < (fresh ? 10_000 : 300_000)) return kept.report;
  const report = buildReport(db, period);
  const entry = { at: Date.now(), report };
  cache.set(period, entry);
  report.catch(() => cache.get(period) === entry && cache.delete(period));
  return report;
}

export const clearReports = () => cache.clear();
