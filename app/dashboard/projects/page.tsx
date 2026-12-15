"use client";

import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import ProjectCard from "@/components/dashboard/ProjectCard";
import Button from "@/components/ui/button";
import Modal from "@/components/ui/modal";
import { supabase } from "@/lib/supabaseClient";
import { useExportTasks } from "@/lib/useExportTasks";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useTopbarContent } from "@/components/layout/TopbarContentContext";
import { fetchTaskSummary, type ProjectCounts } from "@/lib/taskSummary";
import { setProjectCompleted } from "@/lib/completeProject";

type ProjectMemberUser = {
  id: string | null;
  name: string | null;
  email: string | null;
};

type ProjectMemberRow = {
  id: string | null;
  user_id: string | null;
  user: ProjectMemberUser | ProjectMemberUser[] | null;
};

type ProjectRow = {
  id: string;
  name: string;
  description: string | null;
  end_date: string | null;
  is_completed?: boolean | null;
  owner_id: string | null;
  time_zone: string | null;
  normal_workday_end: string | null;
  users: {
    id: string | null;
    name: string | null;
  } | null;
  project_members: ProjectMemberRow[] | null;
};

type DashboardProjectCardProps = {
  project: ProjectRow;
  currentUserId: string | null;
  isSuperAdmin: boolean;
  onDelete: (projectId: string) => Promise<void>;
  onEdit: (projectId: string) => void;
  onComplete: (projectId: string) => Promise<void>;
  counts?: ProjectCounts;
};

function DashboardProjectCard({
  project,
  currentUserId,
  isSuperAdmin,
  onDelete,
  onEdit,
  onComplete,
  counts,
}: DashboardProjectCardProps) {
  const exportMembers = (project.project_members ?? [])
    .map((member) => {
      const user = Array.isArray(member.user) ? (member.user[0] ?? null) : member.user;
      return {
        user_id: member.user_id ?? "",
        user: user
          ? {
              id: user.id ?? member.user_id ?? "",
              name: user.name,
              email: user.email,
            }
          : null,
      };
    })
    .filter((member) => Boolean(member.user_id));

  const { isExporting, handleExportTasks } = useExportTasks({
    supabase,
    projectId: project.id,
    projectName: project.name,
    members: exportMembers,
    timeZone: project.time_zone,
    normalWorkdayEnd: project.normal_workday_end,
  });

  return (
    <ProjectCard
      projectId={project.id}
      projectName={project.name}
      ownerName={project.users?.name ?? "Unknown"}
      ownerId={project.owner_id ?? ""}
      memberCount={project.project_members?.length ?? 0}
      currentUserId={currentUserId}
      isSuperAdmin={isSuperAdmin}
      onDelete={onDelete}
      onEdit={onEdit}
      onComplete={onComplete}
      onExport={() => handleExportTasks()}
      counts={counts}
      isExporting={isExporting}
    />
  );
}

export default function ProjectsPage() {
  const [taskCounts, setTaskCounts] = useState<Map<string, ProjectCounts>>(new Map());
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isEditingProject, setIsEditingProject] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editProjectName, setEditProjectName] = useState("");
  const [editProjectDescription, setEditProjectDescription] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const { setLeadingContent } = useTopbarContent();
  const { refreshProjects } = useAppData();

  // Progress bars on the cards: one read for all of them.
  const projectIdKey = projects.map((project) => project.id).join(",");
  useEffect(() => {
    let cancelled = false;
    void fetchTaskSummary(supabase, projectIdKey ? projectIdKey.split(",") : []).then(({ data }) => {
      if (!cancelled && data) setTaskCounts(data.counts);
    });
    return () => {
      cancelled = true;
    };
  }, [projectIdKey]);

  const fetchProjectsForUser = async (userId: string, isAdmin: boolean) => {
    let projectQuery = supabase
      .from("projects")
      .select(
        `
          id,
          name,
          description,
          end_date,
          is_completed,
          owner_id,
          time_zone,
          normal_workday_end,
          users!projects_owner_id_fkey (
            id,
            name
          ),
          project_members (
            id,
            user_id,
            user:users (
              id,
              name,
              email
            )
          )
        `,
      )
      .eq("is_active", true)
      .order("name");

    if (!isAdmin) {
      const { data: membershipRows, error: membershipError } = await supabase
        .from("project_members")
        .select("project_id")
        .eq("user_id", userId);

      if (membershipError) {
        throw membershipError;
      }

      const projectIds = Array.from(
        new Set(
          (membershipRows ?? [])
            .map((row) => row.project_id)
            .filter((id): id is string => Boolean(id)),
        ),
      );

      if (projectIds.length > 0) {
        projectQuery = projectQuery.or(`owner_id.eq.${userId},id.in.(${projectIds.join(",")})`);
      } else {
        projectQuery = projectQuery.eq("owner_id", userId);
      }
    }

    const { data, error } = await projectQuery;

    if (error) {
      throw error;
    }

    console.log("Projects:", data ?? []);
    (data ?? []).forEach((project) => {
      const typedProject = project as unknown as ProjectRow;
      console.log("Project:", typedProject);
      console.log("Owner:", typedProject.users ?? null);
      console.log("Members:", typedProject.project_members ?? []);
    });

    // Completed projects live in the Completed projects archive.
    return ((data ?? []) as unknown as ProjectRow[]).filter((project) => !project.is_completed);
  };

  useEffect(() => {
    let isMounted = true;

    const loadUserAndProjects = async () => {
      console.log("Fetching projects...");
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) {
          console.error(userError);
          alert(userError.message);
          return;
        }

        if (isMounted) {
          setCurrentUserId(user?.id ?? null);
        }

        if (!user?.id) {
          if (isMounted) {
            setProjects([]);
          }
          return;
        }

        const { data: userProfile, error: userProfileError } = await supabase
          .from("users")
          .select("system_role")
          .eq("id", user.id)
          .single();

        if (userProfileError) {
          console.error(userProfileError);
          alert(userProfileError.message);
          return;
        }

        console.log("User role:", userProfile?.system_role ?? null);

        const isAdmin = (userProfile?.system_role ?? "").toLowerCase() === "admin";
        const isSuperAdminUser = (userProfile?.system_role ?? "").toLowerCase() === "admin";

        if (isMounted) {
          setIsSuperAdmin(isSuperAdminUser);
        }

        const fetchedProjects = await fetchProjectsForUser(user.id, isAdmin);

        if (isMounted) {
          setProjects(fetchedProjects);
          setErrorMessage(null);
        }
      } catch (error) {
        console.error("Failed to load projects", error);
        if (error && typeof error === "object" && "message" in error) {
          alert(String((error as { message?: string }).message ?? "Failed to load projects"));
        }
        if (isMounted) {
          setErrorMessage("Failed to load projects");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadUserAndProjects();

    return () => {
      isMounted = false;
    };
  }, []);

  const normalizedProjectSearch = projectSearch.trim().toLowerCase();
  const filteredProjects = useMemo(() => {
    if (!normalizedProjectSearch) return projects;

    return projects.filter((project) => {
      const projectNameMatch = project.name.toLowerCase().includes(normalizedProjectSearch);
      const ownerNameMatch = (project.users?.name ?? "").toLowerCase().includes(normalizedProjectSearch);
      const memberMatch = (project.project_members ?? []).some((member) => {
        const user = Array.isArray(member.user) ? member.user[0] : member.user;
        return `${user?.name ?? ""} ${user?.email ?? ""}`.toLowerCase().includes(normalizedProjectSearch);
      });
      return projectNameMatch || ownerNameMatch || memberMatch;
    });
  }, [normalizedProjectSearch, projects]);

  useEffect(() => {
    setLeadingContent(
      <label className="relative block w-full min-w-0" htmlFor="dashboard-project-search">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          id="dashboard-project-search"
          type="search"
          value={projectSearch}
          onChange={(event) => setProjectSearch(event.target.value)}
          aria-label="Search projects by name or person"
          placeholder="Search projects"
          className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
        />
      </label>,
    );

    return () => setLeadingContent(null);
  }, [projectSearch, setLeadingContent]);

  const handleComplete = async (projectId: string) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    const open = taskCounts.get(projectId);
    const left = open ? open.open + open.overdue : 0;
    const confirmed = window.confirm(
      `Mark "${project.name}" as complete? ${left > 0 ? `${left} unfinished ${left === 1 ? "task" : "tasks"} will be marked done. ` : ""}It moves to Completed projects, where you can still open it or reopen it.`,
    );
    if (!confirmed) return;
    const failure = await setProjectCompleted(supabase, projectId, true);
    if (failure) {
      alert(failure);
      return;
    }
    setProjects((prev) => prev.filter((item) => item.id !== projectId));
    void refreshProjects();
  };

  const handleDelete = async (projectId: string) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      alert("Project not found");
      return;
    }

    if (currentUserId !== project.owner_id && !isSuperAdmin) {
      alert("Only project owner or super admin can delete");
      return;
    }

    const confirmed = window.confirm(`Archive "${project.name}"? It will be removed from this list.`);
    if (!confirmed) {
      return;
    }

    console.log("Soft deleted project:", projectId);

    const { error: updateError } = await supabase
      .from("projects")
      .update({ is_active: false })
      .eq("id", projectId);

    if (updateError) {
      console.error(updateError);
      alert(updateError.message);
      return;
    }

    setProjects((prev) => prev.filter((project) => project.id !== projectId));
  };

  const handleCreateProject = async () => {
    if (!projectName.trim()) {
      alert("Project name is required.");
      return;
    }

    if (startDate && endDate && endDate < startDate) {
      alert("End date cannot be earlier than start date.");
      return;
    }

    setIsCreatingProject(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        console.error(userError);
        alert(userError.message);
        return;
      }

      if (!user) {
        alert("You must be logged in to create a project.");
        return;
      }

      const payload = {
        name: projectName.trim(),
        description: projectDescription.trim() || null,
        owner_id: user.id,
        start_date: startDate || null,
        end_date: endDate || null,
      };

      const { data: insertedProject, error: insertError } = await supabase
        .from("projects")
        .insert(payload)
        .select("id")
        .single();

      if (insertError) {
        console.error(insertError);
        alert(insertError.message);
        return;
      }

      const { error: membershipError } = await supabase.from("project_members").insert({
        project_id: insertedProject.id,
        user_id: user.id,
        role: "creator",
      });

      if (membershipError) {
        console.error(membershipError);
        alert(membershipError.message);
        return;
      }

      const { data: userProfile, error: userProfileError } = await supabase
        .from("users")
        .select("system_role")
        .eq("id", user.id)
        .single();

      if (userProfileError) {
        console.error(userProfileError);
        alert(userProfileError.message);
        return;
      }

      console.log("User role:", userProfile?.system_role ?? null);

      const isAdmin = (userProfile?.system_role ?? "").toLowerCase() === "admin";
      const fetchedProjects = await fetchProjectsForUser(user.id, isAdmin);
      setProjects(fetchedProjects);
      setProjectName("");
      setProjectDescription("");
      setStartDate("");
      setEndDate("");
      setIsCreateModalOpen(false);
    } catch (error) {
      console.error(error);
      if (error && typeof error === "object" && "message" in error) {
        alert(String((error as { message?: string }).message ?? "Failed to create project"));
      } else {
        alert("Failed to create project");
      }
    } finally {
      setIsCreatingProject(false);
    }
  };

  const handleOpenEditModal = (projectId: string) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      alert("Project not found");
      return;
    }

    setEditingProjectId(projectId);
    setEditProjectName(project.name);
    setEditProjectDescription(project.description ?? "");
    setEditEndDate(project.end_date ?? "");
    setIsEditModalOpen(true);
  };

  const handleEditProject = async () => {
    if (!editProjectName.trim()) {
      alert("Project name is required.");
      return;
    }

    setIsEditingProject(true);

    try {
      const { error: updateError } = await supabase
        .from("projects")
        .update({
          name: editProjectName.trim(),
          description: editProjectDescription.trim() || null,
          end_date: editEndDate || null,
        })
        .eq("id", editingProjectId);

      if (updateError) {
        console.error(updateError);
        alert(updateError.message);
        return;
      }

      setProjects((prev) =>
        prev.map((project) =>
          project.id === editingProjectId
            ? {
                ...project,
                name: editProjectName.trim(),
                description: editProjectDescription.trim() || null,
              }
            : project,
        ),
      );

      setEditingProjectId(null);
      setEditProjectName("");
      setEditProjectDescription("");
      setEditEndDate("");
      setIsEditModalOpen(false);
    } catch (error) {
      console.error(error);
      if (error && typeof error === "object" && "message" in error) {
        alert(String((error as { message?: string }).message ?? "Failed to edit project"));
      } else {
        alert("Failed to edit project");
      }
    } finally {
      setIsEditingProject(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        Loading projects...
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-red-600">
        {errorMessage}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Projects</h1>
        {currentUserId && (
          <Button
            type="button"
            className="h-10"
            onClick={() => setIsCreateModalOpen(true)}
          >
            New project
          </Button>
        )}
      </header>

      {projects.length === 0 ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4 text-center">
          <p className="text-xl font-semibold text-slate-900">No projects yet</p>
          <p className="text-sm text-slate-500">Create a project to get started.</p>
        </div>
      ) : normalizedProjectSearch && filteredProjects.length === 0 ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4 text-center">
          <p className="text-xl font-semibold text-slate-900">No projects match "{projectSearch.trim()}".</p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filteredProjects.map((project) => {
            return (
              <DashboardProjectCard
                key={project.id}
                counts={taskCounts.get(project.id)}
                project={project}
                currentUserId={currentUserId}
                isSuperAdmin={isSuperAdmin}
                onDelete={handleDelete}
                onEdit={handleOpenEditModal}
                onComplete={handleComplete}
              />
            );
          })}
        </div>
      )}

      <Modal
        title="Create project"
        isOpen={isCreateModalOpen}
        onClose={() => {
          if (isCreatingProject) {
            return;
          }
          setIsCreateModalOpen(false);
        }}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="project-name" className="text-xs font-semibold text-slate-500">
              Project name
            </label>
            <input
              id="project-name"
              type="text"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="Enter project name"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              disabled={isCreatingProject}
            />
          </div>

          <div>
            <label htmlFor="project-description" className="text-xs font-semibold text-slate-500">
              Description
            </label>
            <textarea
              id="project-description"
              value={projectDescription}
              onChange={(event) => setProjectDescription(event.target.value)}
              placeholder="Optional description"
              className="mt-1 min-h-[96px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              disabled={isCreatingProject}
            />
          </div>

          <div>
            <label htmlFor="project-start-date" className="text-xs font-semibold text-slate-500">
              Start date
            </label>
            <input
              id="project-start-date"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              disabled={isCreatingProject}
            />
          </div>

          <div>
            <label htmlFor="project-end-date" className="text-xs font-semibold text-slate-500">
              End date
            </label>
            <input
              id="project-end-date"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              disabled={isCreatingProject}
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsCreateModalOpen(false)}
              disabled={isCreatingProject}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleCreateProject}
              disabled={isCreatingProject || !projectName.trim()}
            >
              {isCreatingProject ? "Creating..." : "Create Project"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        title="Edit project"
        isOpen={isEditModalOpen}
        onClose={() => {
          if (isEditingProject) {
            return;
          }
          setIsEditModalOpen(false);
        }}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="edit-project-name" className="text-xs font-semibold text-slate-500">
              Project name
            </label>
            <input
              id="edit-project-name"
              type="text"
              value={editProjectName}
              onChange={(event) => setEditProjectName(event.target.value)}
              placeholder="Enter project name"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              disabled={isEditingProject}
            />
          </div>

          <div>
            <label htmlFor="edit-project-description" className="text-xs font-semibold text-slate-500">
              Description
            </label>
            <textarea
              id="edit-project-description"
              value={editProjectDescription}
              onChange={(event) => setEditProjectDescription(event.target.value)}
              placeholder="Optional description"
              className="mt-1 min-h-[96px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              disabled={isEditingProject}
            />
          </div>

          <div>
            <label htmlFor="edit-project-end-date" className="text-xs font-semibold text-slate-500">
              End date
            </label>
            <input
              id="edit-project-end-date"
              type="date"
              value={editEndDate}
              onChange={(event) => setEditEndDate(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              disabled={isEditingProject}
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsEditModalOpen(false)}
              disabled={isEditingProject}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleEditProject}
              disabled={isEditingProject || !editProjectName.trim()}
            >
              {isEditingProject ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
