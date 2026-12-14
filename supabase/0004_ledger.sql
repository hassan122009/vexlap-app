-- VexLap — the data model the Trax-style screens need.
-- Groups with weekly slots, enrolments as the money context, sessions,
-- a charge + payment ledger with a derived balance, and expenses.
-- Run AFTER schema.sql, 0002_functions.sql and 0003_groups_finance.sql.
-- It replaces the placeholder scheduled_sessions/payments from 0003, which
-- were never populated.

-- ---------- students ----------
alter table students add column if not exists grade text;
alter table students add column if not exists student_type text not null default 'group'
  check (student_type in ('group','private'));
alter table students add column if not exists notes text;
alter table students add column if not exists joined_at date not null default current_date;
alter table students add column if not exists discount numeric(10,2) not null default 0;
alter table students add column if not exists waiver boolean not null default false;

-- ---------- groups (the classes table) ----------
alter table classes add column if not exists subject text;
alter table classes add column if not exists active boolean not null default true;
alter table classes add column if not exists payment_plan text not null default 'monthly'
  check (payment_plan in ('monthly','per_session','prepaid','postpaid'));
alter table classes add column if not exists plan_every integer not null default 1;
alter table classes add column if not exists price numeric(10,2) not null default 0;
update classes set price = price_per_session where price = 0 and price_per_session > 0;

create table if not exists group_slots (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  group_id    uuid not null references classes(id) on delete cascade,
  weekday     integer not null check (weekday between 0 and 6),  -- 0 = Sunday
  starts_at   time not null,
  ends_at     time not null,
  created_at  timestamptz not null default now()
);
create index if not exists group_slots_group_idx on group_slots (group_id, weekday);

-- ---------- enrolments: the money context ----------
create table if not exists enrolments (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  student_id  uuid not null references students(id) on delete cascade,
  group_id    uuid not null references classes(id) on delete cascade,
  payment_plan text not null default 'monthly' check (payment_plan in ('monthly','per_session','prepaid','postpaid')),
  plan_every  integer not null default 1,
  price       numeric(10,2) not null default 0,
  active      boolean not null default true,
  started_at  date not null default current_date,
  created_at  timestamptz not null default now(),
  unique (student_id, group_id)
);
create index if not exists enrolments_group_idx on enrolments (group_id);
create index if not exists enrolments_student_idx on enrolments (student_id);

-- every student already sitting in a group gets an enrolment
insert into enrolments (school_id, student_id, group_id, payment_plan, plan_every, price)
select s.school_id, s.id, s.class_id, c.payment_plan, c.plan_every, c.price
from students s join classes c on c.id = s.class_id
where s.class_id is not null
on conflict (student_id, group_id) do nothing;

-- ---------- sessions ----------
drop table if exists scheduled_sessions;

create table if not exists sessions (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references schools(id) on delete cascade,
  group_id       uuid references classes(id) on delete cascade,
  student_id     uuid references students(id) on delete cascade,  -- private session
  starts_at      timestamptz not null,
  ends_at        timestamptz,
  status         text not null default 'upcoming' check (status in ('upcoming','done','cancelled','postponed')),
  from_timetable boolean not null default false,
  makeup         boolean not null default false,
  note           text,
  attendance_session_id uuid references attendance_sessions(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (group_id is not null or student_id is not null)
);
create index if not exists sessions_school_start_idx on sessions (school_id, starts_at);
create index if not exists sessions_group_idx on sessions (group_id, starts_at);

-- ---------- attendance detail ----------
alter table attendance_records add column if not exists scanned_at timestamptz;
alter table attendance_records add column if not exists homework boolean;
alter table attendance_records add column if not exists performance integer check (performance between 1 and 5);
alter table attendance_records add column if not exists recitation_score integer;
alter table attendance_records add column if not exists recitation_max integer;
alter table attendance_records add column if not exists note text;

-- ---------- money: charges, payments, expenses ----------
drop table if exists payments;

create table if not exists charges (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references schools(id) on delete cascade,
  enrolment_id uuid not null references enrolments(id) on delete cascade,
  kind         text not null default 'lesson' check (kind in ('lesson','book','notes','exam','other')),
  amount       numeric(10,2) not null check (amount >= 0),
  period       text,                     -- "2026-12"
  session_id   uuid references sessions(id) on delete set null,
  due_date     date,
  note         text,
  created_at   timestamptz not null default now()
);
create index if not exists charges_enrolment_idx on charges (enrolment_id);
create index if not exists charges_school_idx on charges (school_id, created_at desc);

create table if not exists payments (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references schools(id) on delete cascade,
  enrolment_id uuid not null references enrolments(id) on delete cascade,
  charge_id    uuid references charges(id) on delete set null,
  amount       numeric(10,2) not null check (amount > 0),
  period       text,
  method       text not null default 'cash' check (method in ('cash','card','transfer','wallet','other')),
  paid_at      timestamptz not null default now(),
  note         text,
  recorded_by  uuid references profiles(id),
  created_at   timestamptz not null default now()
);
create index if not exists payments_enrolment_idx on payments (enrolment_id);
create index if not exists payments_school_idx on payments (school_id, paid_at desc);

alter table expenses add column if not exists category text;

-- ---------- derived balance: charged minus paid, may go negative (credit) ----------
create or replace function enrolment_balance(p_enrolment_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((select sum(c.amount) from charges c where c.enrolment_id = p_enrolment_id), 0)
    - coalesce((select sum(p.amount) from payments p where p.enrolment_id = p_enrolment_id), 0);
$$;

create or replace function school_balances(p_school_id uuid)
returns table (
  enrolment_id uuid,
  student_id uuid,
  student_name text,
  group_id uuid,
  group_name text,
  charged numeric,
  paid numeric,
  balance numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    e.id,
    s.id,
    s.full_name,
    g.id,
    g.name,
    coalesce((select sum(c.amount) from charges c where c.enrolment_id = e.id), 0),
    coalesce((select sum(p.amount) from payments p where p.enrolment_id = e.id), 0),
    coalesce((select sum(c.amount) from charges c where c.enrolment_id = e.id), 0)
      - coalesce((select sum(p.amount) from payments p where p.enrolment_id = e.id), 0)
  from enrolments e
  join students s on s.id = e.student_id
  join classes g on g.id = e.group_id
  where e.school_id = p_school_id and e.active
    and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
  order by s.full_name;
$$;

-- ---------- group summary with the plan ----------
drop function if exists group_summary(uuid);
create or replace function group_summary(p_school_id uuid)
returns table (
  group_id uuid,
  group_name text,
  grade text,
  term text,
  price numeric,
  payment_plan text,
  student_count bigint,
  online boolean,
  subject text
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
    c.price,
    c.payment_plan,
    count(s.id) filter (where s.active) as student_count,
    c.is_online,
    c.subject
  from classes c
  left join students s on s.class_id = c.id
  where c.school_id = p_school_id and c.active
    and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
  group by c.id, c.name, c.grade, c.term, c.price, c.payment_plan, c.is_online, c.subject
  order by c.name;
$$;

-- ---------- row level security for the new tables ----------
alter table group_slots enable row level security;
alter table enrolments  enable row level security;
alter table sessions    enable row level security;
alter table charges     enable row level security;
alter table payments    enable row level security;

drop policy if exists group_slots_rw on group_slots;
create policy group_slots_rw on group_slots for all
  using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));

drop policy if exists enrolments_rw on enrolments;
create policy enrolments_rw on enrolments for all
  using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));

drop policy if exists sessions_rw2 on sessions;
create policy sessions_rw2 on sessions for all
  using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));

drop policy if exists charges_rw on charges;
create policy charges_rw on charges for all
  using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));

drop policy if exists payments_rw2 on payments;
create policy payments_rw2 on payments for all
  using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));

grant execute on function enrolment_balance(uuid) to authenticated;
grant execute on function school_balances(uuid) to authenticated;
grant execute on function group_summary(uuid) to authenticated;
