-- A guardian who forgets the password has no email to reset through. The school
-- issues a one-time recovery code and sends it on WhatsApp, the same way the
-- invite code travels. An owner may only issue one for a guardian whose account
-- touches their own school alone.
create table if not exists public.guardian_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  profile_id uuid not null,
  code text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.guardian_recovery_codes enable row level security;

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
  if length(coalesce(v_phone, '')) < 8 then
    raise exception 'مفيش رقم ولي أمر على الطالب ده.';
  end if;
  select id into v_uid from auth.users where lower(email) = v_phone || '@guardians.vexlap.app' limit 1;
  if v_uid is null then
    raise exception 'الطالب ده لسه معملش حساب. اعمله كود دعوة الأول.';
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
grant execute on function create_guardian_recovery_code(uuid) to authenticated;

create or replace function public.redeem_guardian_recovery_code(p_code text, p_new_password text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_row guardian_recovery_codes;
  v_email text;
begin
  select * into v_row from guardian_recovery_codes where upper(trim(p_code)) = code limit 1;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'message', 'الكود غلط. راجع الكود مع المدرسة.');
  end if;
  if v_row.used_at is not null then
    return jsonb_build_object('ok', false, 'message', 'الكود ده اتستخدم قبل كده. اطلب كود جديد.');
  end if;
  if v_row.expires_at < now() then
    return jsonb_build_object('ok', false, 'message', 'الكود انتهت صلاحيته. اطلب كود جديد من المدرسة.');
  end if;
  if length(coalesce(p_new_password, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'كلمة السر لازم ٨ حروف على الأقل.');
  end if;

  update auth.users set encrypted_password = crypt(p_new_password, gen_salt('bf')), updated_at = now()
   where id = v_row.profile_id;
  delete from auth.sessions where user_id = v_row.profile_id;
  update guardian_recovery_codes set used_at = now() where id = v_row.id;

  select email into v_email from auth.users where id = v_row.profile_id;
  return jsonb_build_object('ok', true, 'email', v_email);
end;
$function$;
grant execute on function redeem_guardian_recovery_code(text, text) to anon, authenticated;
