-- A solo school owner can close the setup checklist's teacher step for good.
alter table public.schools
  add column if not exists setup_staff_dismissed boolean not null default false;
