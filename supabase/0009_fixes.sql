-- Logic audit fixes. Run after 0008_slots.sql.

-- ---------- permission helpers ----------
create or replace function can_attend(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    my_role(p_school) in ('owner','admin','teacher','assistant')
    and coalesce((select (m.permissions->>'attendance')::boolean from memberships m
                  where m.school_id = p_school and m.user_id = auth.uid()), true),
    false);
$$;

create or replace function can_finance(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    my_role(p_school) in ('owner','admin')
    or coalesce((select (m.permissions->>'finance')::boolean from memberships m
                 where m.school_id = p_school and m.user_id = auth.uid()), false),
    false);
$$;

create or replace function can_manage_students(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    my_role(p_school) in ('owner','admin','teacher','assistant')
    and coalesce((select (m.permissions->>'students')::boolean from memberships m
                  where m.school_id = p_school and m.user_id = auth.uid()), true),
    false);
$$;

-- ---------- attendance: only staff with the attendance permission ----------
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
  if not can_attend(v_school) then
    raise exception 'not allowed to take attendance';
  end if;
  if p_date > current_date + 1 then
    raise exception 'cannot open a session in the future';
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

-- ---------- money: only finance-permitted roles ----------
drop policy if exists charges_staff on charges;
create policy charges_staff on charges for all
  using (can_finance(school_id)) with check (can_finance(school_id));
drop policy if exists charges_guardian_read on charges;
create policy charges_guardian_read on charges for select
  using (enrolment_id in (select e.id from enrolments e where e.student_id in (select my_student_ids())));

drop policy if exists payments_staff on payments;
create policy payments_staff on payments for all
  using (can_finance(school_id)) with check (can_finance(school_id));
drop policy if exists payments_guardian_read on payments;
create policy payments_guardian_read on payments for select
  using (enrolment_id in (select e.id from enrolments e where e.student_id in (select my_student_ids())));

drop policy if exists expenses_staff on expenses;
create policy expenses_staff on expenses for all
  using (can_finance(school_id)) with check (can_finance(school_id));

drop policy if exists enrolments_staff on enrolments;
create policy enrolments_staff on enrolments for all
  using (can_manage_students(school_id)) with check (can_manage_students(school_id));
drop policy if exists enrolments_guardian_read on enrolments;
create policy enrolments_guardian_read on enrolments for select
  using (student_id in (select my_student_ids()));

drop policy if exists students_staff on students;
create policy students_staff on students for all
  using (can_manage_students(school_id)) with check (can_manage_students(school_id));

drop policy if exists sessions_staff on sessions;
create policy sessions_staff on sessions for all
  using (can_attend(school_id)) with check (can_attend(school_id));

drop policy if exists group_slots_staff on group_slots;
create policy group_slots_staff on group_slots for all
  using (can_attend(school_id)) with check (can_attend(school_id));

drop policy if exists cards_staff on cards;
create policy cards_staff on cards for all
  using (can_attend(school_id)) with check (can_attend(school_id));

-- balances and group prices are money: hide them without the finance permission
create or replace function school_balances(p_school_id uuid)
returns table (
  enrolment_id uuid, student_id uuid, student_name text, group_id uuid, group_name text,
  charged numeric, paid numeric, balance numeric
)
language sql stable security definer set search_path = public as $$
  select e.id, s.id, s.full_name, g.id, g.name,
    coalesce((select sum(c.amount) from charges c where c.enrolment_id = e.id), 0),
    coalesce((select sum(p.amount) from payments p where p.enrolment_id = e.id), 0),
    coalesce((select sum(c.amount) from charges c where c.enrolment_id = e.id), 0)
      - coalesce((select sum(p.amount) from payments p where p.enrolment_id = e.id), 0)
  from enrolments e
  join students s on s.id = e.student_id
  join classes g on g.id = e.group_id
  where e.school_id = p_school_id and e.active and can_finance(p_school_id)
  order by s.full_name;
$$;

-- ---------- students: one code per org, a group is required, enrolments follow ----------
create unique index if not exists students_school_code_uniq on students (school_id, student_code);

create or replace function students_require_group()
returns trigger language plpgsql as $$
begin
  if new.class_id is null then
    raise exception 'student needs a group';
  end if;
  return new;
end;
$$;
drop trigger if exists students_require_group_trg on students;
create trigger students_require_group_trg before insert or update on students
  for each row execute function students_require_group();

create or replace function students_sync_enrolment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan text;
  v_price numeric;
  v_every integer;
begin
  if tg_op = 'UPDATE' and new.class_id is not distinct from old.class_id then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    update enrolments set active = false where student_id = new.id and group_id = old.class_id;
  end if;
  select payment_plan, price, plan_every into v_plan, v_price, v_every from classes where id = new.class_id;
  insert into enrolments (school_id, student_id, group_id, payment_plan, plan_every, price)
  values (new.school_id, new.id, new.class_id, coalesce(v_plan,'monthly'), coalesce(v_every,1), coalesce(v_price,0))
  on conflict (student_id, group_id) do update set active = true;
  return new;
end;
$$;
drop trigger if exists students_sync_enrolment_trg on students;
create trigger students_sync_enrolment_trg after insert or update of class_id on students
  for each row execute function students_sync_enrolment();

-- ---------- slots: generate in Cairo time, not the server's ----------
create or replace function generate_sessions(p_group_id uuid, p_weeks integer default 4)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid;
  v_weeks integer := greatest(1, least(coalesce(p_weeks, 4), 12));
  v_slot record;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_made integer := 0;
begin
  select school_id into v_school from classes where id = p_group_id;
  if v_school is null then
    raise exception 'group not found';
  end if;
  if not can_attend(v_school) then
    raise exception 'not allowed';
  end if;

  for v_slot in select weekday, starts_at, ends_at from group_slots where group_id = p_group_id loop
    for v_day in
      select d::date from generate_series(current_date, current_date + (v_weeks * 7 - 1), interval '1 day') d
      where extract(dow from d)::int = v_slot.weekday
    loop
      v_start := (v_day + v_slot.starts_at) at time zone 'Africa/Cairo';
      v_end := (v_day + coalesce(v_slot.ends_at, v_slot.starts_at)) at time zone 'Africa/Cairo';
      if v_start < now() - interval '1 day' then
        continue;
      end if;
      insert into sessions (school_id, group_id, starts_at, ends_at, from_timetable)
      values (v_school, p_group_id, v_start, v_end, true)
      on conflict do nothing;
      if found then
        v_made := v_made + 1;
      end if;
    end loop;
  end loop;

  return v_made;
end;
$$;

-- correct sessions generated before the timezone fix (wall clock was stored as UTC)
update sessions
set starts_at = (starts_at at time zone 'UTC') at time zone 'Africa/Cairo',
    ends_at = case when ends_at is null then null
                   else (ends_at at time zone 'UTC') at time zone 'Africa/Cairo' end
where from_timetable;

-- one charge per enrolment per period, so a repeated run cannot double-charge
create unique index if not exists charges_period_uniq
  on charges (enrolment_id, period, kind) where period is not null;
