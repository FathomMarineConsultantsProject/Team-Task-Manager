import type { ReactNode } from "react";
import Paged from "@/components/ui/Paged";

export const TONES = {
  blue: "bg-sky-100 text-sky-700",
  green: "bg-emerald-100 text-emerald-700",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-700",
  violet: "bg-violet-100 text-violet-700",
  teal: "bg-teal-100 text-teal-700",
  pink: "bg-pink-100 text-pink-700",
  grey: "bg-slate-100 text-slate-700",
} as const;
export type Tone = keyof typeof TONES;

const DOTS: Record<Tone, string> = {
  blue: "bg-sky-500", green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-red-500",
  violet: "bg-violet-500", teal: "bg-teal-500", pink: "bg-pink-500", grey: "bg-slate-400",
};

export function Stats({ items }: { items: { label: string; value: ReactNode; tone: Tone; note?: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className={`rounded-2xl p-4 ${TONES[item.tone]}`}>
          <dt className="text-sm font-medium">{item.label}</dt>
          <dd className="mt-1 text-3xl font-bold">{item.value}</dd>
          {item.note && <dd className="mt-0.5 text-xs">{item.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export const Chip = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>
);

export function Panel({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {note && <p className="mt-0.5 text-sm text-slate-500">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <Paged items={rows} size={25}>{(visible, more) => (
    <div className="max-h-[28rem] overflow-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="sticky top-0 bg-white text-xs text-slate-500">
          <tr>{head.map((h) => <th key={h} scope="col" className="border-b border-slate-200 py-2 pr-4 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {visible.map((row, i) => (
            <tr key={i} className="border-b border-slate-100 align-top">
              {row.map((cell, j) => <td key={j} className="py-2.5 pr-4 tabular-nums text-slate-700">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {more && <div className="mt-3">{more}</div>}
    </div>
    )}</Paged>
  );
}

/** Horizontal bars, one colour per row. */
export function Bars({ rows, unit = "" }: { rows: { label: string; value: number; tone: Tone }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-slate-500">Nothing to show for this period.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((row, i) => (
        <li key={`${i} ${row.label}`} className="grid grid-cols-[minmax(90px,140px)_minmax(0,1fr)_64px] items-center gap-3 text-sm">
          <span className="truncate text-slate-600" title={row.label}>{row.label}</span>
          <span aria-hidden="true" className="h-4 rounded-full bg-slate-100">
            <span className={`block h-full rounded-full ${DOTS[row.tone]}`} style={{ width: `${(row.value / max) * 100}%` }} />
          </span>
          <span className="text-right font-semibold tabular-nums text-slate-900">{row.value}{unit}</span>
        </li>
      ))}
    </ul>
  );
}
