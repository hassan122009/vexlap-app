-- Clears every test school and everything under it. Run only with the service token.
-- Targets orgs whose name matches one of the patterns below; nothing else is touched.

do $$
declare
  -- Names change, so the test orgs are also pinned by id: the demo school and the
  -- reviewer's school keep their data and no longer match a pattern.
  v_ids uuid[] := array[
    'c44a4a28-102c-4731-8e15-11b6b67485ed',  -- demo school (Nile)
    'ec8a8a77-e84b-4208-8c80-b876d03f0d08',  -- reviewer school (Andalus)
    '4596f19c-438a-4272-b8ce-3bfdf31cbc0b',
    '6d011118-52a5-4cd8-92e9-20376b95a94c',
    '100dbb9b-c3df-4ef8-8f1e-b6ade41803a9',
    '13b45633-f209-40c8-a18f-70d4d3e24e7a',
    '1c374fbc-ef8c-4390-b8ff-54879b605c5f',
    '64d89f97-546b-4420-9d7f-a98e117df4c9',
    '8214e4dd-dfc6-402e-90a0-931cad3d0bdd',
    'ddca77db-7631-4cf6-854e-58bc18ea0007',
    '3334ff5c-d143-435c-9024-e7e7f46cfefd'
  ];
  v_patterns text[] := array['Test School%', '%delete me%', 'مدرسة مراجعة مستقلة', 'مدرسة تجريبية%'];
  v_schools uuid[];
  v_names text;
begin
  select array_agg(id), string_agg(name, '، ') into v_schools, v_names
  from schools where id = any(v_ids) or name ilike any(v_patterns);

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
