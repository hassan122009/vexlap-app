-- A payment is cancelled, never deleted: the row and its receipt number stay.

alter table payments add column if not exists cancelled_at timestamptz;
alter table payments add column if not exists cancelled_by uuid;
alter table payments add column if not exists cancel_reason text;

create index if not exists payments_live_idx on payments (enrolment_id) where cancelled_at is null;

-- balances: cancelled payments stop counting, and a deactivated student who still owes money stays visible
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
         r.charged, r.paid, r.charged - r.paid, r.student_active, r.group_active
  from rows r
  where r.student_active or r.charged <> r.paid
  order by r.student_name;
$$;

-- one enrolment's balance, same rules
create or replace function student_balance(p_enrolment_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select sum(c.amount) from charges c where c.enrolment_id = p_enrolment_id), 0)
       - coalesce((select sum(p.amount) from payments p
                   where p.enrolment_id = p_enrolment_id and p.cancelled_at is null), 0);
$$;

-- cancel a payment: returns the balance before and after so the teacher can be told
create or replace function cancel_payment(p_payment_id uuid, p_reason text default null)
returns table (balance_before numeric, balance_after numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_enrolment uuid;
  v_amount numeric;
  v_cancelled timestamptz;
  v_before numeric;
  v_after numeric;
begin
  select school_id, enrolment_id, amount, cancelled_at
    into v_school, v_enrolment, v_amount, v_cancelled
  from payments where id = p_payment_id;

  if v_school is null then
    raise exception 'الدفعة مش موجودة';
  end if;
  if not can_finance(v_school) then
    raise exception 'not allowed';
  end if;
  if v_cancelled is not null then
    raise exception 'الدفعة ملغية بالفعل';
  end if;

  v_before := student_balance(v_enrolment);

  update payments
     set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = p_reason
   where id = p_payment_id;

  v_after := student_balance(v_enrolment);
  return query select v_before, v_after;
end;
$$;

grant execute on function cancel_payment(uuid, text) to authenticated;
grant execute on function school_balances(uuid) to authenticated;
grant execute on function student_balance(uuid) to authenticated;
