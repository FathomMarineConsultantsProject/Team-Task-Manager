-- Run once in the Supabase SQL editor. Safe to run again. Deletes nothing.

-- 1. Stop signed-in people editing roles (or anyone else's profile).
alter table public.users enable row level security;
drop policy if exists users_read on public.users;
create policy users_read on public.users for select to authenticated using (true);
drop policy if exists users_update_own on public.users;
create policy users_update_own on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.users from anon, authenticated;
grant update (avatar_url) on public.users to authenticated;

-- 2. Who may see performance reports. Only the server can read or change this.
create table if not exists public.super_admins (
  user_id uuid primary key references public.users(id) on delete cascade
);
insert into public.super_admins (user_id)
select id from public.users
where lower(trim(job_role)) = 'super admin' and lower(system_role) in ('admin', 'super_admin')
on conflict do nothing;

-- 3. Things the super admin types in.
create table if not exists public.performance_settings (
  id int primary key default 1 check (id = 1),
  hourly_cost numeric
);
create table if not exists public.user_departments (
  user_id uuid primary key references public.users(id) on delete cascade,
  department text not null
);
create table if not exists public.task_estimates (
  task_id uuid primary key references public.tasks(id) on delete cascade,
  hours numeric not null check (hours > 0)
);
create table if not exists public.task_rework_reasons (
  task_id uuid primary key references public.tasks(id) on delete cascade,
  reason text not null
);
create table if not exists public.days_off (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade, -- empty means a company holiday
  day date not null
);

do $$
declare t text;
begin
  foreach t in array array['super_admins','performance_settings','user_departments','task_estimates','task_rework_reasons','days_off'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- 4. My checklist. Each person sees only their own.
create table if not exists public.checklist_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  every_day boolean not null default false, -- otherwise weekdays only
  created_at timestamptz not null default now()
);
create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  routine_id uuid references public.checklist_routines(id) on delete set null,
  day date not null,
  title text not null,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  unique (routine_id, day)
);
do $$
declare t text;
begin
  foreach t in array array['checklist_routines','checklist_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
