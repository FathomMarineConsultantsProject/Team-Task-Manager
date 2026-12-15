-- The company working day, used for "Unaccounted hours".
alter table public.performance_settings
  add column if not exists day_start time not null default '09:15',
  add column if not exists day_end time not null default '18:15',
  add column if not exists paid_hours numeric not null default 7;
