"use client";

import { useSyncExternalStore } from "react";

// One choice for every screen that lists people, remembered in this browser.
const KEY = "fmc-team-only";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useFmcOnly = () =>
  useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) !== "off", () => true);

export function FmcSwitch() {
  const on = useFmcOnly();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => {
        localStorage.setItem(KEY, on ? "off" : "on");
        listeners.forEach((listener) => listener());
      }}
      className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900"
    >
      FMC team
      <span aria-hidden="true" className="relative h-5 w-9 rounded-full" style={{ background: on ? "#059669" : "#94a3b8" }}>
        <span className="absolute top-0.5 h-4 w-4 rounded-full transition-all" style={{ background: "#fff", left: on ? 18 : 2 }} />
      </span>
    </button>
  );
}
