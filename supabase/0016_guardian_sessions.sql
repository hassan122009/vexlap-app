-- A guardian can read the attendance sessions their own children attended.
create or replace function my_session_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct ar.session_id
  from attendance_records ar
  where ar.student_id in (select my_student_ids());
$$;

drop policy if exists attendance_sessions_guardian_read on attendance_sessions;
create policy attendance_sessions_guardian_read on attendance_sessions for select
  using (id in (select my_session_ids()));
