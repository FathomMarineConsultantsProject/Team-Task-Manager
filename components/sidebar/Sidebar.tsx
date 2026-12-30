'use client';
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, LogOut } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useIsSuperAdmin } from "@/lib/performanceClient";

// Line icons, one path each.
const ICONS = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  check: "M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  gauge: "M4 18a8 8 0 1 1 16 0M12 18l4-6",
  people: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.8",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 8h6M9 11h6M9 8c5 0 5 6 0 6l5 4",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  stop: "M12 3l9 16H3zM12 10v4M12 17v.01",
  flow: "M4 6h6v5H4zM14 13h6v5h-6zM10 8.500h4a3 3 0 0 1 3 3V13",
  load: "M5 20V12h4v8zM10 20V4h4v16zM15 20v-6h4v6z",
  cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-2-4-2 1-2-1V4H9v3L7 8 5 7l-2 4 2 1v0l-2 1 2 4 2-1 2 1v3h6v-3l2-1 2 1 2-4-2-1z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  route: "M4 6h9M8 12h12M4 18h7",
  table: "M4 5h16v14H4zM4 10h16M10 10v9",
  box: "M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10",
  done: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6",
  chart: "M4 20V11M10 20V5M16 20v-8M21 20H3",
  doc: "M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h4",
};

type NavLink = { label: string; href: string; icon: keyof typeof ICONS };
type NavGroup = { heading: string; tile: string; activeTile: string; links: NavLink[] };

const myWork: NavGroup = {
  heading: "My work",
  tile: "bg-sky-100 text-sky-700",
  activeTile: "bg-sky-500 text-black",
  links: [{ label: "Home", href: "/dashboard", icon: "home" }, { label: "My checklist", href: "/checklist", icon: "check" }, { label: "My progress", href: "/my-progress", icon: "chart" }, { label: "Date requests", href: "/due-date-requests", icon: "clock" }],
};
const performance: NavGroup = {
  heading: "Performance",
  tile: "bg-violet-100 text-violet-700",
  activeTile: "bg-violet-500 text-black",
  links: [
    { label: "Today", href: "/performance/today", icon: "clock" },
    { label: "Command centre", href: "/performance/command", icon: "gauge" },
    { label: "Team and peers", href: "/performance/team", icon: "people" },
    { label: "Project performance", href: "/performance/projects", icon: "trend" },
    { label: "Hours and cost", href: "/performance/hours", icon: "coin" },
    { label: "Quality and rework", href: "/performance/quality", icon: "shield" },
    { label: "Blockers and delays", href: "/performance/blockers", icon: "stop" },
    { label: "Workflow", href: "/performance/workflow", icon: "flow" },
    { label: "Capacity", href: "/performance/capacity", icon: "load" },
    { label: "Benchmarks", href: "/performance/benchmarks", icon: "grid" },
    { label: "Forecasts", href: "/performance/forecasts", icon: "route" },
    { label: "Meetings", href: "/performance/meetings", icon: "doc" },
    { label: "Setup", href: "/performance/setup", icon: "cog" },
  ],
};
const delivery: NavGroup = {
  heading: "Delivery",
  tile: "bg-emerald-100 text-emerald-700",
  activeTile: "bg-emerald-500 text-black",
  links: [
    { label: "Projects", href: "/dashboard/projects", icon: "grid" },
    { label: "Timeline", href: "/roadmap", icon: "route" },
    { label: "All tasks", href: "/spreadsheet", icon: "table" },
    { label: "Backlog", href: "/backlog", icon: "box" },
    { label: "Completed projects", href: "/completed", icon: "done" },
  ],
};
const insights: NavGroup = {
  heading: "Insights",
  tile: "bg-amber-100 text-amber-800",
  activeTile: "bg-amber-500 text-black",
  links: [
    { label: "Statistics", href: "/dashboard/reports", icon: "chart" },
    { label: "Report generator", href: "/dashboard/reports?tab=report", icon: "doc" },
  ],
};

export default function Sidebar({ isOpen, onNavigate }: { isOpen: boolean; onNavigate: () => void }) {
  const pathname = usePathname() || "/dashboard";
  const tab = useSearchParams().get("tab");
  const isReportGenerator = tab === "report" || tab === "ai";
  const { profile, logout, projects } = useAppData();
  const isAdmin = (profile?.system_role ?? profile?.role ?? "").toLowerCase() === "admin";
  const isSuperAdmin = useIsSuperAdmin();
  const groups: NavGroup[] = [
    isSuperAdmin === false ? { ...myWork, links: [...myWork.links, { label: "Team and peers", href: "/team", icon: "people" as const }] } : myWork,
    ...(isSuperAdmin ? [performance] : []),
    delivery,
    isAdmin ? { ...insights, links: [...insights.links, { label: "Team updates", href: "/dashboard/employees", icon: "people" }] } : insights,
  ];

  // Which sections are open, remembered on this device.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      setChosen(JSON.parse(localStorage.getItem("navSections") ?? "{}"));
    } catch {
      // A damaged value just means the defaults.
    }
  }, []);
  const toggle = (heading: string, open: boolean) => {
    const next = { ...chosen, [heading]: open };
    setChosen(next);
    localStorage.setItem("navSections", JSON.stringify(next));
  };

  const isActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    if (href === "/dashboard/projects") return pathname.startsWith("/dashboard/projects") || pathname.startsWith("/project/");
    if (href === "/dashboard/reports") return pathname === "/dashboard/reports" && !isReportGenerator;
    if (href === "/dashboard/reports?tab=report") return pathname === "/dashboard/reports" && isReportGenerator;
    return pathname.startsWith(href);
  };

  return (
    <aside
      id="main-navigation"
      className={`fixed inset-y-0 left-0 z-40 flex w-[236px] flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-r border-slate-200 bg-white px-3 py-4 transition-transform duration-200 motion-reduce:transition-none lg:visible lg:translate-x-0 ${
        isOpen ? "visible translate-x-0" : "invisible -translate-x-full"
      }`}
    >
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex shrink-0 items-center gap-3 rounded-md px-2 pb-4 pt-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
      >
        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
          <rect width="28" height="28" rx="6" fill="var(--logo)" />
          <path d="M7 17h14l-2.2 4H9.2z" fill="var(--logo-ink)" />
          <path d="M14 6v10M14 6l5 7h-5z" fill="var(--logo-ink)" />
        </svg>
        <span className="leading-tight">
          <span className="block text-sm font-semibold text-slate-900">Task Manager</span>
          <span className="block text-xs text-slate-500">Fathom Marine</span>
        </span>
      </Link>

      <nav aria-label="Main" className="flex flex-col">
        {groups.map((group) => {
          const holdsPage = group.links.some((link) => isActive(link.href));
          // Performance is long, so it starts closed until you are in it.
          const open = chosen[group.heading] ?? (group.heading !== "Performance" || holdsPage);
          const id = `nav-${group.heading.replace(" ", "-")}`;
          return (
            <div key={group.heading} className="border-t border-slate-200 py-2 first:border-t-0">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={id}
                onClick={() => toggle(group.heading, !open)}
                className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
              >
                {group.heading}
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${group.tile}`}>{group.links.length}</span>
                <ChevronDown size={15} aria-hidden="true" className={`ml-auto transition-transform duration-200 motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} />
              </button>
              <div id={id} className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]"}`}>
                <ul className="min-h-0 space-y-1 overflow-hidden">
                  {group.links.map(({ label, href, icon }) => {
                    const active = isActive(href);
                    return (
                      <li key={href}>
                        <Link
                          href={href}
                          onClick={onNavigate}
                          aria-current={active ? "page" : undefined}
                          className={`flex h-10 items-center gap-3 rounded-xl px-2 text-sm focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-blue-400 ${
                            active ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-600 hover:bg-slate-100/60 hover:text-slate-900"
                          }`}
                        >
                          <span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${active ? group.activeTile : group.tile}`}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d={ICONS[icon]} />
                            </svg>
                          </span>
                          {label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-slate-200 px-2 pt-3">
        <div className="flex items-center gap-3 rounded-xl bg-slate-100 p-2.5">
          <Avatar userId={profile?.id} name={profile?.name} email={profile?.email} avatarUrl={profile?.avatar_url} size="sm" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold text-slate-900">{profile?.name ?? profile?.email}</span>
            <span className="block truncate text-xs text-slate-500">
              {isSuperAdmin ? "Super admin" : isAdmin ? "Admin" : "Member"}, {projects.length} {projects.length === 1 ? "project" : "projects"}
            </span>
          </span>
        </div>
        <button
          type="button"
          onClick={logout}
          className="mt-2 flex min-h-10 items-center gap-2 px-2 text-sm text-slate-600 hover:text-slate-900 sm:hidden"
        >
          <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
          Log out
        </button>
      </div>
    </aside>
  );
}
