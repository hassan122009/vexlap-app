-- A student who moved class must appear once, with one balance, and still be able
-- to receive a payment. Balances aggregate every enrolment of the child; the row
-- carries the active enrolment and the list of all of them.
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
  period_due numeric,
  enrolment_ids uuid[]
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
      g.active as group_active,
      e.active as enrolment_active,
      e.started_at
    from enrolments e
    join students s on s.id = e.student_id
    join classes g on g.id = e.group_id
    where e.school_id = p_school_id
      and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
  ),
  per_enrolment as (
    select
      b.*,
      coalesce((select sum(c.amount) from charges c where c.enrolment_id = b.enrolment_id), 0) as charged,
      coalesce((select sum(p.amount) from payments p
                where p.enrolment_id = b.enrolment_id and p.cancelled_at is null), 0) as paid
    from base b
  ),
  by_period as (
    select
      pe.student_id,
      p.period,
      sum(p.charged) as charged,
      sum(p.paid) as paid
    from per_enrolment pe
    join (
      select c.enrolment_id, coalesce(c.period, to_char(c.created_at, 'YYYY-MM')) as period,
             sum(c.amount) as charged, 0::numeric as paid
      from charges c group by 1, 2
      union all
      select p.enrolment_id, coalesce(p.period, ''), 0::numeric, sum(p.amount)
      from payments p where p.cancelled_at is null group by 1, 2
    ) p on p.enrolment_id = pe.enrolment_id
    group by pe.student_id, p.period
  ),
  due as (
    select
      bp.student_id,
      coalesce(sum(greatest(bp.charged - bp.paid, 0)) filter (where bp.period <> ''), 0)
        - coalesce(max(greatest(bp.paid - bp.charged, 0)) filter (where bp.period = ''), 0) as amount
    from by_period bp
    group by bp.student_id
  ),
  live as (
    select distinct on (pe.student_id)
      pe.student_id,
      pe.enrolment_id,
      pe.group_id,
      pe.group_name,
      pe.group_active,
      pe.enrolment_active
    from per_enrolment pe
    order by pe.student_id, pe.enrolment_active desc, pe.started_at desc nulls last
  )
  select
    live.enrolment_id,
    pe.student_id,
    min(pe.student_name),
    live.group_id,
    live.group_name,
    sum(pe.charged),
    sum(pe.paid),
    sum(pe.charged) - sum(pe.paid),
    min(pe.student_code),
    bool_or(pe.student_active),
    live.group_active,
    greatest(coalesce(max(d.amount), 0), 0),
    array_agg(pe.enrolment_id)
  from per_enrolment pe
  join live on live.student_id = pe.student_id
  left join due d on d.student_id = pe.student_id
  group by pe.student_id, live.enrolment_id, live.group_id, live.group_name, live.group_active, live.enrolment_active
  having bool_or(pe.student_active)
      or sum(pe.charged) <> sum(pe.paid)
  order by min(pe.student_name);
$$;
grant execute on function school_balances(uuid) to authenticated;
