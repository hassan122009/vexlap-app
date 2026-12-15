-- Review pass: a session charge belongs to a month, and a guardian gets one code
-- that covers every child of theirs.

-- 1. Every charge carries the period it belongs to. A per-session charge takes the
--    month of the session it was charged for, so the month box, the statement and
--    the receipt all count the same money.
create or replace function charges_fill_period()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date;
begin
  if new.period is null and new.attendance_session_id is not null then
    select session_date into v_date from attendance_sessions where id = new.attendance_session_id;
    if v_date is not null then
      new.period := to_char(v_date, 'YYYY-MM');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists charges_period_fill on charges;
create trigger charges_period_fill
before insert on charges
for each row execute function charges_fill_period();

-- a session charge is unique per session, not per month: the month index is for
-- plan charges only, otherwise a student with two lessons in one month collides
drop index if exists charges_month_uniq;
create unique index charges_month_uniq
  on charges (enrolment_id, period, kind)
  where period is not null and session_id is null and attendance_session_id is null;

update charges c
set period = to_char(a.session_date, 'YYYY-MM')
from attendance_sessions a
where c.attendance_session_id = a.id
  and c.period is null;

create or replace function run_charges(p_school_id uuid, p_from date, p_to date, p_period text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_made integer := 0;
  r record;
begin
  if not can_finance(p_school_id) then
    raise exception 'not allowed';
  end if;
  if p_period is null or p_period !~ '^\d{4}-\d{2}$' then
    raise exception 'period must look like 2026-12';
  end if;

  -- per attended session: per_session (paid each lesson) and postpaid (settled after each lesson)
  for r in
    select ses.id as session_id, ses.class_id, ar.student_id, ses.session_date
    from attendance_sessions ses
    join attendance_records ar on ar.session_id = ses.id
    where ses.school_id = p_school_id
      and ses.session_date between p_from and p_to
      and ar.status in ('present','late')
  loop
    insert into charges (school_id, enrolment_id, kind, amount, attendance_session_id, period, note)
    select p_school_id, e.id, 'lesson', e.price, r.session_id,
           to_char(r.session_date, 'YYYY-MM'),
           case when e.payment_plan = 'postpaid' then 'حصة (بعد كل حصص)' else 'حصة' end
    from enrolments e
    where e.student_id = r.student_id
      and e.school_id = p_school_id
      and e.active
      and e.price > 0
      and e.payment_plan in ('per_session','postpaid')
      and e.group_id = r.class_id
    on conflict do nothing;

    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  -- one charge per month: monthly (paid for the month) and prepaid (package paid in advance)
  for r in
    select e.id, e.price, e.payment_plan
    from enrolments e
    where e.school_id = p_school_id
      and e.active
      and e.price > 0
      and e.payment_plan in ('monthly','prepaid')
  loop
    insert into charges (school_id, enrolment_id, kind, amount, period, due_date, note)
    values (p_school_id, r.id, 'lesson', r.price, p_period,
            (date_trunc('month', (p_period || '-01')::date) + interval '9 day')::date,
            case when r.payment_plan = 'prepaid'
                 then 'باكدج مقدم ' || p_period
                 else 'اشتراك شهر ' || p_period end)
    on conflict do nothing;

    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  return v_made;
end;
$$;
grant execute on function run_charges(uuid, date, date, text) to authenticated;

-- 2. One guardian code per phone, not per student. Siblings share a phone in Egypt,
--    so they share one code and one login that sees all of them.
create table if not exists guardian_phone_pins (
  school_id uuid not null references schools(id) on delete cascade,
  phone text not null,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (school_id, phone)
);
alter table guardian_phone_pins enable row level security;

-- keep every PIN that already works: the newest student PIN on a phone becomes that phone's PIN
insert into guardian_phone_pins (school_id, phone, pin_hash, failed_attempts, updated_at)
select distinct on (st.school_id, p.phone)
       st.school_id, p.phone, gp.pin_hash, gp.failed_attempts, gp.updated_at
from students st
join guardian_pins gp on gp.student_id = st.id
cross join lateral (
  select regexp_replace(
           coalesce(nullif(trim(st.guardian_phone), ''), nullif(trim(st.father_phone), ''), nullif(trim(st.mother_phone), '')),
           '\D', '', 'g') as phone
) p
where coalesce(p.phone, '') <> ''
order by st.school_id, p.phone, gp.updated_at desc
on conflict do nothing;

create or replace function guardian_phone_of(p_student_id uuid)
returns text
language sql
security definer
set search_path = public
as $$
  select regexp_replace(
           coalesce(nullif(trim(s.guardian_phone), ''), nullif(trim(s.father_phone), ''), nullif(trim(s.mother_phone), '')),
           '\D', '', 'g')
  from students s
  where s.id = p_student_id;
$$;

-- the school issues one code to the guardian, and it opens every child of theirs
create or replace function set_guardian_pin(p_student_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid;
  v_phone text;
  v_pin text;
begin
  select school_id into v_school from students where id = p_student_id;
  if v_school is null then
    raise exception 'الطالب مش موجود';
  end if;
  if not can_finance(v_school) then
    raise exception 'مش مسموح';
  end if;

  v_phone := guardian_phone_of(p_student_id);
  if coalesce(v_phone, '') = '' then
    raise exception 'مفيش رقم ولي أمر على الطالب ده';
  end if;

  v_pin := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into guardian_phone_pins (school_id, phone, pin_hash, failed_attempts, updated_at)
  values (v_school, v_phone, crypt(v_pin, gen_salt('bf')), 0, now())
  on conflict (school_id, phone) do update
    set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();

  delete from guardian_sessions gs
  using students st
  where gs.student_id = st.id
    and st.school_id = v_school
    and regexp_replace(
          coalesce(nullif(trim(st.guardian_phone), ''), nullif(trim(st.father_phone), ''), nullif(trim(st.mother_phone), '')),
          '\D', '', 'g') = v_phone;

  return v_pin;
end;
$$;

drop function if exists issue_guardian_pins_bulk(uuid, boolean);
create or replace function issue_guardian_pins_bulk(p_school_id uuid, p_only_missing boolean default true)
returns table (phone text, guardian_name text, children text, student_codes text, pin text)
language plpgsql
security definer
set search_path = 'public', 'extensions'
as $$
#variable_conflict use_column
declare
  v_row record;
  v_pin text;
begin
  if not can_finance(p_school_id) then
    raise exception 'مش مسموح: المالية بتاعت المالك والأدمن بس.';
  end if;

  for v_row in
    select
      p.phone,
      coalesce(nullif(trim(min(st.guardian_name)), ''), nullif(trim(min(st.father_name)), ''), 'ولي أمر') as guardian_name,
      string_agg(st.full_name, ' · ' order by st.full_name) as children,
      string_agg(st.student_code, ' · ' order by st.full_name) as student_codes
    from students st
    cross join lateral (
      select regexp_replace(
               coalesce(nullif(trim(st.guardian_phone), ''), nullif(trim(st.father_phone), ''), nullif(trim(st.mother_phone), '')),
               '\D', '', 'g') as phone
    ) p
    where st.school_id = p_school_id
      and coalesce(p.phone, '') <> ''
    group by p.phone
    having (not p_only_missing)
        or not exists (select 1 from guardian_phone_pins gp where gp.school_id = p_school_id and gp.phone = p.phone)
    order by 2
  loop
    v_pin := lpad((floor(random() * 1000000))::int::text, 6, '0');
    insert into guardian_phone_pins (school_id, phone, pin_hash, failed_attempts, updated_at)
    values (p_school_id, v_row.phone, crypt(v_pin, gen_salt('bf')), 0, now())
    on conflict (school_id, phone) do update
      set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();

    delete from guardian_sessions gs
    using students st
    where gs.student_id = st.id
      and st.school_id = p_school_id
      and regexp_replace(
            coalesce(nullif(trim(st.guardian_phone), ''), nullif(trim(st.father_phone), ''), nullif(trim(st.mother_phone), '')),
            '\D', '', 'g') = v_row.phone;

    phone := v_row.phone;
    guardian_name := v_row.guardian_name;
    children := v_row.children;
    student_codes := v_row.student_codes;
    pin := v_pin;
    return next;
  end loop;
end;
$$;
grant execute on function issue_guardian_pins_bulk(uuid, boolean) to authenticated;

drop function if exists guardian_login(text, text);
create or replace function guardian_login(p_student_code text, p_pin text)
returns table (token text, student_name text, school_name text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := trim(coalesce(p_student_code, ''));
  v_pin text := trim(coalesce(p_pin, ''));
  v_student uuid;
  v_school uuid;
  v_phone text;
  v_hash text;
  v_locked timestamptz;
  v_token text;
begin
  if v_code = '' or v_pin !~ '^[0-9]{6}$' then
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  select s.id, s.school_id into v_student, v_school
  from students s
  where upper(s.student_code) = upper(v_code) and s.active
  limit 1;

  if v_student is null then
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  v_phone := guardian_phone_of(v_student);

  select gp.pin_hash, gp.locked_until into v_hash, v_locked
  from guardian_phone_pins gp
  where gp.school_id = v_school and gp.phone = coalesce(v_phone, '');

  if v_hash is null then
    raise exception 'المؤسسة لسه ما عملتش رقم سري لولي الأمر ده';
  end if;

  if v_locked is not null and v_locked > now() then
    raise exception 'محاولات كتير غلط. جرّب تاني بعد شوية.';
  end if;

  if crypt(v_pin, v_hash) <> v_hash then
    update guardian_phone_pins
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
     where school_id = v_school and phone = coalesce(v_phone, '');
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  update guardian_phone_pins set failed_attempts = 0, locked_until = null
  where school_id = v_school and phone = coalesce(v_phone, '');

  v_token := encode(gen_random_bytes(24), 'hex');
  insert into guardian_sessions (token, student_id, school_id) values (v_token, v_student, v_school);

  return query
    select v_token, s.full_name, sc.name
    from students s join schools sc on sc.id = s.school_id
    where s.id = v_student;
end;
$$;
grant execute on function guardian_login(text, text) to anon, authenticated;

-- the guardians screen lists people, not students: one row per guardian phone
drop function if exists guardian_access_overview(uuid);
create or replace function guardian_access_overview(p_school_id uuid)
returns table (
  phone text,
  guardian_name text,
  children text,
  student_codes text,
  student_id uuid,
  has_pin boolean,
  last_seen timestamptz,
  sessions integer
)
language sql
security definer
set search_path to 'public'
as $$
  with kids as (
    select
      regexp_replace(
        coalesce(nullif(trim(st.guardian_phone), ''), nullif(trim(st.father_phone), ''), nullif(trim(st.mother_phone), '')),
        '\D', '', 'g') as phone,
      st.id,
      st.full_name,
      st.student_code,
      coalesce(nullif(trim(st.guardian_name), ''), nullif(trim(st.father_name), ''), 'ولي أمر') as guardian_name
    from students st
    where st.school_id = p_school_id
      and st.active
  )
  select
    k.phone,
    min(k.guardian_name) as guardian_name,
    string_agg(k.full_name, ' · ' order by k.full_name) as children,
    string_agg(k.student_code, ' · ' order by k.full_name) as student_codes,
    (array_agg(k.id order by k.full_name))[1] as student_id,
    exists (select 1 from guardian_phone_pins gp where gp.school_id = p_school_id and gp.phone = k.phone) as has_pin,
    (select max(gs.last_seen) from guardian_sessions gs join students st2 on st2.id = gs.student_id
      where st2.school_id = p_school_id
        and regexp_replace(
              coalesce(nullif(trim(st2.guardian_phone), ''), nullif(trim(st2.father_phone), ''), nullif(trim(st2.mother_phone), '')),
              '\D', '', 'g') = k.phone) as last_seen,
    (select count(*)::int from guardian_sessions gs join students st2 on st2.id = gs.student_id
      where st2.school_id = p_school_id
        and regexp_replace(
              coalesce(nullif(trim(st2.guardian_phone), ''), nullif(trim(st2.father_phone), ''), nullif(trim(st2.mother_phone), '')),
              '\D', '', 'g') = k.phone) as sessions
  from kids k
  where coalesce(k.phone, '') <> ''
    and can_finance(p_school_id)
  group by k.phone
  order by 2;
$$;
grant execute on function guardian_access_overview(uuid) to authenticated;
