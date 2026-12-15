-- The guardian's identity is the phone the school already has, not an email the
-- parent may not own. The address is synthetic and the parent types only a
-- password, so a code can never collide with, or take over, a staff account.
create or replace function public.accept_guardian_phone_invite(p_code text, p_password text, p_full_name text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_invite guardian_invites;
  v_phone text;
  v_email text;
  v_uid uuid;
  v_meta jsonb;
  v_student uuid;
begin
  select * into v_invite from guardian_invites where upper(trim(p_code)) = code limit 1;
  if v_invite.id is null then
    return jsonb_build_object('ok', false, 'message', 'الكود غلط. راجع الكود مع المدرسة.');
  end if;
  if v_invite.used_at is not null then
    return jsonb_build_object('ok', false, 'message', 'الكود ده اتستخدم قبل كده.');
  end if;
  if v_invite.expires_at < now() then
    return jsonb_build_object('ok', false, 'message', 'الكود انتهت صلاحيته. اطلب كود جديد من المدرسة.');
  end if;
  select id, regexp_replace(coalesce(guardian_phone, ''), '\D', '', 'g')
    into v_student, v_phone
    from students
   where id = v_invite.student_id and school_id = v_invite.school_id;
  if v_student is null then
    return jsonb_build_object('ok', false, 'message', 'الطالب ده مش موجود في المدرسة دلوقتي. اطلب كود جديد.');
  end if;
  if length(coalesce(v_phone, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'مفيش رقم ولي أمر سليم على الطالب ده. ضيفه من صفحة الطالب الأول.');
  end if;
  if length(coalesce(p_password, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'كلمة السر لازم ٨ حروف على الأقل.');
  end if;

  v_email := v_phone || '@guardians.vexlap.app';

  select id, coalesce(raw_user_meta_data, '{}'::jsonb) into v_uid, v_meta
    from auth.users where lower(email) = v_email limit 1;

  if v_uid is not null then
    -- never touch an existing password, and never adopt an account the invite did not create
    if coalesce(v_meta->>'guardian_phone', '') <> v_phone then
      return jsonb_build_object('ok', false, 'message', 'الرقم ده عليه حساب مش تابع لولي أمر. كلم المدرسة.');
    end if;
    return jsonb_build_object(
      'ok', false,
      'existing', true,
      'message', 'الرقم ده معمول بيه حساب قبل كده. سجّل دخول، والطالب هيتضاف لحسابك.'
    );
  end if;

  v_uid := gen_random_uuid();
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('guardian_phone', v_phone, 'full_name', coalesce(p_full_name, '')),
    '', '', '', ''
  );

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    v_uid::text, v_uid,
    jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );

  insert into profiles (id, full_name)
  values (v_uid, nullif(trim(coalesce(p_full_name, '')), ''))
  on conflict (id) do nothing;

  insert into guardian_links (school_id, profile_id, student_id, relation)
  values (v_invite.school_id, v_uid, v_student, 'guardian')
  on conflict (profile_id, student_id) do nothing;

  update guardian_invites set used_at = now(), used_by = v_uid where id = v_invite.id;

  return jsonb_build_object('ok', true, 'email', v_email, 'student_id', v_student);
end;
$function$;
grant execute on function accept_guardian_phone_invite(text, text, text) to anon, authenticated;
