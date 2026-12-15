-- One definition of "this student's guardian has an account", so the row label,
-- the recovery path and anything added later cannot disagree.
create or replace function public.student_guardian_account(p_student_id uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (select u.id
       from students s
       join auth.users u on lower(u.email) = regexp_replace(coalesce(s.guardian_phone, ''), '\D', '', 'g') || '@guardians.vexlap.app'
      where s.id = p_student_id
      limit 1),
    (select gl.profile_id from guardian_links gl where gl.student_id = p_student_id limit 1)
  );
$$;
grant execute on function student_guardian_account(uuid) to authenticated;

create or replace function public.guardian_accounts_overview(p_school_id uuid)
returns table (student_id uuid, account_id uuid)
language sql
stable
security definer
set search_path to 'public'
as $$
  select st.id, student_guardian_account(st.id)
  from students st
  where st.school_id = p_school_id
    and can_finance(p_school_id);
$$;
grant execute on function guardian_accounts_overview(uuid) to authenticated;

create or replace function public.create_guardian_recovery_code(p_student_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_school uuid;
  v_uid uuid;
  v_schools int;
  v_code text;
begin
  select school_id into v_school from students where id = p_student_id;
  if v_school is null then
    raise exception 'الطالب مش موجود.';
  end if;
  if not can_finance(v_school) then
    raise exception 'مش مسموح.';
  end if;
  v_uid := student_guardian_account(p_student_id);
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
