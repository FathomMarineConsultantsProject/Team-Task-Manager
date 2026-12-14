-- Run once in the Supabase SQL editor. Merges the 3D, game and design titles.
-- The first query shows the current titles: keep that result if you may want to undo.
select id, name, job_role from public.users
where lower(trim(job_role)) in ('3d developer','3d designer','3d artist','game developer','junior game developer','designer')
order by name;

-- A department typed in Performance > Setup would otherwise keep them split.
do $$
begin
  if to_regclass('public.user_departments') is not null then
    delete from public.user_departments where user_id in (
      select id from public.users
      where lower(trim(job_role)) in ('3d developer','3d designer','3d artist','game developer','junior game developer','designer'));
  end if;
end $$;

update public.users set job_role = '3D and Filmmaking'
where lower(trim(job_role)) in ('3d developer','3d designer','3d artist','game developer','junior game developer','designer')
returning name, job_role;
