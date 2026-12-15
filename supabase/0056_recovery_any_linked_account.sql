-- The recovery code looked only for the phone-identity address, so a guardian who
-- signed up with an email was "linked" on the row but had no recoverable account.
-- Fall back to the account already linked to the student.
create or replace function public.create_guardian_recovery_code(p_student_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_school uuid;
  v_phone text;
  v_uid uuid;
  v_schools int;
  v_code text;
begin
  select school_id, regexp_replace(coalesce(guardian_phone, ''), '\D', '', 'g')
    into v_school, v_phone
    from students where id = p_student_id;
  if v_school is null then
    raise exception 'الطالب مش موجود.';
  end if;
  if not can_finance(v_school) then
    raise exception 'مش مسموح.';
  end if;

  if length(coalesce(v_phone, '')) >= 8 then
    select id into v_uid from auth.users where lower(email) = v_phone || '@guardians.vexlap.app' limit 1;
  end if;
  if v_uid is null then
    select profile_id into v_uid from guardian_links where student_id = p_student_id limit 1;
  end if;
  if v_uid is null then
    raise exception 'الطالب ده لسه من غير حساب. اعمله كود دعوة الأول.';
  end if;

  select count(distinct school_id) into v_schools from guardian_links where profile_id = v_uid;
  if v_schools > 1 then
    raise exception 'الحساب ده ولي أمر في أكتر من مؤسسة، فمينفعش مؤسسة تعمل كود يفتح حساب مش بتاعها.';
  end if;

  delete from guardian_recovery_codes where profile_id = v_uid and used_at is null;
  v_code := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8));
  insert into guardian_recovery_codes (school_id, profile_id, code, expires_at, created_by)
  values (v_school, v_uid, v_code, now() + interval '7 days', auth.uid());
  return v_code;
end;
$function$;
