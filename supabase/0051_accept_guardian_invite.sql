-- A parent should be able to open the link the school sent, set a password and
-- see the child, with no email in the loop. Client signUp cannot do that here
-- (accounts come out unconfirmed), so the invite is accepted on the server the
-- same way the staff invite is. The code is the credential: single use, and the
-- owner can kill an unused one.
create or replace function public.accept_guardian_invite(p_code text, p_full_name text, p_email text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_invite guardian_invites;
  v_uid uuid;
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
  select id into v_student from students where id = v_invite.student_id and school_id = v_invite.school_id;
  if v_student is null then
    return jsonb_build_object('ok', false, 'message', 'الطالب ده مش موجود في المدرسة دلوقتي. اطلب كود جديد.');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'message', 'الإيميل مش شكله صح.');
  end if;
  if length(coalesce(p_password, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'كلمة السر لازم ٨ حروف على الأقل.');
  end if;

  select id into v_uid from auth.users where lower(email) = v_email limit 1;

  if v_uid is null then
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
      jsonb_build_object('full_name', coalesce(p_full_name, '')),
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
    on conflict (id) do update set full_name = coalesce(excluded.full_name, profiles.full_name);
  else
    update auth.users
       set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
     where id = v_uid;
  end if;

  insert into guardian_links (school_id, profile_id, student_id, relation)
  values (v_invite.school_id, v_uid, v_student, 'guardian')
  on conflict (profile_id, student_id) do nothing;

  update guardian_invites set used_at = now(), used_by = v_uid where id = v_invite.id;

  return jsonb_build_object('ok', true, 'email', v_email, 'student_id', v_student);
end;
$function$;
grant execute on function accept_guardian_invite(text, text, text, text) to anon, authenticated;

create or replace function public.revoke_guardian_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_school uuid;
begin
  select school_id into v_school from guardian_invites where id = p_invite_id;
  if v_school is null then
    raise exception 'الدعوة مش موجودة.';
  end if;
  if not can_finance(v_school) then
    raise exception 'مش مسموح.';
  end if;
  delete from guardian_invites where id = p_invite_id and used_at is null;
end;
$function$;
grant execute on function revoke_guardian_invite(uuid) to authenticated;
