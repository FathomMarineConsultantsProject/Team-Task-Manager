// Kept apart from the 3D code so the page can use these without loading three.js.
// CSS variables for the page; the 3D scene needs real values and takes them from Yard.tsx.
export const YARD_COLORS = { done: "var(--yard-done)", open: "var(--yard-open)", overdue: "var(--yard-late)" } as const;

export type YardProject = { id: string; name: string; done: number; open: number; overdue: number; faded?: boolean };
