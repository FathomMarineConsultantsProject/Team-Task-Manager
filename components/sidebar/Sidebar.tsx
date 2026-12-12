'use client';
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LogOut } from "lucide-react";
import { useAppData } from "@/components/providers/AppDataProvider";

// Line icons, one path each.
const ICONS = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  route: "M4 6h9M8 12h12M4 18h7",
  table: "M4 5h16v14H4zM4 10h16M10 10v9",
  box: "M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10",
  chart: "M4 20V11M10 20V5M16 20v-8M21 20H3",
  doc: "M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h4",
  people: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.8",
};

type NavLink = { label: string; href: string; icon: string };
type NavGroup = { heading: string; links: NavLink[] };

const mainGroups: NavGroup[] = [
  { heading: "My work", links: [{ label: "Dashboard", href: "/dashboard", icon: ICONS.home }] },
  {
    heading: "Work",
    links: [
      { label: "Projects", href: "/dashboard/projects", icon: ICONS.grid },
      { label: "Roadmap", href: "/roadmap", icon: ICONS.route },
      { label: "All tasks", href: "/spreadsheet", icon: ICONS.table },
      { label: "Backlog", href: "/backlog", icon: ICONS.box },
    ],
  },
  {
    heading: "Analyse",
    links: [
      { label: "Statistics", href: "/dashboard/reports", icon: ICONS.chart },
      { label: "Report generator", href: "/dashboard/reports?tab=report", icon: ICONS.doc },
    ],
  },
];

export default function Sidebar({ isOpen, onNavigate }: { isOpen: boolean; onNavigate: () => void }) {
  const pathname = usePathname() || "/dashboard";
  const tab = useSearchParams().get("tab");
  const isReportGenerator = tab === "report" || tab === "ai";
  const { profile, logout, projects } = useAppData();
  const isAdmin = (profile?.system_role ?? profile?.role ?? "").toLowerCase() === "admin";
  const groups: NavGroup[] = isAdmin
    ? [...mainGroups, { heading: "Admin", links: [{ label: "Team updates", href: "/dashboard/employees", icon: ICONS.people }] }]
    : mainGroups;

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
      className={`fixed inset-y-0 left-0 z-40 flex w-[236px] flex-col overflow-y-auto border-r border-slate-200 bg-white px-3 py-4 transition-transform duration-200 motion-reduce:transition-none lg:visible lg:translate-x-0 ${
        isOpen ? "visible translate-x-0" : "invisible -translate-x-full"
      }`}
    >
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex shrink-0 items-center gap-2.5 rounded-md px-2 pb-3.5 pt-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
      >
        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
          <rect width="28" height="28" rx="6" fill="var(--logo)" />
          <path d="M7 17h14l-2.2 4H9.2z" fill="var(--logo-ink)" />
          <path d="M14 6v10M14 6l5 7h-5z" fill="var(--logo-ink)" />
        </svg>
        <span className="leading-tight">
          <span className="block text-sm font-semibold text-slate-900">Task Manager</span>
          <span className="block text-xs text-slate-500">Fathom Marine Consultants</span>
        </span>
      </Link>

      <nav aria-label="Main" className="flex flex-col gap-px">
        {groups.map((group) => (
          <div key={group.heading}>
            <p className="px-2.5 pb-1 pt-3.5 text-xs font-medium text-slate-500">{group.heading}</p>
            <ul className="space-y-px">
              {group.links.map(({ label, href, icon }) => {
                const active = isActive(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex h-10 items-center gap-2.5 rounded-md px-2.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 lg:h-[34px] ${
                        active ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-600 hover:bg-slate-100/60"
                      }`}
                    >
                      {active && <span aria-hidden="true" className="absolute -left-3 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-sm bg-blue-400" />}
                      <svg
                        width="17"
                        height="17"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke={active ? "var(--nav-active)" : "var(--chart-tick)"}
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className="shrink-0"
                      >
                        <path d={icon} />
                      </svg>
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-auto border-t border-slate-200 px-2.5 pt-3.5 text-xs leading-normal text-slate-500">
        {projects.length} {projects.length === 1 ? "project" : "projects"}
        <br />
        Signed in as {profile?.name ?? profile?.email}
        <button
          type="button"
          onClick={logout}
          className="mt-2 flex min-h-10 items-center gap-2 text-sm text-slate-600 hover:text-slate-900 sm:hidden"
        >
          <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
          Log out
        </button>
      </div>
    </aside>
  );
}
