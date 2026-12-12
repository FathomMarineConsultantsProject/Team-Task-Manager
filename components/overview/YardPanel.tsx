"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { LayoutGroup, motion, MotionConfig } from "motion/react";
import { Minus, Plus } from "lucide-react";
import { YARD_COLORS, type YardProject } from "@/components/overview/yardModel";

// three.js is only downloaded on the page that draws the yard.
const Yard = dynamic(() => import("@/components/overview/Yard"), {
  ssr: false,
  loading: () => <p className="flex h-full items-center justify-center text-sm text-slate-500">Loading the 3D view…</p>,
});

type View = "all" | "late" | "mine";
const VIEWS: { key: View; label: string }[] = [
  { key: "all", label: "All projects" },
  { key: "late", label: "With late tasks" },
  { key: "mine", label: "Where I have work" },
];
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";

function hasWebGL() {
  const canvas = document.createElement("canvas");
  return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
}

export function YardPanel({ projects, mineIds }: { projects: YardProject[]; mineIds: Set<string> }) {
  const router = useRouter();
  const [view, setView] = useState<View>("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [webgl, setWebgl] = useState(true);
  useEffect(() => setWebgl(hasWebGL()), []);

  const matches = (project: YardProject) => (view === "late" ? project.overdue > 0 : view === "mine" ? mineIds.has(project.id) : true);
  // Stacks keep their places when the filter changes; the others turn pale.
  const staged = useMemo(() => projects.map((project) => ({ ...project, faded: !matches(project) })), [projects, view, mineIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const listed = staged.filter((project) => !project.faded);
  const active = projects.find((project) => project.id === activeId);
  const open = (id: string) => router.push(`/dashboard/projects/${id}`);

  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby="yard-title" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <div>
            <h2 id="yard-title" className="text-base font-semibold text-slate-900">Project yard</h2>
            <p className="text-sm text-slate-500">Each stack is a project.</p>
          </div>
          <LayoutGroup>
            <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
              {VIEWS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={view === item.key}
                  onClick={() => setView(item.key)}
                  className={`relative h-8 rounded-md px-3 text-xs font-medium ${focusRing} ${view === item.key ? "text-white" : "text-slate-600 hover:text-slate-900"}`}
                >
                  {view === item.key && (
                    <motion.span layoutId="yard-view" className="absolute inset-0 rounded-md bg-slate-900" transition={{ type: "spring", duration: 0.35, bounce: 0.15 }} />
                  )}
                  <span className="relative">{item.label}</span>
                </button>
              ))}
            </div>
          </LayoutGroup>
        </div>

        <div className="grid lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="relative h-[340px] bg-[var(--yard-bg)] sm:h-[480px]">
            {webgl ? (
              <Yard projects={staged} activeId={activeId} onHover={setActiveId} onOpen={open} zoom={zoom} />
            ) : (
              <p className="flex h-full items-center justify-center px-6 text-center text-sm text-slate-600">
                This browser can&apos;t draw the 3D view. The project list has the same numbers.
              </p>
            )}

            {active && (
              <div className="pointer-events-none absolute left-3 top-3 max-w-[260px] rounded-lg bg-slate-900 px-3 py-2 text-white shadow-lg">
                <p className="text-sm font-semibold leading-snug">{active.name}</p>
                <p className="mt-1 text-xs text-slate-200">
                  {active.overdue} late, {active.open} open, {active.done} done
                </p>
              </div>
            )}

            <ul className="absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-700">
              {([["Late", YARD_COLORS.overdue], ["Open", YARD_COLORS.open], ["Done", YARD_COLORS.done]] as const).map(([label, color]) => (
                <li key={label} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2.5 w-3.5 rounded-[2px]" style={{ background: color }} />
                  {label}
                </li>
              ))}
              <li className="text-slate-500">
                {Math.max(1, Math.ceil(Math.max(0, ...projects.map((p) => p.done + p.open + p.overdue)) / 40)) === 1
                  ? "1 container = 1 task"
                  : `1 container ≈ ${Math.ceil(Math.max(...projects.map((p) => p.done + p.open + p.overdue)) / 40)} tasks`}
              </li>
            </ul>

            <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
              <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2.6, z * 1.25))} className={`flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-50 ${focusRing}`}>
                <Plus size={16} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, z / 1.25))} className={`flex h-9 w-9 items-center justify-center border-t border-slate-200 text-slate-700 hover:bg-slate-50 ${focusRing}`}>
                <Minus size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <ul className="max-h-[320px] overflow-y-auto border-t border-slate-200 lg:max-h-[480px] lg:border-l lg:border-t-0">
            {listed.length === 0 && <li className="px-4 py-6 text-sm text-slate-500">No projects match this view.</li>}
            {listed.map((project) => {
              const total = project.done + project.open + project.overdue;
              return (
                <motion.li key={project.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="border-b border-slate-100">
                  <Link
                    href={`/dashboard/projects/${project.id}`}
                    onPointerEnter={() => setActiveId(project.id)}
                    onPointerLeave={() => setActiveId(null)}
                    onFocus={() => setActiveId(project.id)}
                    onBlur={() => setActiveId(null)}
                    className={`block px-4 py-3 focus-visible:-outline-offset-2 ${focusRing} ${activeId === project.id ? "bg-slate-100" : ""}`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-medium text-slate-900">{project.name}</span>
                      <span className={`shrink-0 text-xs tabular-nums ${project.overdue ? "font-semibold text-red-600" : "text-slate-500"}`}>
                        {project.overdue ? `${project.overdue} late` : total ? `${Math.round((project.done / total) * 100)}% done` : "No tasks"}
                      </span>
                    </span>
                    <span aria-hidden="true" className="mt-2 flex h-1.5 gap-px overflow-hidden rounded-full bg-slate-100">
                      {total > 0 &&
                        ([["done", project.done], ["open", project.open], ["overdue", project.overdue]] as const).map(([key, value]) =>
                          value ? <span key={key} style={{ width: `${(value / total) * 100}%`, background: YARD_COLORS[key] }} /> : null,
                        )}
                    </span>
                    <span className="sr-only">
                      {project.overdue} late, {project.open} open, {project.done} done
                    </span>
                  </Link>
                </motion.li>
              );
            })}
          </ul>
        </div>
      </section>
    </MotionConfig>
  );
}
