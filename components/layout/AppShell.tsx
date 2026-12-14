"use client";

import { getHiddenIds } from "@/lib/hiddenPeople";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import Sidebar from "@/components/sidebar/Sidebar";
import Topbar from "@/components/topbar/Topbar";
import AiAssistantPanel from "@/components/ai/AiAssistantPanel";
import { useAppData } from "@/components/providers/AppDataProvider";
import { postLoginPath, rememberPostLoginPath } from "@/lib/postLoginPath";
import { TopbarContentProvider } from "@/components/layout/TopbarContentContext";

const LOGIN_ROUTE = "/login";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { profile, supabase, isAuthLoading } = useAppData();
  const isLoginRoute = pathname === LOGIN_ROUTE;
  // Shown on their own, without the sidebar and top bar.
  const isBareRoute = isLoginRoute || pathname.startsWith("/oauth/");
  const routerRef = useRef(router);
  routerRef.current = router;
  const isLoggedIn = Boolean(profile?.id);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isSlowLoad, setIsSlowLoad] = useState(false);

  // The session check can hang if the server is unreachable. Say so instead of spinning forever.
  useEffect(() => {
    if (!isAuthLoading) {
      setIsSlowLoad(false);
      return;
    }
    const timer = window.setTimeout(() => setIsSlowLoad(true), 12000);
    return () => window.clearTimeout(timer);
  }, [isAuthLoading]);

  useEffect(() => {
    setIsNavOpen(false);
  }, [pathname]);
  const [topbarLeadingContent, setTopbarLeadingContent] = useState<React.ReactNode>(null);

  // Extract project ID from URL if on a project board
  const projectId = useMemo(() => {
    // Match /dashboard/projects/:id or /project/:id/board
    const dashMatch = pathname.match(/\/dashboard\/projects\/([^/]+)/);
    if (dashMatch) return dashMatch[1];
    const boardMatch = pathname.match(/\/project\/([^/]+)\/board/);
    if (boardMatch) return boardMatch[1];
    return null;
  }, [pathname]);

  // Load project context for AI
  const [aiContext, setAiContext] = useState<{
    projectName?: string;
    projectId?: string;
    timeZone?: string | null;
    normalWorkdayStart?: string | null;
    normalWorkdayEnd?: string | null;
    currentUser?: {
      id: string;
      name: string | null;
      email: string | null;
      role: string | null;
    };
    members?: { name: string; id: string }[];
    tasks?: {
      title: string;
      status: string;
      id: string;
      description?: string | null;
      end_date?: string | null;
      assigned_to?: string | null;
    }[];
  } | undefined>(undefined);

  const loadAiContext = useCallback(async () => {
    if (!projectId || !supabase) {
      setAiContext(undefined);
      return;
    }

    try {
      const [projectRes, membersRes, tasksRes] = await Promise.all([
        supabase.from("projects").select("id, name, time_zone, normal_workday_start, normal_workday_end").eq("id", projectId).single(),
        supabase
          .from("project_members")
          .select("user_id, user:users(id, name, email)")
          .eq("project_id", projectId),
        supabase
          .from("tasks")
          .select("id, title, status, description, end_date, assigned_to")
          .eq("project_id", projectId)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

      const projectData = projectRes.data as {
        name: string;
        time_zone: string | null;
        normal_workday_start: string | null;
        normal_workday_end: string | null;
      } | null;
      const projectName = projectData?.name ?? "Unknown";
      const hidden = await getHiddenIds();
      const memberRows = ((membersRes.data ?? []) as unknown as {
        user_id: string;
        user: { id: string; name: string | null; email: string | null } | { id: string; name: string | null; email: string | null }[] | null;
      }[]).filter((row) => !hidden.has(row.user_id));
      const taskRows = (tasksRes.data ?? []) as {
        id: string;
        title: string | null;
        status: string | null;
        description?: string | null;
        end_date?: string | null;
        assigned_to?: string | null;
      }[];

      setAiContext({
        projectId,
        projectName,
        timeZone: projectData?.time_zone,
        normalWorkdayStart: projectData?.normal_workday_start,
        normalWorkdayEnd: projectData?.normal_workday_end,
        currentUser: profile
          ? {
              id: profile.id,
              name: profile.name,
              email: profile.email,
              role: profile.job_role ?? profile.system_role ?? profile.role,
            }
          : undefined,
        members: memberRows
          .filter(m => m.user)
          .map(m => {
            const user = Array.isArray(m.user) ? m.user[0] : m.user;
            return {
              name: user?.name ?? user?.email ?? "Unknown",
              id: user?.id ?? m.user_id,
            };
          }),
        tasks: taskRows.map(t => ({
          id: t.id,
          title: t.title ?? "Untitled",
          status: t.status ?? "todo",
          description: t.description ?? null,
          end_date: t.end_date ?? null,
          assigned_to: t.assigned_to ?? null,
        })),
      });
    } catch (err) {
      console.error("Failed to load AI context", err);
      setAiContext(undefined);
    }
  }, [profile, projectId, supabase]);

  useEffect(() => {
    void loadAiContext();
  }, [loadAiContext]);

  useEffect(() => {
    if (isAuthLoading) {
      return;
    }

    if (!isLoggedIn && !isLoginRoute) {
      rememberPostLoginPath();
      routerRef.current?.replace(LOGIN_ROUTE);
    } else if (isLoggedIn && isLoginRoute) {
      routerRef.current?.replace(postLoginPath());
    }
  }, [isAuthLoading, isLoggedIn, isLoginRoute]);

  if (isAuthLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center">
        {isSlowLoad ? (
          <div role="alert" className="max-w-sm space-y-3">
            <p className="text-base font-semibold text-slate-900">Can&apos;t reach the server</p>
            <p className="text-sm text-slate-600">
              Check your connection and try again. If it keeps happening, tell your administrator.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Try again
            </button>
          </div>
        ) : (
          <p role="status" className="text-sm font-medium text-slate-500">Loading workspace…</p>
        )}
      </div>
    );
  }

  if (isLoginRoute || (isBareRoute && profile)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
        {children}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-500">Redirecting to login…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-hidden bg-white text-slate-900">
      <Sidebar isOpen={isNavOpen} onNavigate={() => setIsNavOpen(false)} />
      {isNavOpen && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setIsNavOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      )}
      <div className={`flex h-screen min-w-0 flex-col overflow-hidden bg-white lg:ml-[236px] ${isAiOpen ? "xl:mr-[420px]" : ""}`}>
        <Topbar leadingContent={topbarLeadingContent} isNavOpen={isNavOpen} onMenuClick={() => setIsNavOpen((open) => !open)} />
        <TopbarContentProvider leadingContent={topbarLeadingContent} setLeadingContent={setTopbarLeadingContent}>
          <main className="flex-1 overflow-y-auto bg-slate-50 p-4 sm:p-6 lg:p-8">{children}</main>
        </TopbarContentProvider>
      </div>

      {/* AI Panel */}
      <AiAssistantPanel
        isOpen={isAiOpen}
        onClose={() => setIsAiOpen(false)}
        context={aiContext}
        onTaskCreated={(payload) => {
          void loadAiContext();

          if (payload?.projectId) {
            window.dispatchEvent(
              new CustomEvent("ai-task-created", {
                detail: payload,
              }),
            );
          }
        }}
        onCommentAdded={() => void loadAiContext()}
        onTaskUpdated={() => void loadAiContext()}
      />

      {/* AI Toggle Floating Button — Black */}
      {!isAiOpen && (
        <button
          type="button"
          onClick={() => setIsAiOpen(true)}
          className="fixed bottom-6 right-6 z-[9990] flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg transition hover:bg-slate-800 active:scale-95"
          aria-label="Open AI Assistant"
        >
          <Sparkles size={22} />
        </button>
      )}
    </div>
  );
}
