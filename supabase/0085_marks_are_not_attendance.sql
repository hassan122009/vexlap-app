-- Reading marks is not part of taking attendance.
--
-- Until now exams and exam_marks were readable by anyone who could attend a
-- class, so an assistant who only registers attendance could open the marks of
-- every student in their class. The screen now refuses them; this makes the
-- database refuse them too, so the rule holds even if a screen forgets.

create or replace function public.can_read_marks(p_school uuid)
returns boolean
language sql
stable
security definer
set search_path to public
as $$
  select public.my_role(p_school) in ('owner', 'admin', 'teacher')
      or public.granted(p_school, 'marks_write');
$$;

drop policy if exists exams_read on public.exams;
create policy exams_read on public.exams
  for select
  using (public.can_read_marks(school_id) and public.can_see_class(group_id));

drop policy if exists exam_marks_staff on public.exam_marks;
create policy exam_marks_staff on public.exam_marks
  for all
  using (
    exam_id in (select id from public.exams where public.can_read_marks(school_id))
  )
  with check (
    exam_id in (select id from public.exams where public.can_read_marks(school_id))
  );

revoke execute on function public.can_read_marks(uuid) from public;
grant execute on function public.can_read_marks(uuid) to authenticated;
