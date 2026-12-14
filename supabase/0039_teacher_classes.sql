-- Teacher class scoping.
-- A teacher with one or more rows in teacher_classes sees only those classes (and
-- the students enrolled in them). A teacher with no rows keeps the old
-- school-wide behaviour, so nothing that works today changes until the owner
-- assigns classes.

create table if not exists teacher_classes (
  school_id  uuid not null references schools(id) on delete cascade,
  teacher_id uuid not null references profiles(id) on delete cascade,
  class_id   uuid not null references classes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (teacher_id, class_id)
);
create index if not exists teacher_classes_school_idx on teacher_classes (school_id);

alter table teacher_classes enable row level security;
drop policy if exists teacher_classes_manage on teacher_classes;
create policy teacher_classes_manage on teacher_classes for all
  using (my_role(school_id) in ('owner','admin'))
  with check (my_role(school_id) in ('owner','admin'));
drop policy if exists teacher_classes_self on teacher_classes;
create policy teacher_classes_self on teacher_classes for select
  using (teacher_id = auth.uid());

create or replace function teacher_has_classes(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from teacher_classes t
                 where t.teacher_id = auth.uid() and t.school_id = p_school);
$$;

-- Unknown or missing class (null, or a row that no longer resolves) stays
-- visible: scoping must never blank a screen for the owner or the app.
create or replace function can_see_class(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_class is null then true
    else coalesce((
      select case
               when my_role(c.school_id) = 'teacher' then
                 (not teacher_has_classes(c.school_id)
                  or exists (select 1 from teacher_classes t
                             where t.teacher_id = auth.uid() and t.class_id = c.id))
               else true
             end
      from classes c where c.id = p_class
    ), true)
  end;
$$;

create or replace function can_see_student(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_student is null then true
    else coalesce((
      select case
               when my_role(s.school_id) <> 'teacher' then true
               when not teacher_has_classes(s.school_id) then true
               else exists (select 1 from teacher_classes t
                            where t.teacher_id = auth.uid() and t.class_id = s.class_id)
                    or exists (select 1 from enrolments e
                               join teacher_classes t on t.class_id = e.group_id
                               where e.student_id = s.id and t.teacher_id = auth.uid())
             end
      from students s where s.id = p_student
    ), true)
  end;
$$;

grant execute on function teacher_has_classes(uuid) to authenticated;
grant execute on function can_see_class(uuid) to authenticated;
grant execute on function can_see_student(uuid) to authenticated;

-- ---------- classes ----------
drop policy if exists classes_staff on classes;
drop policy if exists classes_read on classes;
drop policy if exists classes_insert on classes;
drop policy if exists classes_update on classes;
drop policy if exists classes_delete on classes;
create policy classes_read on classes for select
  using (school_id in (select my_school_ids()) and is_staff(school_id) and can_see_class(id));
create policy classes_insert on classes for insert
  with check (school_id in (select my_school_ids()) and my_role(school_id) in ('owner','admin'));
create policy classes_update on classes for update
  using (school_id in (select my_school_ids()) and my_role(school_id) in ('owner','admin'))
  with check (school_id in (select my_school_ids()) and my_role(school_id) in ('owner','admin'));
create policy classes_delete on classes for delete
  using (school_id in (select my_school_ids()) and my_role(school_id) in ('owner','admin'));

-- ---------- sessions ----------
drop policy if exists sessions_staff on sessions;
drop policy if exists sessions_read on sessions;
drop policy if exists sessions_insert on sessions;
drop policy if exists sessions_update on sessions;
drop policy if exists sessions_delete on sessions;
create policy sessions_read on sessions for select
  using (can_attend(school_id) and can_see_class(group_id));
create policy sessions_insert on sessions for insert
  with check (can_attend(school_id) and can_see_class(group_id));
create policy sessions_update on sessions for update
  using (can_attend(school_id) and can_see_class(group_id))
  with check (can_attend(school_id) and can_see_class(group_id));
create policy sessions_delete on sessions for delete
  using (can_attend(school_id) and can_see_class(group_id));

-- ---------- students ----------
drop policy if exists students_staff on students;
drop policy if exists students_attend_read on students;
drop policy if exists students_insert on students;
drop policy if exists students_update on students;
drop policy if exists students_delete on students;
create policy students_attend_read on students for select
  using (can_attend(school_id) and can_see_student(id));
create policy students_insert on students for insert
  with check (can_manage_students(school_id));
create policy students_update on students for update
  using (can_manage_students(school_id)) with check (can_manage_students(school_id));
create policy students_delete on students for delete
  using (can_manage_students(school_id));

-- ---------- enrolments ----------
drop policy if exists enrolments_staff on enrolments;
drop policy if exists enrolments_attend_read on enrolments;
drop policy if exists enrolments_insert on enrolments;
drop policy if exists enrolments_update on enrolments;
drop policy if exists enrolments_delete on enrolments;
create policy enrolments_attend_read on enrolments for select
  using (can_attend(school_id) and can_see_class(group_id));
create policy enrolments_insert on enrolments for insert
  with check (can_manage_students(school_id) and can_see_class(group_id));
create policy enrolments_update on enrolments for update
  using (can_manage_students(school_id) and can_see_class(group_id))
  with check (can_manage_students(school_id) and can_see_class(group_id));
create policy enrolments_delete on enrolments for delete
  using (can_manage_students(school_id) and can_see_class(group_id));

-- ---------- exams ----------
drop policy if exists exams_read on exams;
drop policy if exists exams_insert on exams;
drop policy if exists exams_update on exams;
create policy exams_read on exams for select
  using (can_attend(school_id) and can_see_class(group_id));
create policy exams_insert on exams for insert
  with check (can_attend(school_id) and can_see_class(group_id) and created_by = auth.uid());
create policy exams_update on exams for update
  using (can_attend(school_id) and can_see_class(group_id))
  with check (can_attend(school_id) and can_see_class(group_id));
