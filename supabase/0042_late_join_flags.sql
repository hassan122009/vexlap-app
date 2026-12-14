-- Charges raised for a student who joined the class after the month started.
-- The generator charges a full month; this lists who that rule touched so the
-- owner can see them in one place.
create or replace function late_join_charges(p_school_id uuid, p_period text)
returns table (
  charge_id uuid,
  student_name text,
  group_name text,
  amount numeric,
  joined_at date
)
language sql
security definer
set search_path = public
as $$
  select ch.id, st.full_name, c.name, ch.amount, e.created_at::date
  from charges ch
  join enrolments e on e.id = ch.enrolment_id
  join students st on st.id = e.student_id
  join classes c on c.id = e.group_id
  where ch.school_id = p_school_id
    and ch.period = p_period
    and can_finance(p_school_id)
    and e.created_at::date > (p_period || '-01')::date
  order by e.created_at desc, st.full_name;
$$;
grant execute on function late_join_charges(uuid, text) to authenticated;

create or replace function adjust_charge(p_charge_id uuid, p_amount numeric)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
begin
  select school_id into v_school from charges where id = p_charge_id;
  if v_school is null then
    raise exception 'charge not found';
  end if;
  if not can_finance(v_school) then
    raise exception 'not allowed';
  end if;
  if p_amount is null or p_amount < 0 then
    raise exception 'amount must be zero or more';
  end if;
  update charges set amount = p_amount where id = p_charge_id;
  return p_amount;
end;
$$;
grant execute on function adjust_charge(uuid, numeric) to authenticated;
