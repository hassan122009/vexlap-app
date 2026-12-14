-- A school charges per session: turn held sessions into charges.

create or replace function run_session_charges(p_school_id uuid, p_from date, p_to date)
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

  -- every attendance session in the window that has a present or late student
  for r in
    select ses.id as session_id, ar.student_id
    from attendance_sessions ses
    join attendance_records ar on ar.session_id = ses.id
    where ses.school_id = p_school_id
      and ses.session_date between p_from and p_to
      and ar.status in ('present','late')
  loop
    insert into charges (school_id, enrolment_id, kind, amount, session_id, note)
    select p_school_id, e.id, 'lesson', e.price, r.session_id, 'حصة'
    from enrolments e
    join students s on s.id = e.student_id
    where e.student_id = r.student_id
      and e.school_id = p_school_id
      and e.active
      and e.price > 0
      and e.payment_plan = 'per_session'
      and (s.class_id = (select class_id from attendance_sessions where id = r.session_id)
           or exists (select 1 from enrolments e2
                      where e2.student_id = r.student_id
                        and e2.group_id = (select class_id from attendance_sessions where id = r.session_id)
                        and e2.active))
    on conflict do nothing;

    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  return v_made;
end;
$$;

grant execute on function run_session_charges(uuid, date, date) to authenticated;
