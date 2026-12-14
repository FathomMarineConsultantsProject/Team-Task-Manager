-- Decisions, meetings, project finances and blocker owners for the super admin screens.
-- Only adds tables. Like the other performance tables, only the server can read them.
create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  owner_id uuid references public.users(id) on delete set null,
  due date,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  held_on date not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.meeting_actions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  title text not null,
  owner_id uuid references public.users(id) on delete set null,
  due date,
  done boolean not null default false
);
create table if not exists public.project_finances (
  project_id uuid primary key references public.projects(id) on delete cascade,
  contract_value numeric,
  budget_hours numeric
);
create table if not exists public.blocker_owners (
  dependency_id uuid primary key references public.task_dependencies(id) on delete cascade,
  owner_id uuid not null references public.users(id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['decisions','meetings','meeting_actions','project_finances','blocker_owners'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
