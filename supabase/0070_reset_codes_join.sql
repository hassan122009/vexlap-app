-- A password reset hands over a one-time code, never a password. And a person who
-- wants into a school without an invitation asks, and the owner answers.

create table if not exists reset_codes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '3 days',
  used_at timestamptz
);
alter table reset_codes enable row level security;
drop policy if exists reset_codes_owner_read on reset_codes;
create policy reset_codes_owner_read on reset_codes for select
  using (school_id in (select my_school_ids()) and my_role(school_id) in ('owner', 'admin'));

-- the owner gets a code to hand over; the password never exists in the clear
create or replace function create_reset_code(p_school_id uuid, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
begin
  if my_role(p_school_id) not in ('owner', 'admin') then
    raise exception 'مش مسموح';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'كلمة سرك بتتغير من صفحة حسابك';
  end if;
  if not exists (select 1 from memberships where school_id = p_school_id and user_id = p_user_id) then
    raise exception 'الحساب ده مش في المؤسسة';
  end if;

  delete from reset_codes where user_id = p_user_id and used_at is null;

  v_code := upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 8));
  insert into reset_codes (school_id, user_id, code_hash, created_by)
  values (p_school_id, p_user_id, crypt(v_code, gen_salt('bf')), auth.uid());
  return v_code;
end;
$$;
grant execute on function create_reset_code(uuid, uuid) to authenticated;

-- the person types the code and their own new password
create or replace function redeem_reset_code(p_code text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row reset_codes;
  v_email text;
begin
  if length(coalesce(p_password, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'كلمة السر لازم ٨ حروف على الأقل');
  end if;

  select * into v_row from reset_codes
  where used_at is null and expires_at > now() and crypt(upper(trim(coalesce(p_code, ''))), code_hash) = code_hash
  limit 1;

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'message', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد من المؤسسة.');
  end if;

  update auth.users
     set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = v_row.user_id
   returning email into v_email;

  update reset_codes set used_at = now() where id = v_row.id;
  return jsonb_build_object('ok', true, 'email', v_email);
end;
$$;
grant execute on function redeem_reset_code(text, text) to anon, authenticated;

-- asking to join: a signed-in person with no membership asks, and waits
create or replace function request_join(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school schools;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'message', 'سجّل دخول الأول.');
  end if;

  select * into v_school from schools
  where lower(trim(slug)) = lower(trim(coalesce(p_slug, '')))
  limit 1;

  if v_school.id is null then
    return jsonb_build_object('ok', false, 'message', 'مفيش مؤسسة بالكود ده.');
  end if;
  if v_school.suspended_at is not null then
    return jsonb_build_object('ok', false, 'message', 'المؤسسة دي موقوفة دلوقتي.');
  end if;

  if exists (select 1 from memberships where school_id = v_school.id and user_id = auth.uid()) then
    return jsonb_build_object('ok', false, 'message', 'انت بالفعل في المؤسسة دي أو طلبك مستني.');
  end if;

  insert into memberships (school_id, user_id, role, status, permissions)
  values (v_school.id, auth.uid(), 'teacher', 'pending', '{"attendance": false, "students": false, "finance": false}'::jsonb);

  return jsonb_build_object('ok', true, 'school', v_school.name);
end;
$$;
grant execute on function request_join(text) to authenticated;

-- what the signed-in role may do here, for menus and screens
create or replace function my_grants(p_school_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'classes_read', granted(p_school_id, 'classes_read'),
    'students_read', granted(p_school_id, 'students_read'),
    'students_write', granted(p_school_id, 'students_write'),
    'attendance', granted(p_school_id, 'attendance'),
    'marks_write', granted(p_school_id, 'marks_write'),
    'finance', granted(p_school_id, 'finance'),
    'guardians_read', granted(p_school_id, 'guardians_read'),
    'staff_manage', granted(p_school_id, 'staff_manage'),
    'data_scope_school', granted(p_school_id, 'data_scope_school')
  );
$$;
grant execute on function my_grants(uuid) to authenticated;
