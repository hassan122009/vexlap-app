-- A school invites a teacher with a link. The teacher opens it, sets a password,
-- and joins with the permissions the school picked. No confirmation email.

create table if not exists staff_invites (
  token text primary key,
  school_id uuid not null references schools(id) on delete cascade,
  role text not null,
  permissions jsonb not null default '{"attendance": true, "students": true, "finance": false}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_user uuid
);

alter table staff_invites enable row level security;

drop policy if exists staff_invites_staff on staff_invites;
create policy staff_invites_staff on staff_invites for all
  using (my_role(school_id) in ('owner','admin'))
  with check (my_role(school_id) in ('owner','admin'));

create or replace function create_staff_invite(p_school_id uuid, p_role text, p_permissions jsonb default null)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text;
begin
  if my_role(p_school_id) not in ('owner','admin') then
    raise exception 'not allowed';
  end if;
  if p_role not in ('admin','teacher','assistant') then
    raise exception 'الدور مش صح';
  end if;

  v_token := encode(gen_random_bytes(18), 'hex');
  insert into staff_invites (token, school_id, role, permissions, created_by)
  values (v_token, p_school_id, p_role,
          coalesce(p_permissions, '{"attendance": true, "students": true, "finance": false}'::jsonb),
          auth.uid());
  return v_token;
end;
$$;

create or replace function staff_invite_info(p_token text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ok', true,
    'school', s.name,
    'role', i.role,
    'used', i.accepted_at is not null,
    'expired', i.expires_at < now()
  )
  from staff_invites i join schools s on s.id = i.school_id
  where i.token = p_token;
$$;

create or replace function public_accept_staff_invite(
  p_token text,
  p_full_name text,
  p_email text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_invite staff_invites;
  v_uid uuid;
  v_ip text;
  v_headers jsonb;
begin
  select * into v_invite from staff_invites where token = p_token;
  if v_invite.token is null then
    return jsonb_build_object('ok', false, 'message', 'الدعوة مش موجودة.');
  end if;
  if v_invite.accepted_at is not null then
    return jsonb_build_object('ok', false, 'message', 'الدعوة دي اتستخدمت قبل كده.');
  end if;
  if v_invite.expires_at < now() then
    return jsonb_build_object('ok', false, 'message', 'الدعوة انتهت. اطلب من المدرسة دعوة جديدة.');
  end if;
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
  if signup_limit_hit('ip:' || v_ip, 10, interval '1 hour') then
    return jsonb_build_object('ok', false, 'message', 'حاولت كتير من الشبكة دي. جرّب تاني بعد ساعة.');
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
  end if;

  if exists (select 1 from memberships where school_id = v_invite.school_id and user_id = v_uid) then
    return jsonb_build_object('ok', false, 'message', 'الحساب ده عضو في المؤسسة بالفعل.');
  end if;

  insert into memberships (school_id, user_id, role, permissions)
  values (v_invite.school_id, v_uid, v_invite.role, v_invite.permissions);

  update staff_invites set accepted_at = now(), accepted_user = v_uid where token = p_token;

  return jsonb_build_object('ok', true, 'email', v_email);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'message', 'حصلت مشكلة في الحساب. جرّب تاني.');
end;
$$;

revoke all on function public_accept_staff_invite(text, text, text, text) from public;
grant execute on function create_staff_invite(uuid, text, jsonb) to authenticated;
grant execute on function staff_invite_info(text) to anon, authenticated;
grant execute on function public_accept_staff_invite(text, text, text, text) to anon, authenticated;
