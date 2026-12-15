-- The late-join flag used the enrolment row's created_at, which is when the app
-- learned about the student (an import of 300 lights up 300 warnings). Flag on
-- the join date the user actually gives instead; no date means "from the start
-- of the month", so that student is a plain full-month student and never flagged.
alter table enrolments add column if not exists joined_on date;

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
  select ch.id, st.full_name, c.name, ch.amount, e.joined_on
  from charges ch
  join enrolments e on e.id = ch.enrolment_id
  join students st on st.id = e.student_id
  join classes c on c.id = e.group_id
  where ch.school_id = p_school_id
    and ch.period = p_period
    and can_finance(p_school_id)
    and e.joined_on is not null
    and e.joined_on > (p_period || '-01')::date
  order by e.joined_on desc, st.full_name;
$$;
grant execute on function late_join_charges(uuid, text) to authenticated;
