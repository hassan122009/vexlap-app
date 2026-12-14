-- A shareable, expiring report link per student, readable without signing in.

create table if not exists report_links (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  token      uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '30 days',
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists report_links_student_idx on report_links (student_id);

alter table report_links enable row level security;
drop policy if exists report_links_staff on report_links;
create policy report_links_staff on report_links for all
  using (school_id in (select my_school_ids()) and can_manage_students(school_id))
  with check (school_id in (select my_school_ids()) and can_manage_students(school_id));

create or replace function create_report_link(p_student_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_token uuid;
begin
  select school_id into v_school from students where id = p_student_id;
  if v_school is null then
    raise exception 'student not found';
  end if;
  if not can_manage_students(v_school) then
    raise exception 'not allowed';
  end if;

  select token into v_token from report_links
  where student_id = p_student_id and expires_at > now()
  order by created_at desc limit 1;

  if v_token is null then
    insert into report_links (school_id, student_id, created_by)
    values (v_school, p_student_id, auth.uid())
    returning token into v_token;
  end if;

  return v_token;
end;
$$;

-- the public payload: one student, no ids, no contact details
create or replace function public_report(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
  v_result jsonb;
begin
  select rl.student_id, rl.school_id, rl.expires_at, s.full_name, s.class_id,
         sc.name as school_name, c.name as group_name
  into v_row
  from report_links rl
  join students s on s.id = rl.student_id
  join schools sc on sc.id = rl.school_id
  left join classes c on c.id = s.class_id
  where rl.token = p_token;

  if v_row.student_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_row.expires_at < now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  select jsonb_build_object(
    'ok', true,
    'student', v_row.full_name,
    'group', v_row.group_name,
    'school', v_row.school_name,
    'expires_at', v_row.expires_at,
    'attendance', (
      select jsonb_build_object(
        'present', count(*) filter (where ar.status in ('present','late')),
        'absent', count(*) filter (where ar.status = 'absent'),
        'excused', count(*) filter (where ar.status = 'excused'),
        'sessions', jsonb_agg(jsonb_build_object('date', ses.session_date, 'status', ar.status)
                              order by ses.session_date desc)
      )
      from attendance_records ar
      join attendance_sessions ses on ses.id = ar.session_id
      where ar.student_id = v_row.student_id
    ),
    'exams', (
      select coalesce(jsonb_agg(jsonb_build_object('title', e.title, 'score', m.score, 'max', e.max_score,
                                                   'date', e.exam_date) order by e.exam_date desc), '[]'::jsonb)
      from exam_marks m join exams e on e.id = m.exam_id
      where m.student_id = v_row.student_id
    ),
    'money', (
      select jsonb_build_object(
        'charged', coalesce(sum(c.amount), 0),
        'paid', coalesce((select sum(p.amount) from payments p
                          join enrolments e2 on e2.id = p.enrolment_id
                          where e2.student_id = v_row.student_id), 0)
      )
      from charges c
      join enrolments e on e.id = c.enrolment_id
      where e.student_id = v_row.student_id
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function create_report_link(uuid) from public;
grant execute on function create_report_link(uuid) to authenticated;
revoke all on function public_report(uuid) from public;
grant execute on function public_report(uuid) to anon, authenticated;
