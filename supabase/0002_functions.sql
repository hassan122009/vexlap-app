-- VexLap — functions the app calls through supabase.rpc()
-- Run AFTER supabase/schema.sql in the Supabase SQL editor.
-- Each function is security definer so onboarding and attendance writes work
-- even though the tables themselves are locked down by row level security.

-- ---------- onboarding: create a school and make the caller its owner ----------
create or replace function create_school_with_owner(
  p_name text,
  p_slug text,
  p_phone text default null,
  p_address text default null,
  p_full_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_school uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'school name is required';
  end if;

  insert into profiles (id, full_name)
  values (v_uid, p_full_name)
  on conflict (id) do update
    set full_name = coalesce(excluded.full_name, profiles.full_name);

  insert into schools (name, slug, phone, address)
  values (trim(p_name), p_slug, p_phone, p_address)
  returning id into v_school;

  insert into memberships (school_id, user_id, role)
  values (v_school, v_uid, 'owner');

  return v_school;
end;
$$;

revoke all on function create_school_with_owner(text, text, text, text, text) from public;
grant execute on function create_school_with_owner(text, text, text, text, text) to authenticated;

-- ---------- open (or reuse) an attendance session ----------
create or replace function open_attendance_session(
  p_class_id uuid,
  p_date date,
  p_period text default 'morning'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_session uuid;
begin
  select school_id into v_school from classes where id = p_class_id;
  if v_school is null then
    raise exception 'class not found';
  end if;
  if not exists (
    select 1 from memberships where school_id = v_school and user_id = auth.uid()
  ) then
    raise exception 'not a member of this school';
  end if;

  select id into v_session
  from attendance_sessions
  where class_id = p_class_id and session_date = p_date and period = p_period;

  if v_session is null then
    insert into attendance_sessions (school_id, class_id, session_date, period, opened_by)
    values (v_school, p_class_id, p_date, p_period, auth.uid())
    returning id into v_session;
  end if;

  return v_session;
end;
$$;

revoke all on function open_attendance_session(uuid, date, text) from public;
grant execute on function open_attendance_session(uuid, date, text) to authenticated;

-- ---------- save a batch of attendance marks ----------
create or replace function mark_attendance_bulk(p_session_id uuid, p_records jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_count integer := 0;
  r jsonb;
begin
  select school_id into v_school from attendance_sessions where id = p_session_id;
  if v_school is null then
    raise exception 'session not found';
  end if;
  if not exists (
    select 1 from memberships where school_id = v_school and user_id = auth.uid()
  ) then
    raise exception 'not a member of this school';
  end if;

  for r in select * from jsonb_array_elements(p_records) loop
    insert into attendance_records (session_id, student_id, status, method, marked_by)
    values (
      p_session_id,
      (r->>'student_id')::uuid,
      r->>'status',
      coalesce(r->>'method', 'manual'),
      auth.uid()
    )
    on conflict (session_id, student_id) do update
      set status = excluded.status,
          method = excluded.method,
          marked_by = excluded.marked_by,
          marked_at = now();
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function mark_attendance_bulk(uuid, jsonb) from public;
grant execute on function mark_attendance_bulk(uuid, jsonb) to authenticated;

-- ---------- per-class attendance summary for one day ----------
create or replace function session_summary(p_school_id uuid, p_date date)
returns table (
  class_id uuid,
  class_name text,
  grade text,
  total_students bigint,
  present bigint,
  absent bigint,
  late bigint,
  excused bigint,
  marked bigint,
  session_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id as class_id,
    c.name as class_name,
    c.grade,
    count(s.id) as total_students,
    count(ar.id) filter (where ar.status = 'present') as present,
    count(ar.id) filter (where ar.status = 'absent') as absent,
    count(ar.id) filter (where ar.status = 'late') as late,
    count(ar.id) filter (where ar.status = 'excused') as excused,
    count(ar.id) as marked,
    ses.id as session_id
  from classes c
  left join students s on s.class_id = c.id and s.active
  left join lateral (
    select id from attendance_sessions
    where class_id = c.id and session_date = p_date
    order by opened_at desc
    limit 1
  ) ses on true
  left join attendance_records ar on ar.session_id = ses.id and ar.student_id = s.id
  where c.school_id = p_school_id
    and exists (
      select 1 from memberships m
      where m.school_id = p_school_id and m.user_id = auth.uid()
    )
  group by c.id, c.name, c.grade, ses.id
  order by c.name;
$$;

revoke all on function session_summary(uuid, date) from public;
grant execute on function session_summary(uuid, date) to authenticated;
