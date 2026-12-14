-- Money is only for people with the finance permission, and never across orgs.

create or replace function enrolment_balance(p_enrolment_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school uuid;
begin
  select school_id into v_school from enrolments where id = p_enrolment_id;
  if v_school is null or not can_finance(v_school) then
    return null;
  end if;
  return coalesce((select sum(c.amount) from charges c where c.enrolment_id = p_enrolment_id), 0)
       - coalesce((select sum(p.amount) from payments p where p.enrolment_id = p_enrolment_id), 0);
end;
$$;

create or replace function group_summary(p_school_id uuid)
returns table (
  group_id uuid,
  group_name text,
  grade text,
  term text,
  price numeric,
  payment_plan text,
  student_count bigint,
  online boolean,
  subject text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.name,
    c.grade,
    c.term,
    case when can_finance(p_school_id) then c.price else 0 end,
    c.payment_plan,
    count(s.id) filter (where s.active) as student_count,
    c.is_online,
    c.subject
  from classes c
  left join students s on s.class_id = c.id
  where c.school_id = p_school_id and c.active
    and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
  group by c.id, c.name, c.grade, c.term, c.price, c.payment_plan, c.is_online, c.subject
  order by c.name;
$$;
