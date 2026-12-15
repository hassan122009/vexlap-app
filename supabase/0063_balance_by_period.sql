-- A payment booked to a month only counts against that month's charges, so a
-- student who paid November but still owes December does not read as settled.
drop function if exists school_balances(uuid);
create or replace function school_balances(p_school_id uuid)
returns table (
  enrolment_id uuid,
  student_id uuid,
  student_name text,
  group_id uuid,
  group_name text,
  charged numeric,
  paid numeric,
  balance numeric,
  student_code text,
  student_active boolean,
  group_active boolean,
  period_due numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select
      e.id as enrolment_id,
      s.id as student_id,
      s.full_name as student_name,
      s.student_code as student_code,
      g.id as group_id,
      g.name as group_name,
      s.active as student_active,
      g.active as group_active
    from enrolments e
    join students s on s.id = e.student_id
    join classes g on g.id = e.group_id
    where e.school_id = p_school_id
      and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
  ),
  money as (
    select
      b.enrolment_id,
      coalesce((select sum(c.amount) from charges c where c.enrolment_id = b.enrolment_id), 0) as charged,
      coalesce((select sum(p.amount) from payments p
                where p.enrolment_id = b.enrolment_id and p.cancelled_at is null), 0) as paid
    from base b
  ),
  by_period as (
    select
      b.enrolment_id,
      p.period,
      sum(p.charged) as charged,
      sum(p.paid) as paid
    from base b
    join (
      select c.enrolment_id, coalesce(c.period, to_char(c.created_at, 'YYYY-MM')) as period,
             sum(c.amount) as charged, 0::numeric as paid
      from charges c group by 1, 2
      union all
      select p.enrolment_id, coalesce(p.period, ''), 0::numeric, sum(p.amount)
      from payments p where p.cancelled_at is null group by 1, 2
    ) p on p.enrolment_id = b.enrolment_id
    group by b.enrolment_id, p.period
  ),
  period_due as (
    select
      b.enrolment_id,
      coalesce(sum(greatest(bp.charged - bp.paid, 0)) filter (where bp.period <> ''), 0)
        - coalesce(max(greatest(bp.paid - bp.charged, 0)) filter (where bp.period = ''), 0) as due
    from base b
    left join by_period bp on bp.enrolment_id = b.enrolment_id
    group by b.enrolment_id
  )
  select
    b.enrolment_id, b.student_id, b.student_name, b.group_id, b.group_name,
    m.charged, m.paid, m.charged - m.paid, b.student_code, b.student_active, b.group_active,
    greatest(coalesce(pd.due, 0), 0) as period_due
  from base b
  join money m on m.enrolment_id = b.enrolment_id
  left join period_due pd on pd.enrolment_id = b.enrolment_id
  where b.student_active or m.charged <> m.paid
  order by b.student_name;
$$;
grant execute on function school_balances(uuid) to authenticated;
