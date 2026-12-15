-- Two faults in the first version: gen_salt lives in extensions and the function
-- only had public on its search_path, and the delete read a column named like an
-- OUT parameter. Both fixed here.
create or replace function public.issue_guardian_pins_bulk(p_school_id uuid, p_only_missing boolean default true)
returns table (student_id uuid, full_name text, student_code text, pin text)
language plpgsql
security definer
set search_path to 'public', 'extensions'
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
    delete from guardian_sessions gs where gs.student_id = v_row.id;
    student_id := v_row.id;
    full_name := v_row.full_name;
    student_code := v_row.student_code;
    pin := v_pin;
    return next;
  end loop;
end;
$$;
