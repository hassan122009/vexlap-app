-- Absence flags and receipt numbers.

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
stable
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
  order by s.run desc, st.full_name;
$$;

-- receipts: one number per payment, per org, never reused
alter table payments add column if not exists receipt_no text;
create unique index if not exists payments_receipt_uniq on payments (school_id, receipt_no)
  where receipt_no is not null;

create or replace function payments_set_receipt()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer;
begin
  if new.receipt_no is not null then
    return new;
  end if;
  select coalesce(max(nullif(regexp_replace(receipt_no, '\D', '', 'g'), '')::int), 0) + 1
  into v_next
  from payments where school_id = new.school_id;
  new.receipt_no := v_next::text;
  return new;
end;
$$;

drop trigger if exists payments_receipt_trg on payments;
create trigger payments_receipt_trg before insert on payments
  for each row execute function payments_set_receipt();
