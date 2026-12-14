-- VexLap — groups, scheduled sessions, payments and expenses.
-- Run AFTER supabase/schema.sql and supabase/0002_functions.sql.
-- A "group" is the classes row: same table the attendance screens already use,
-- now carrying a price per session and a term.

alter table classes add column if not exists price_per_session numeric(10,2) not null default 0;
alter table classes add column if not exists term text;
alter table classes add column if not exists is_online boolean not null default false;

-- ---------- scheduled sessions (the timetable) ----------
create table if not exists scheduled_sessions (
  id                    uuid primary key default gen_random_uuid(),
  school_id             uuid not null references schools(id) on delete cascade,
  group_id              uuid not null references classes(id) on delete cascade,
  starts_at             timestamptz not null,
  duration_minutes      integer not null default 60,
  price                 numeric(10,2) not null default 0,
  status                text not null default 'scheduled' check (status in ('scheduled','done','canceled')),
  attendance_session_id uuid references attendance_sessions(id) on delete set null,
  created_at            timestamptz not null default now()
);
create index if not exists scheduled_sessions_school_start_idx on scheduled_sessions (school_id, starts_at);
create index if not exists scheduled_sessions_group_idx on scheduled_sessions (group_id, starts_at);

-- ---------- money ----------
create table if not exists payments (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  student_id  uuid not null references students(id) on delete cascade,
  amount      numeric(10,2) not null check (amount >= 0),
  method      text not null default 'cash' check (method in ('cash','card','transfer','other')),
  paid_at     timestamptz not null default now(),
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists payments_school_paid_idx on payments (school_id, paid_at desc);
create index if not exists payments_student_idx on payments (student_id, paid_at desc);

create table if not exists expenses (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  amount      numeric(10,2) not null check (amount >= 0),
  spent_at    timestamptz not null default now(),
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists expenses_school_spent_idx on expenses (school_id, spent_at desc);

-- ---------- row level security, same isolation as the rest ----------
alter table scheduled_sessions enable row level security;
alter table payments           enable row level security;
alter table expenses           enable row level security;

drop policy if exists scheduled_sessions_rw on scheduled_sessions;
create policy scheduled_sessions_rw on scheduled_sessions for all
  using (school_id in (select my_school_ids()))
  with check (school_id in (select my_school_ids()));

drop policy if exists payments_rw on payments;
create policy payments_rw on payments for all
  using (school_id in (select my_school_ids()))
  with check (school_id in (select my_school_ids()));

drop policy if exists expenses_rw on expenses;
create policy expenses_rw on expenses for all
  using (school_id in (select my_school_ids()))
  with check (school_id in (select my_school_ids()));

-- ---------- group summary for the groups screen ----------
create or replace function group_summary(p_school_id uuid)
returns table (
  group_id uuid,
  group_name text,
  grade text,
  term text,
  price_per_session numeric,
  student_count bigint,
  online boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.name,
    c.grade,
    c.term,
    c.price_per_session,
    count(s.id) filter (where s.active) as student_count,
    c.is_online
  from classes c
  left join students s on s.class_id = c.id
  where c.school_id = p_school_id
    and exists (
      select 1 from memberships m
      where m.school_id = p_school_id and m.user_id = auth.uid()
    )
  group by c.id, c.name, c.grade, c.term, c.price_per_session, c.is_online
  order by c.name;
$$;

revoke all on function group_summary(uuid) from public;
grant execute on function group_summary(uuid) to authenticated;
