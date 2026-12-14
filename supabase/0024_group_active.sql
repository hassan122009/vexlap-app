-- A deactivated class stays visible so it can be brought back and so its money still reads.

drop function if exists group_summary(uuid);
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
  subject text,
  active boolean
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
    c.subject,
    c.active
  from classes c
  left join students s on s.class_id = c.id
  where c.school_id = p_school_id
    and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
  group by c.id, c.name, c.grade, c.term, c.price, c.payment_plan, c.is_online, c.subject, c.active
  order by c.active desc, c.name;
$$;

grant execute on function group_summary(uuid) to authenticated;
