"use client";

import { isValidElement, useState, type ReactNode } from "react";
import Paged from "@/components/ui/Paged";
import { helpFor, type Help } from "@/lib/metricHelp";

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

/** A small blue question mark. Press it to read what the figure is and how it is worked out. */
function useHelpMark(title: string, extra?: ReactNode, onWhite = true) {
  const [open, setOpen] = useState(false);
  const help: Help | null = helpFor(title);
  if (!help) return { button: null, note: null };
  const button = (
    <button
      type="button"
      aria-label={`How ${title} is worked out`}
      aria-expanded={open}
      onClick={() => setOpen((value) => !value)}
      className={`ml-1.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${open ? "bg-sky-700 text-white" : "bg-sky-100 text-sky-700 hover:bg-sky-200"}`}
    >
      ?
    </button>
  );
  const note = open ? (
    <div role="note" className={`mt-2 rounded-xl p-3 text-left text-sm font-normal leading-relaxed ${onWhite ? "bg-sky-50 text-slate-700" : "bg-white/80 text-slate-700"}`}>
      <p><strong className="font-semibold text-slate-900">What it is.</strong> {help.what}</p>
      <p className="mt-1"><strong className="font-semibold text-slate-900">How it is worked out.</strong> {help.how}</p>
      {extra && <p className="mt-1">{extra}</p>}
    </div>
  ) : null;
  return { button, note };
}

function StatCard({ item }: { item: { label: string; value: ReactNode; tone: Tone; note?: ReactNode; help?: ReactNode } }) {
  const { button, note } = useHelpMark(item.label, item.help, false);
  return (
    <div className={`rounded-2xl p-4 ${TONES[item.tone]}`}>
      <dt className="text-sm font-medium">{item.label}{button}</dt>
      <dd className="mt-1 text-3xl font-bold">{item.value}</dd>
      {item.note && <dd className="mt-0.5 text-xs">{item.note}</dd>}
      {note && <dd>{note}</dd>}
    </div>
  );
}

export function Stats({ items }: { items: { label: string; value: ReactNode; tone: Tone; note?: ReactNode; help?: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => <StatCard key={item.label} item={item} />)}
    </dl>
  );
}

export const Chip = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>
);

export function Panel({ title, note, help, children }: { title: string; note?: ReactNode; help?: ReactNode; children: ReactNode }) {
  const mark = useHelpMark(title, help);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">{title}{mark.button}</h2>
      {mark.note}
      {note && <p className="mt-0.5 text-sm text-slate-500">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** The words in a cell, for filtering and for the downloaded file. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (!isValidElement(node)) return "";
  const props = node.props as { value?: string; defaultValue?: string | number; initial?: string; children?: ReactNode };
  if (node.type === "select" || node.type === "input") return String(props.value ?? props.defaultValue ?? "");
  return props.initial ?? textOf(props.children);
}

function download(name: string, lines: string[][]) {
  // A leading = + - or @ would run as a formula in a spreadsheet.
  const cell = (text: string) => `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  const url = URL.createObjectURL(new Blob(["\ufeff" + lines.map((line) => line.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` });
  link.click();
  URL.revokeObjectURL(url);
}

export function Table({ head, rows, empty, search = true }: { head: string[]; rows: ReactNode[][]; empty: string; search?: boolean }) {
  const [filter, setFilter] = useState("");
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  const wanted = filter.trim().toLowerCase();
  const found = wanted ? rows.filter((row) => row.map(textOf).join(" ").toLowerCase().includes(wanted)) : rows;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {search && rows.length > 8 ? (
          <input type="search" aria-label="Filter rows" placeholder="Filter rows" value={filter} onChange={(e) => setFilter(e.target.value)} className="min-h-9 w-56 max-w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-900" />
        ) : <span />}
        <button type="button" onClick={() => download(head[0] || "table", [head, ...found.map((row) => row.map(textOf))])} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50">Download CSV</button>
      </div>
    <Paged items={found} size={25}>{(visible, more) => (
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
    </div>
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
