-- Recovery is limited per account as well as per IP: a shared carrier NAT in Cairo
-- must not lock out strangers, and a rotating IP must not buy an attacker more tries.

create or replace function public.public_recover(p_email text, p_code text, p_new_password text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_uid uuid;
  v_hash text;
  v_new_code text;
  v_ip text;
  v_headers jsonb;
begin
  if length(coalesce(p_new_password, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'كلمة السر الجديدة لازم ٨ حروف على الأقل.');
  end if;

  begin
    v_headers := current_setting('request.headers', true)::jsonb;
  exception when others then
    v_headers := null;
  end;
  v_ip := split_part(coalesce(v_headers->>'x-forwarded-for', 'unknown'), ',', 1);

  -- backstop: one address cannot hammer the endpoint
  if signup_limit_hit('recover:' || v_ip, 20, interval '1 hour') then
    return jsonb_build_object('ok', false, 'message', 'حاولت كتير. جرّب تاني بعد ساعة.');
  end if;

  select u.id into v_uid from auth.users u where lower(u.email) = v_email limit 1;
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'الإيميل أو كود الاستعادة مش صح.');
  end if;

  -- the real limit: tries against one account, wherever they come from
  if signup_limit_hit('recover-account:' || v_uid::text, 5, interval '1 hour') then
    return jsonb_build_object('ok', false, 'message', 'حاولت كتير على الحساب ده. جرّب تاني بعد ساعة.');
  end if;

  select code_hash into v_hash from account_recovery_codes where user_id = v_uid;
  if v_hash is null or crypt(upper(trim(coalesce(p_code, ''))), v_hash) <> v_hash then
    return jsonb_build_object('ok', false, 'message', 'الإيميل أو كود الاستعادة مش صح.');
  end if;

  update auth.users
     set encrypted_password = crypt(p_new_password, gen_salt('bf')),
         updated_at = now()
   where id = v_uid;

  delete from auth.sessions where user_id = v_uid;

  v_new_code := make_recovery_code(v_uid);
  return jsonb_build_object('ok', true, 'recovery_code', v_new_code);
end;
$function$;

-- Does the signed-in account have a recovery code at all? Settings warns when it does not.
create or replace function public.has_recovery_code()
returns boolean
language sql
security definer
set search_path to 'public'
as $function$
  select exists (select 1 from account_recovery_codes where user_id = auth.uid());
$function$;

grant execute on function public.has_recovery_code() to authenticated;
