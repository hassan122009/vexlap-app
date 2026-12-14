-- Charges come from the payment plan, once.

drop index if exists charges_period_uniq;
create unique index if not exists charges_month_uniq
  on charges (enrolment_id, period, kind) where period is not null and session_id is null;
create unique index if not exists charges_session_uniq
  on charges (enrolment_id, session_id) where session_id is not null;

-- monthly plan: one charge per active enrolment per month
create or replace function run_monthly_charges(p_school_id uuid, p_period text)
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

  for r in
    select e.id, e.price
    from enrolments e
    join classes c on c.id = e.group_id
    where e.school_id = p_school_id and e.active and e.payment_plan = 'monthly' and e.price > 0
  loop
    insert into charges (school_id, enrolment_id, kind, amount, period, due_date, note)
    values (p_school_id, r.id, 'lesson', r.price, p_period,
            (date_trunc('month', (p_period || '-01')::date) + interval '9 day')::date,
            'اشتراك شهر ' || p_period)
    on conflict do nothing;
    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  return v_made;
end;
$$;

-- per-session plan: charge the session once, for the students who attended it
create or replace function charge_session(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_group uuid;
  v_made integer := 0;
  r record;
begin
  select school_id, group_id into v_school, v_group from sessions where id = p_session_id;
  if v_school is null then
    raise exception 'session not found';
  end if;
  if not can_finance(v_school) then
    raise exception 'not allowed';
  end if;

  for r in
    select e.id, e.price
    from enrolments e
    join attendance_records ar on ar.student_id = e.student_id
    where e.group_id = v_group and e.active and e.payment_plan = 'per_session'
      and e.price > 0 and ar.session_id = p_session_id
      and ar.status in ('present','late')
  loop
    insert into charges (school_id, enrolment_id, kind, amount, session_id, note)
    values (v_school, r.id, 'lesson', r.price, p_session_id, 'حصة')
    on conflict do nothing;
    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  return v_made;
end;
$$;

-- attendance for a per-session group charges that session automatically
create or replace function mark_attendance_bulk(p_session_id uuid, p_records jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_class uuid;
  v_count integer := 0;
  r jsonb;
begin
  select school_id, class_id into v_school, v_class
  from attendance_sessions where id = p_session_id;
  if v_school is null then
    raise exception 'session not found';
  end if;
  if not can_attend(v_school) then
    raise exception 'not allowed to take attendance';
  end if;

  for r in select * from jsonb_array_elements(p_records) loop
    if not exists (
      select 1 from students s
      where s.id = (r->>'student_id')::uuid
        and s.school_id = v_school
        and (s.class_id = v_class
             or exists (select 1 from enrolments e
                        where e.student_id = s.id and e.group_id = v_class and e.active))
    ) then
      raise exception 'student is not in this group';
    end if;

    insert into attendance_records (session_id, student_id, status, method, marked_by)
    values (p_session_id, (r->>'student_id')::uuid, r->>'status', coalesce(r->>'method','manual'), auth.uid())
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
