-- VexLap — account type, roles, guardian links, student contact details.
-- Run AFTER 0004_ledger.sql.

alter table schools add column if not exists org_type text not null default 'school'
  check (org_type in ('school','centre','private'));

alter table memberships drop constraint if exists memberships_role_check;
alter table memberships add constraint memberships_role_check
  check (role in ('owner','admin','teacher','assistant','student','guardian'));

alter table memberships add column if not exists permissions jsonb not null
  default '{"attendance": true, "students": true, "finance": false}'::jsonb;

alter table students add column if not exists student_phone text;
alter table students add column if not exists father_name text;
alter table students add column if not exists father_phone text;
alter table students add column if not exists mother_name text;
alter table students add column if not exists mother_phone text;

create table if not exists guardian_links (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  profile_id  uuid not null references profiles(id) on delete cascade,
  student_id  uuid not null references students(id) on delete cascade,
  relation    text not null default 'guardian' check (relation in ('father','mother','guardian','self')),
  created_at  timestamptz not null default now(),
  unique (profile_id, student_id)
);
create index if not exists guardian_links_profile_idx on guardian_links (profile_id);
create index if not exists guardian_links_student_idx on guardian_links (student_id);

-- ---------- helpers ----------
create or replace function my_role(p_school_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from memberships where school_id = p_school_id and user_id = auth.uid() limit 1;
$$;

create or replace function is_staff(p_school_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(my_role(p_school_id) in ('owner','admin','teacher','assistant'), false);
$$;

create or replace function my_student_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select student_id from guardian_links where profile_id = auth.uid();
$$;

grant execute on function my_role(uuid) to authenticated;
grant execute on function is_staff(uuid) to authenticated;
grant execute on function my_student_ids() to authenticated;

-- ---------- tighten the staff policies so a guardian is not staff-wide ----------
drop policy if exists students_rw on students;
create policy students_staff on students for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));
drop policy if exists students_guardian_read on students;
create policy students_guardian_read on students for select
  using (id in (select my_student_ids()));

drop policy if exists classes_rw on classes;
create policy classes_staff on classes for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

drop policy if exists sessions_rw2 on sessions;
create policy sessions_staff on sessions for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

drop policy if exists charges_rw on charges;
create policy charges_staff on charges for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));
drop policy if exists charges_guardian_read on charges;
create policy charges_guardian_read on charges for select
  using (enrolment_id in (select id from enrolments where student_id in (select my_student_ids())));

drop policy if exists payments_rw2 on payments;
create policy payments_staff on payments for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));
drop policy if exists payments_guardian_read on payments;
create policy payments_guardian_read on payments for select
  using (enrolment_id in (select id from enrolments where student_id in (select my_student_ids())));

drop policy if exists enrolments_rw on enrolments;
create policy enrolments_staff on enrolments for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

drop policy if exists records_rw on attendance_records;
create policy records_staff on attendance_records for all
  using (session_id in (select id from attendance_sessions where school_id in (select my_school_ids()) and is_staff(school_id)))
  with check (session_id in (select id from attendance_sessions where school_id in (select my_school_ids()) and is_staff(school_id)));
drop policy if exists records_guardian_read on attendance_records;
create policy records_guardian_read on attendance_records for select
  using (student_id in (select my_student_ids()));

drop policy if exists sessions_rw on attendance_sessions;
create policy attendance_sessions_staff on attendance_sessions for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

drop policy if exists cards_rw on cards;
create policy cards_staff on cards for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

drop policy if exists group_slots_rw on group_slots;
create policy group_slots_staff on group_slots for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

drop policy if exists expenses_rw on expenses;
create policy expenses_staff on expenses for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

alter table guardian_links enable row level security;
drop policy if exists guardian_links_read on guardian_links;
create policy guardian_links_read on guardian_links for select
  using (profile_id = auth.uid() or (school_id in (select my_school_ids()) and is_staff(school_id)));
drop policy if exists guardian_links_write on guardian_links;
create policy guardian_links_write on guardian_links for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));
