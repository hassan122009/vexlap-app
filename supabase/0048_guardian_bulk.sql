-- A school with 300 imported students cannot issue guardian codes one row at a
-- time. This gives the office one list: who has a code, who has ever signed in,
-- and one call that issues codes for everyone still missing one.
create or replace function public.guardian_access_overview(p_school_id uuid)
returns table (
  student_id uuid,
  full_name text,
  student_code text,
  class_name text,
  guardian_phone text,
  has_pin boolean,
  last_seen timestamptz,
  sessions integer,
  invite_used boolean
)
language sql
security definer
set search_path to 'public'
as $$
  select st.id,
         st.full_name,
         st.student_code,
         c.name,
         st.guardian_phone,
         exists (select 1 from guardian_pins gp where gp.student_id = st.id) as has_pin,
         (select max(gs.last_seen) from guardian_sessions gs where gs.student_id = st.id) as last_seen,
         (select count(*)::int from guardian_sessions gs where gs.student_id = st.id) as sessions,
         exists (select 1 from guardian_invites gi where gi.student_id = st.id and gi.used_at is not null) as invite_used
  from students st
  left join classes c on c.id = st.class_id
  where st.school_id = p_school_id
    and can_finance(p_school_id)
  order by st.full_name;
$$;
grant execute on function guardian_access_overview(uuid) to authenticated;

create or replace function public.issue_guardian_pins_bulk(p_school_id uuid, p_only_missing boolean default true)
returns table (student_id uuid, full_name text, student_code text, pin text)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_row record;
  v_pin text;
begin
  if not can_finance(p_school_id) then
    raise exception 'مش مسموح: المالية بتاعت المالك والأدمن بس.';
  end if;
  for v_row in
    select st.id, st.full_name, st.student_code
    from students st
    where st.school_id = p_school_id
      and st.guardian_phone is not null
      and (not p_only_missing or not exists (select 1 from guardian_pins gp where gp.student_id = st.id))
    order by st.full_name
  loop
    v_pin := lpad((floor(random() * 1000000))::int::text, 6, '0');
    insert into guardian_pins (student_id, school_id, pin_hash, failed_attempts, updated_at)
    values (v_row.id, p_school_id, crypt(v_pin, gen_salt('bf')), 0, now())
    on conflict (student_id) do update
      set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
    delete from guardian_sessions where student_id = v_row.id;
    student_id := v_row.id;
    full_name := v_row.full_name;
    student_code := v_row.student_code;
    pin := v_pin;
    return next;
  end loop;
end;
$$;
grant execute on function issue_guardian_pins_bulk(uuid, boolean) to authenticated;
