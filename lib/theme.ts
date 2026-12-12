"use client";

import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";

// The inline script in app/layout.tsx reads this same key before the first paint.
const THEME_KEY = "theme";
const CHANGED = "themechange";

export const asTheme = (value: unknown): Theme => (value === "light" ? "light" : "dark");

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private windows can refuse storage. The choice still applies to this page.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener(CHANGED, onChange);
      return () => window.removeEventListener(CHANGED, onChange);
    },
    () => asTheme(document.documentElement.dataset.theme),
    () => "dark",
  );
}
