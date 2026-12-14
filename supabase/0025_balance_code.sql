-- the money list carries the student code so a receipt can print it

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
  group_active boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with rows as (
    select
      e.id as enrolment_id,
      s.id as student_id,
      s.full_name as student_name,
      s.student_code as student_code,
      g.id as group_id,
      g.name as group_name,
      coalesce((select sum(c.amount) from charges c where c.enrolment_id = e.id), 0) as charged,
      coalesce((select sum(p.amount) from payments p
                where p.enrolment_id = e.id and p.cancelled_at is null), 0) as paid,
      s.active as student_active,
      g.active as group_active
    from enrolments e
    join students s on s.id = e.student_id
    join classes g on g.id = e.group_id
    where e.school_id = p_school_id
      and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
  )
  select r.enrolment_id, r.student_id, r.student_name, r.group_id, r.group_name,
         r.charged, r.paid, r.charged - r.paid, r.student_code, r.student_active, r.group_active
  from rows r
  where r.student_active or r.charged <> r.paid
  order by r.student_name;
$$;

grant execute on function school_balances(uuid) to authenticated;
