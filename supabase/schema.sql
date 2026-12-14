-- VexLap — Supabase / Postgres schema, slice 1 + 2
-- Schools, staff, classes, students, PVC cards, attendance.

create extension if not exists "pgcrypto";

-- ---------- tenancy ----------
create table if not exists schools (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  slug          text not null unique,
  phone         text,
  address       text,
  timezone      text not null default 'Africa/Cairo',
  created_at    timestamptz not null default now()
);

-- one row per auth user
create table if not exists profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text,
  phone         text,
  created_at    timestamptz not null default now()
);

-- who belongs to which school, and as what
create table if not exists memberships (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  user_id       uuid not null references profiles(id) on delete cascade,
  role          text not null check (role in ('owner','admin','teacher','guardian')),
  created_at    timestamptz not null default now(),
  unique (school_id, user_id)
);

-- ---------- school structure ----------
create table if not exists classes (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  name          text not null,              -- "2/1"
  grade         text,                        -- "الصف الثاني الثانوي"
  academic_year text not null,               -- "2026/2027"
  created_at    timestamptz not null default now(),
  unique (school_id, name, academic_year)
);

create table if not exists students (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  class_id      uuid references classes(id) on delete set null,
  full_name     text not null,
  student_code  text not null,               -- school-side id printed on the card
  guardian_name  text,
  guardian_phone text,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (school_id, student_code)
);
create index if not exists students_school_class_idx on students (school_id, class_id);

-- ---------- PVC cards ----------
create table if not exists cards (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  student_id    uuid not null references students(id) on delete cascade,
  uid           text not null,               -- NFC/QR payload on the card
  status        text not null default 'active' check (status in ('active','lost','blocked','replaced')),
  issued_at     timestamptz not null default now(),
  unique (school_id, uid)
);

-- ---------- attendance ----------
create table if not exists attendance_sessions (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  class_id      uuid not null references classes(id) on delete cascade,
  session_date  date not null,
  period        text,                        -- "1" or "morning"
  opened_by     uuid references profiles(id),
  opened_at     timestamptz not null default now(),
  closed_at     timestamptz,
  unique (class_id, session_date, period)
);
create index if not exists sessions_school_date_idx on attendance_sessions (school_id, session_date);

create table if not exists attendance_records (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references attendance_sessions(id) on delete cascade,
  student_id    uuid not null references students(id) on delete cascade,
  status        text not null check (status in ('present','absent','late','excused')),
  method        text not null default 'manual' check (method in ('card','manual')),
  marked_by     uuid references profiles(id),
  marked_at     timestamptz not null default now(),
  unique (session_id, student_id)
);
create index if not exists records_student_idx on attendance_records (student_id, marked_at desc);

-- ---------- guardian notifications ----------
create table if not exists notifications (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools(id) on delete cascade,
  student_id    uuid not null references students(id) on delete cascade,
  record_id     uuid references attendance_records(id) on delete set null,
  channel       text not null check (channel in ('sms','email','push')),
  to_address    text not null,
  body          text not null,
  status        text not null default 'queued' check (status in ('queued','sent','failed')),
  sent_at       timestamptz,
  created_at    timestamptz not null default now()
);

-- ---------- helper: schools the current user belongs to ----------
create or replace function my_school_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select school_id from memberships where user_id = auth.uid()
$$;

-- ---------- row level security ----------
alter table schools             enable row level security;
alter table profiles            enable row level security;
alter table memberships         enable row level security;
alter table classes             enable row level security;
alter table students            enable row level security;
alter table cards               enable row level security;
alter table attendance_sessions enable row level security;
alter table attendance_records  enable row level security;
alter table notifications       enable row level security;

create policy schools_read   on schools for select using (id in (select my_school_ids()));
create policy profiles_self  on profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy members_read   on memberships for select using (school_id in (select my_school_ids()));

create policy classes_rw  on classes  for all using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));
create policy students_rw on students for all using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));
create policy cards_rw    on cards    for all using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));

create policy sessions_rw on attendance_sessions for all using (school_id in (select my_school_ids())) with check (school_id in (select my_school_ids()));
create policy records_rw  on attendance_records  for all using (
  session_id in (select id from attendance_sessions where school_id in (select my_school_ids()))
) with check (
  session_id in (select id from attendance_sessions where school_id in (select my_school_ids()))
);

create policy notif_read on notifications for select using (school_id in (select my_school_ids()));
