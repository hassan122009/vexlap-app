-- Signup that does not depend on email confirmation or a mail sender.
-- The account is created here, already confirmed, and the caller signs in normally.
-- No service key exists anywhere in the browser: this runs as the function owner.

create table if not exists signup_limits (
  bucket text primary key,
  count integer not null default 0,
  window_start timestamptz not null default now()
);

alter table signup_limits enable row level security;

create or replace function signup_limit_hit(p_bucket text, p_max integer, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_start timestamptz;
begin
  select count, window_start into v_count, v_start from signup_limits where bucket = p_bucket;

  if v_count is null or v_start is null or v_start < now() - p_window then
    insert into signup_limits (bucket, count, window_start)
    values (p_bucket, 1, now())
    on conflict (bucket) do update set count = 1, window_start = now();
    return false;
  end if;

  if v_count >= p_max then
    return true;
  end if;

  update signup_limits set count = count + 1 where bucket = p_bucket;
  return false;
end;
$$;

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

  return jsonb_build_object('ok', true, 'user_id', v_uid);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'message', 'الإيميل ده مستخدم بالفعل. جرّب تدخل بيه أو استخدم إيميل تاني.');
end;
$$;

revoke all on function public_signup(text, text, text) from public;
grant execute on function public_signup(text, text, text) to anon, authenticated;
