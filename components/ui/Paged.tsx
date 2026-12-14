"use client";

import { useState, type ReactNode } from "react";

/** Draws a long list a page at a time, so the browser isn't building thousands of rows at once. */
export default function Paged<T>({ items, size, children }: { items: T[]; size: number; children: (visible: T[], more: ReactNode) => ReactNode }) {
  const [limit, setLimit] = useState(size);
  const left = items.length - limit;
  return children(
    items.slice(0, limit),
    left > 0 ? (
      <button type="button" onClick={() => setLimit(limit + size)} className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50">
        Load more ({left} left)
      </button>
    ) : null,
  );
}
