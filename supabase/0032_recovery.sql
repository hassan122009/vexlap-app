-- A way back in that does not depend on a mail sender.

create table if not exists account_recovery_codes (
  user_id uuid primary key,
  code_hash text not null,
  updated_at timestamptz not null default now()
);

alter table account_recovery_codes enable row level security;

create or replace function make_recovery_code(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
begin
  v_code := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 10));
  insert into account_recovery_codes (user_id, code_hash, updated_at)
  values (p_user_id, crypt(v_code, gen_salt('bf')), now())
  on conflict (user_id) do update set code_hash = excluded.code_hash, updated_at = now();
  return v_code;
end;
$$;

-- signup hands back a recovery code the owner keeps; it is the way back in without email
create or replace function public_signup(
  p_email text,
  p_password text,
  p_full_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_ip text;
  v_uid uuid;
  v_headers jsonb;
  v_code text;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'message', 'الإيميل مش شكله صح.');
  end if;
  if length(coalesce(p_password, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'كلمة السر لازم ٨ حروف على الأقل.');
  end if;

  begin
    v_headers := current_setting('request.headers', true)::jsonb;
  exception when others then
    v_headers := null;
  end;
  v_ip := split_part(coalesce(v_headers->>'x-forwarded-for', 'unknown'), ',', 1);

  if signup_limit_hit('email:' || v_email, 3, interval '1 hour') then
    return jsonb_build_object('ok', false, 'message', 'حاولت كتير على الإيميل ده. جرّب تاني بعد ساعة.');
  end if;
  if signup_limit_hit('ip:' || v_ip, 10, interval '1 hour') then
    return jsonb_build_object('ok', false, 'message', 'حاولت كتير من الشبكة دي. جرّب تاني بعد ساعة.');
  end if;

  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    return jsonb_build_object('ok', false, 'message', 'الإيميل ده مستخدم بالفعل. جرّب تدخل بيه أو استخدم إيميل تاني.');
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

  v_code := make_recovery_code(v_uid);

  return jsonb_build_object('ok', true, 'user_id', v_uid, 'recovery_code', v_code);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'message', 'الإيميل ده مستخدم بالفعل. جرّب تدخل بيه أو استخدم إيميل تاني.');
end;
$$;

-- forgot the password: email + recovery code + a new password, no mail sender involved
create or replace function public_recover(p_email text, p_code text, p_new_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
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

  if signup_limit_hit('recover:' || v_ip, 10, interval '1 hour') then
    return jsonb_build_object('ok', false, 'message', 'حاولت كتير. جرّب تاني بعد ساعة.');
  end if;

  select u.id into v_uid from auth.users u where lower(u.email) = v_email limit 1;
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'الإيميل أو كود الاستعادة مش صح.');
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
$$;

-- a school owner can reset a staff member's password
create or replace function set_member_password(p_school_id uuid, p_user_id uuid, p_new_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if my_role(p_school_id) not in ('owner','admin') then
    raise exception 'not allowed';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'كلمة سرك إنت بتتغير من كود الاستعادة، مش من هنا.';
  end if;
  if not exists (select 1 from memberships where school_id = p_school_id and user_id = p_user_id) then
    raise exception 'العضو ده مش في المؤسسة';
  end if;
  if length(coalesce(p_new_password, '')) < 8 then
    raise exception 'كلمة السر لازم ٨ حروف على الأقل.';
  end if;

  update auth.users
     set encrypted_password = crypt(p_new_password, gen_salt('bf')),
         updated_at = now()
   where id = p_user_id;

  delete from auth.sessions where user_id = p_user_id;
end;
$$;

revoke all on function public_recover(text, text, text) from public;
grant execute on function public_recover(text, text, text) to anon, authenticated;
grant execute on function set_member_password(uuid, uuid, text) to authenticated;
