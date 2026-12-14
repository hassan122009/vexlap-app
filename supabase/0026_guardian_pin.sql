-- A guardian gets in with the student code and a six digit PIN. No email, no SMS.

create table if not exists guardian_pins (
  student_id uuid primary key references students(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists guardian_sessions (
  token text primary key,
  student_id uuid not null references students(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '180 days',
  last_seen timestamptz
);

alter table guardian_pins enable row level security;
alter table guardian_sessions enable row level security;

drop policy if exists guardian_pins_staff on guardian_pins;
create policy guardian_pins_staff on guardian_pins for all
  using (can_manage_students(school_id)) with check (can_manage_students(school_id));

-- sessions are only ever read through the security-definer functions below
drop policy if exists guardian_sessions_none on guardian_sessions;
create policy guardian_sessions_none on guardian_sessions for select using (false);

-- the school makes or resets a PIN; the old PIN and its sessions die with it
create or replace function set_guardian_pin(p_student_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_pin text;
begin
  select school_id into v_school from students where id = p_student_id;
  if v_school is null then
    raise exception 'الطالب مش موجود';
  end if;
  if not can_manage_students(v_school) then
    raise exception 'not allowed';
  end if;

  v_pin := lpad((floor(random() * 1000000))::int::text, 6, '0');

  insert into guardian_pins (student_id, school_id, pin_hash, failed_attempts, locked_until, updated_at)
  values (p_student_id, v_school, crypt(v_pin, gen_salt('bf')), 0, null, now())
  on conflict (student_id) do update
    set pin_hash = excluded.pin_hash,
        failed_attempts = 0,
        locked_until = null,
        updated_at = now();

  delete from guardian_sessions where student_id = p_student_id;
  return v_pin;
end;
$$;

-- a parent signs in with the code printed on the card and the PIN the school gave them
create or replace function guardian_login(p_student_code text, p_pin text)
returns table (token text, student_name text, school_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := trim(coalesce(p_student_code, ''));
  v_pin text := trim(coalesce(p_pin, ''));
  v_student uuid;
  v_school uuid;
  v_hash text;
  v_locked timestamptz;
  v_failed integer;
  v_token text;
begin
  if v_code = '' or v_pin !~ '^[0-9]{6}$' then
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  select s.id, s.school_id into v_student, v_school
  from students s
  where upper(s.student_code) = upper(v_code) and s.active
  limit 1;

  if v_student is null then
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  select pin_hash, locked_until, failed_attempts into v_hash, v_locked, v_failed
  from guardian_pins where student_id = v_student;

  if v_hash is null then
    raise exception 'المدرسة لسه ما عملتش رقم سري للطالب ده';
  end if;

  if v_locked is not null and v_locked > now() then
    raise exception 'محاولات كتير غلط. جرّب تاني بعد شوية.';
  end if;

  if crypt(v_pin, v_hash) <> v_hash then
    update guardian_pins
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
     where student_id = v_student;
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  update guardian_pins set failed_attempts = 0, locked_until = null where student_id = v_student;

  v_token := encode(gen_random_bytes(24), 'hex');
  insert into guardian_sessions (token, student_id, school_id) values (v_token, v_student, v_school);

  return query
    select v_token, s.full_name, sc.name
    from students s join schools sc on sc.id = s.school_id
    where s.id = v_student;
end;
$$;

-- one guardian may have more than one child at the same school
create or replace function guardian_children(p_token text)
returns table (student_id uuid, student_name text, student_code text, group_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student uuid;
  v_school uuid;
  v_phone text;
begin
  select gs.student_id, gs.school_id into v_student, v_school
  from guardian_sessions gs where gs.token = p_token and gs.expires_at > now();
  if v_student is null then
    raise exception 'الجلسة انتهت. ادخل تاني بالكود والرقم السري.';
  end if;

  update guardian_sessions set last_seen = now() where token = p_token;

  select coalesce(nullif(trim(s.guardian_phone), ''), nullif(trim(s.father_phone), ''), nullif(trim(s.mother_phone), ''))
    into v_phone
  from students s where s.id = v_student;

  return query
    select s.id, s.full_name, s.student_code, c.name
    from students s
    left join classes c on c.id = s.class_id
    where s.school_id = v_school
      and s.active
      and (
        s.id = v_student
        or (v_phone is not null and (
             trim(coalesce(s.guardian_phone, '')) = v_phone
          or trim(coalesce(s.father_phone, '')) = v_phone
          or trim(coalesce(s.mother_phone, '')) = v_phone))
      )
    order by s.full_name;
end;
$$;

-- the standing page a parent keeps: attendance, marks and money for one child
create or replace function guardian_child(p_token text, p_student_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student uuid;
  v_school uuid;
  v_target uuid;
  v_result jsonb;
begin
  select gs.student_id, gs.school_id into v_student, v_school
  from guardian_sessions gs where gs.token = p_token and gs.expires_at > now();
  if v_student is null then
    raise exception 'الجلسة انتهت. ادخل تاني بالكود والرقم السري.';
  end if;

  v_target := coalesce(p_student_id, v_student);

  if not exists (select 1 from guardian_children(p_token) g where g.student_id = v_target) then
    raise exception 'الطالب ده مش تابع للحساب';
  end if;

  select jsonb_build_object(
    'ok', true,
    'student', s.full_name,
    'code', s.student_code,
    'group', c.name,
    'school', sc.name,
    'attendance', (
      select jsonb_build_object(
        'present', count(*) filter (where ar.status in ('present','late')),
        'absent', count(*) filter (where ar.status = 'absent'),
        'excused', count(*) filter (where ar.status = 'excused'),
        'sessions', coalesce(jsonb_agg(jsonb_build_object('date', ses.session_date, 'status', ar.status)
                                       order by ses.session_date desc) filter (where ses.id is not null), '[]'::jsonb)
      )
      from attendance_records ar
      join attendance_sessions ses on ses.id = ar.session_id
      where ar.student_id = v_target
    ),
    'exams', coalesce((
      select jsonb_agg(jsonb_build_object('title', e.title, 'score', m.score, 'max', e.max_score, 'date', e.exam_date)
                       order by e.exam_date desc)
      from exam_marks m join exams e on e.id = m.exam_id
      where m.student_id = v_target
    ), '[]'::jsonb),
    'money', jsonb_build_object(
      'charged', coalesce((select sum(ch.amount) from charges ch
                           join enrolments en on en.id = ch.enrolment_id
                           where en.student_id = v_target), 0),
      'paid', coalesce((select sum(p.amount) from payments p
                        join enrolments en2 on en2.id = p.enrolment_id
                        where en2.student_id = v_target and p.cancelled_at is null), 0)
    )
  ) into v_result
  from students s
  left join classes c on c.id = s.class_id
  join schools sc on sc.id = s.school_id
  where s.id = v_target;

  update guardian_sessions set last_seen = now() where token = p_token;
  return v_result;
end;
$$;

create or replace function guardian_logout(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from guardian_sessions where token = p_token;
$$;

grant execute on function set_guardian_pin(uuid) to authenticated;
grant execute on function guardian_login(text, text) to anon, authenticated;
grant execute on function guardian_children(text) to anon, authenticated;
grant execute on function guardian_child(text, uuid) to anon, authenticated;
grant execute on function guardian_logout(text) to anon, authenticated;
