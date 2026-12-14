-- pgcrypto lives in the extensions schema; these two functions need it on the path.

create or replace function set_guardian_pin(p_student_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid;
  v_pin text;
begin
  select school_id into v_school from students where id = p_student_id;
  if v_school is null then
    raise exception 'الطالب مش موجود';
  end if;
  if not can_manage_students(v_school) then
    raise exception 'not allowed';
  end if;

  v_pin := lpad((floor(random() * 1000000))::int::text, 6, '0');

  insert into guardian_pins (student_id, school_id, pin_hash, failed_attempts, locked_until, updated_at)
  values (p_student_id, v_school, crypt(v_pin, gen_salt('bf')), 0, null, now())
  on conflict (student_id) do update
    set pin_hash = excluded.pin_hash,
        failed_attempts = 0,
        locked_until = null,
        updated_at = now();

  delete from guardian_sessions where student_id = p_student_id;
  return v_pin;
end;
$$;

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
  v_hash text;
  v_locked timestamptz;
  v_failed integer;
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

  select pin_hash, locked_until, failed_attempts into v_hash, v_locked, v_failed
  from guardian_pins where student_id = v_student;

  if v_hash is null then
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  if v_locked is not null and v_locked > now() then
    raise exception 'محاولات كتير غلط. جرّب تاني بعد شوية.';
  end if;

  if crypt(v_pin, v_hash) <> v_hash then
    update guardian_pins
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
     where student_id = v_student;
    raise exception 'الكود أو الرقم السري مش صح';
  end if;

  update guardian_pins set failed_attempts = 0, locked_until = null where student_id = v_student;

  v_token := encode(gen_random_bytes(24), 'hex');
  insert into guardian_sessions (token, student_id, school_id) values (v_token, v_student, v_school);

  return query
    select v_token, s.full_name, sc.name
    from students s join schools sc on sc.id = s.school_id
    where s.id = v_student;
end;
$$;
