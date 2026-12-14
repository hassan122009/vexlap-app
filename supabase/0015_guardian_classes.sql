-- A guardian can see the groups their own children sit in, so the child page can name them.
drop policy if exists classes_guardian_read on classes;
create policy classes_guardian_read on classes for select
  using (
    id in (select s.class_id from students s where s.id in (select my_student_ids()) and s.class_id is not null)
    or id in (select e.group_id from enrolments e where e.student_id in (select my_student_ids()))
  );
