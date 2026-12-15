-- A teacher belongs to their own classes and nothing else. Before this, a teacher
-- with no classes assigned fell through the scoping and read the whole school;
-- now an unassigned teacher reads no classes and no students.

create or replace function can_see_class(p_class uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_class is null then true
    else coalesce((
      select case
               when my_role(c.school_id) = 'teacher' then
                 exists (select 1 from teacher_classes t
                          where t.teacher_id = auth.uid() and t.class_id = c.id)
               else true
             end
      from classes c where c.id = p_class
    ), true)
  end;
$$;

create or replace function can_see_student(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_student is null then true
    else coalesce((
      select case
               when my_role(s.school_id) <> 'teacher' then true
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

-- writes follow the same scope: a teacher edits only students they can see
drop policy if exists students_update on students;
create policy students_update on students for update
  using (can_manage_students(school_id) and can_see_student(id))
  with check (can_manage_students(school_id) and can_see_student(id));

drop policy if exists students_delete on students;
create policy students_delete on students for delete
  using (can_manage_students(school_id) and can_see_student(id));
