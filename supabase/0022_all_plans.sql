-- Batch 3: every payment plan produces its charge.

create or replace function run_charges(p_school_id uuid, p_from date, p_to date, p_period text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_made integer := 0;
  r record;
begin
  if not can_finance(p_school_id) then
    raise exception 'not allowed';
  end if;
  if p_period is null or p_period !~ '^\d{4}-\d{2}$' then
    raise exception 'period must look like 2026-12';
  end if;

  -- per attended session: per_session (paid each lesson) and postpaid (settled after each lesson)
  for r in
    select ses.id as session_id, ses.class_id, ar.student_id
    from attendance_sessions ses
    join attendance_records ar on ar.session_id = ses.id
    where ses.school_id = p_school_id
      and ses.session_date between p_from and p_to
      and ar.status in ('present','late')
  loop
    insert into charges (school_id, enrolment_id, kind, amount, attendance_session_id, note)
    select p_school_id, e.id, 'lesson', e.price, r.session_id,
           case when e.payment_plan = 'postpaid' then 'حصة (بعد كل حصص)' else 'حصة' end
    from enrolments e
    where e.student_id = r.student_id
      and e.school_id = p_school_id
      and e.active
      and e.price > 0
      and e.payment_plan in ('per_session','postpaid')
      and e.group_id = r.class_id
    on conflict do nothing;

    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  -- one charge per month: monthly (paid for the month) and prepaid (package paid in advance)
  for r in
    select e.id, e.price, e.payment_plan
    from enrolments e
    where e.school_id = p_school_id
      and e.active
      and e.price > 0
      and e.payment_plan in ('monthly','prepaid')
  loop
    insert into charges (school_id, enrolment_id, kind, amount, period, due_date, note)
    values (p_school_id, r.id, 'lesson', r.price, p_period,
            (date_trunc('month', (p_period || '-01')::date) + interval '9 day')::date,
            case when r.payment_plan = 'prepaid'
                 then 'باكدج مقدم ' || p_period
                 else 'اشتراك شهر ' || p_period end)
    on conflict do nothing;

    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  return v_made;
end;
$$;

grant execute on function run_charges(uuid, date, date, text) to authenticated;
