-- Clears every test school and everything under it. Run only with the service token.
-- Targets orgs whose name matches one of the patterns below; nothing else is touched.

do $$
declare
  v_patterns text[] := array['Test School%', '%delete me%', 'مدرسة مراجعة مستقلة', 'مدرسة تجريبية%'];
  v_schools uuid[];
  v_names text;
begin
  select array_agg(id), string_agg(name, '، ') into v_schools, v_names
  from schools where name ilike any(v_patterns);

  if v_schools is null then
    raise notice 'no test schools matched';
    return;
  end if;

  raise notice 'clearing: %', v_names;

  delete from payments where school_id = any(v_schools);
  delete from charges where school_id = any(v_schools);
  delete from exam_marks where exam_id in (select id from exams where school_id = any(v_schools));
  delete from exams where school_id = any(v_schools);
  delete from attendance_records where session_id in (select id from attendance_sessions where school_id = any(v_schools));
  delete from attendance_sessions where school_id = any(v_schools);
  delete from report_links where school_id = any(v_schools);
  delete from guardian_invites where school_id = any(v_schools);
  delete from guardian_links where student_id in (select id from students where school_id = any(v_schools));
  delete from cards where student_id in (select id from students where school_id = any(v_schools));
  delete from enrolments where school_id = any(v_schools);
  delete from students where school_id = any(v_schools);
  delete from group_slots where group_id in (select id from classes where school_id = any(v_schools));
  delete from sessions where school_id = any(v_schools);
  delete from notifications where school_id = any(v_schools);
  delete from classes where school_id = any(v_schools);
  delete from expenses where school_id = any(v_schools);
  delete from memberships where school_id = any(v_schools);
  delete from schools where id = any(v_schools);
end $$;

select s.name, s.org_type from schools s order by s.name;
