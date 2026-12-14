-- A wrong PIN must count, so the failure cannot raise: an exception rolls the counter back with it.
-- guardian_login now returns a message column instead of raising on a bad PIN.

drop function if exists guardian_login(text, text);
create or replace function guardian_login(p_student_code text, p_pin text)
returns table (token text, student_name text, school_name text, message text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := trim(coalesce(p_student_code, ''));
  v_pin text := trim(coalesce(p_pin, ''));
  v_student uuid;
  v_school uuid;
  v_hash text;
  v_locked timestamptz;
  v_token text;
begin
  if v_code = '' or v_pin !~ '^[0-9]{6}$' then
    return query select null::text, null::text, null::text, 'الكود أو الرقم السري مش صح'::text;
    return;
  end if;

  select s.id, s.school_id into v_student, v_school
  from students s
  where upper(s.student_code) = upper(v_code) and s.active
  limit 1;

  if v_student is null then
    return query select null::text, null::text, null::text, 'الكود أو الرقم السري مش صح'::text;
    return;
  end if;

  select pin_hash, locked_until into v_hash, v_locked
  from guardian_pins where student_id = v_student;

  if v_hash is null then
    return query select null::text, null::text, null::text, 'الكود أو الرقم السري مش صح'::text;
    return;
  end if;

  if v_locked is not null and v_locked > now() then
    return query select null::text, null::text, null::text, 'محاولات كتير غلط. جرّب تاني بعد ربع ساعة.'::text;
    return;
  end if;

  if crypt(v_pin, v_hash) <> v_hash then
    update guardian_pins
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
     where student_id = v_student;
    return query select null::text, null::text, null::text,
      case when (select failed_attempts from guardian_pins where student_id = v_student) >= 5
           then 'محاولات كتير غلط. الحساب مقفول ربع ساعة.'::text
           else 'الكود أو الرقم السري مش صح'::text end;
    return;
  end if;

  update guardian_pins set failed_attempts = 0, locked_until = null where student_id = v_student;

  v_token := encode(gen_random_bytes(24), 'hex');
  insert into guardian_sessions (token, student_id, school_id) values (v_token, v_student, v_school);

  return query
    select v_token, s.full_name, sc.name, null::text
    from students s join schools sc on sc.id = s.school_id
    where s.id = v_student;
end;
$$;

grant execute on function guardian_login(text, text) to anon, authenticated;
