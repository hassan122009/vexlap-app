-- The dashboard and the class list read through security-definer RPCs, which do
-- not see RLS. Scope them the same way the tables are scoped: a teacher with
-- assigned classes sees only those, a teacher with none keeps everything.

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
    and can_see_class(c.id)
  group by c.id, c.name, c.grade, c.term, c.price, c.payment_plan, c.is_online, c.subject, c.active
  order by c.active desc, c.name;
$$;

create or replace function absence_flags(p_school_id uuid, p_threshold integer default 3)
returns table (
  student_id uuid,
  full_name text,
  guardian_phone text,
  group_name text,
  streak integer,
  last_absent date
)
language sql
security definer
set search_path = public
as $$
  with marks as (
    select ar.student_id,
           ar.status,
           ar.marked_at,
           row_number() over (partition by ar.student_id order by ar.marked_at desc) as rn
    from attendance_records ar
    join attendance_sessions s on s.id = ar.session_id
    where s.school_id = p_school_id
  ),
  streak as (
    select m.student_id, count(*) as run, max(m.marked_at) as last_at
    from marks m
    where m.rn <= (
      select coalesce(min(rn) - 1, 1000000) from marks x
      where x.student_id = m.student_id and x.status <> 'absent'
    )
      and m.status = 'absent'
    group by m.student_id
  )
  select st.id, st.full_name, coalesce(st.guardian_phone, st.father_phone, st.mother_phone),
         c.name, s.run::int, s.last_at::date
  from streak s
  join students st on st.id = s.student_id
  left join classes c on c.id = st.class_id
  where st.school_id = p_school_id and st.active and s.run >= greatest(1, p_threshold)
    and exists (select 1 from memberships m where m.school_id = p_school_id and m.user_id = auth.uid())
    and can_see_student(st.id)
  order by s.run desc, st.full_name;
$$;
