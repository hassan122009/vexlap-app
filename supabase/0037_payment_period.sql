-- A payment can be booked against a month, so a late payment lands on the month it pays for.
-- Same function as 0035 with that one change.

-- What a parent needs on one screen: the org's phone, a month-by-month account,
-- and their child's recent attendance. Same token gate as before.

create or replace function guardian_child(p_token text, p_student_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student uuid;
  v_target uuid;
  v_result jsonb;
begin
  select gs.student_id into v_student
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
    'school_phone', sc.phone,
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
                        where en2.student_id = v_target and p.cancelled_at is null), 0),
      'months', coalesce((
        select jsonb_agg(jsonb_build_object('period', m.period, 'charged', m.charged, 'paid', m.paid)
                         order by m.period desc)
        from (
          select u.period, sum(u.charged) as charged, sum(u.paid) as paid
          from (
            select coalesce(ch.period, to_char(ch.created_at, 'YYYY-MM')) as period, ch.amount as charged, 0::numeric as paid
            from charges ch join enrolments en on en.id = ch.enrolment_id
            where en.student_id = v_target
            union all
            select coalesce(pay.period, to_char(pay.paid_at, 'YYYY-MM')) as period, 0::numeric as charged, pay.amount as paid
            from payments pay join enrolments en2 on en2.id = pay.enrolment_id
            where en2.student_id = v_target and pay.cancelled_at is null
          ) u
          group by u.period
        ) m
      ), '[]'::jsonb)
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
