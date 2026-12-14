-- Taking attendance needs to read the roster; it does not need to change it.
-- 0009 made one policy do both jobs, so an attendance-only account saw an empty roster.
drop policy if exists students_attend_read on students;
create policy students_attend_read on students for select
  using (can_attend(school_id));

drop policy if exists enrolments_attend_read on enrolments;
create policy enrolments_attend_read on enrolments for select
  using (can_attend(school_id));
