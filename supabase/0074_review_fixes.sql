-- Fixes from the independent review of 0065-0072. Each one closes a hole that was
-- executed against the live API.

-- 1 + 2. Students: the class being written is what decides scope, not the old row.
drop policy if exists students_insert on students;
create policy students_insert on students for insert
  with check (
    can_manage_students(school_id)
    and (my_role(school_id) <> 'teacher' or class_id is not null)
    and can_see_class(class_id)
  );

drop policy if exists students_update on students;
create policy students_update on students for update
  using (can_manage_students(school_id) and can_see_student(id))
  with check (
    can_manage_students(school_id)
    and (my_role(school_id) <> 'teacher' or class_id is not null)
    and can_see_class(class_id)
  );

-- 3. A reset code only exists for someone who is actually active staff here.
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
  if not exists (
    select 1 from memberships
     where school_id = p_school_id and user_id = p_user_id
       and status = 'active'
       and role in ('owner', 'admin', 'teacher', 'assistant', 'supervisor')
  ) then
    raise exception 'الحساب ده مش في المؤسسة';
  end if;

  delete from reset_codes where user_id = p_user_id and used_at is null;

  v_code := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 12));
  insert into reset_codes (school_id, user_id, code_hash, created_by)
  values (p_school_id, p_user_id, crypt(v_code, gen_salt('bf')), auth.uid());
  return v_code;
end;
$$;

-- 7. Redeeming needs the account, is capped per account, and the code is longer.
alter table reset_codes add column if not exists attempts integer not null default 0;

drop function if exists redeem_reset_code(text, text);

create or replace function redeem_reset_code(p_email text, p_code text, p_password text)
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

  select rc.* into v_row
    from reset_codes rc
    join auth.users u on u.id = rc.user_id
   where lower(u.email) = lower(trim(coalesce(p_email, '')))
     and rc.used_at is null and rc.expires_at > now()
   order by rc.created_at desc
   limit 1;

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'message', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد من المؤسسة.');
  end if;
  if v_row.attempts >= 5 then
    return jsonb_build_object('ok', false, 'message', 'الكود اتقفل بعد محاولات غلط كتير. اطلب كود جديد من المؤسسة.');
  end if;

  if crypt(upper(trim(coalesce(p_code, ''))), v_row.code_hash) <> v_row.code_hash then
    update reset_codes
       set attempts = attempts + 1,
           used_at = case when attempts + 1 >= 5 then now() else used_at end
     where id = v_row.id;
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

revoke all on function redeem_reset_code(text, text, text) from public;
grant execute on function redeem_reset_code(text, text, text) to anon, authenticated;

-- 4. Impersonation: every branch proves the row belongs to the session's school.
create or replace function impersonation_write(p_token text, p_kind text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row impersonation_sessions;
  v_ok boolean := false;
  v_row_id text;
  v_student uuid;
  v_school uuid;
begin
  select * into v_row from impersonation_sessions
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and ended_at is null and expires_at > now();

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'message', 'الجلسة انتهت أو اتقفلت');
  end if;
  if v_row.scope = 'read' then
    insert into impersonation_actions (session_id, actor_id, school_id, target_user_id, kind, ok, note)
    values (v_row.id, v_row.actor_id, v_row.school_id, v_row.target_user_id, p_kind, false, 'read-only session');
    return jsonb_build_object('ok', false, 'message', 'الجلسة دي للقراءة بس');
  end if;
  if p_kind not in ('attendance_mark', 'exam_mark', 'student_contact', 'payment_record') then
    insert into impersonation_actions (session_id, actor_id, school_id, target_user_id, kind, ok, note)
    values (v_row.id, v_row.actor_id, v_row.school_id, v_row.target_user_id, p_kind, false, 'not allowed');
    return jsonb_build_object('ok', false, 'message', 'النوع ده مش مسموح في جلسة متابعة');
  end if;

  v_student := nullif(p_payload ->> 'student_id', '')::uuid;

  if p_kind = 'student_contact' then
    update students
       set guardian_phone = coalesce(p_payload->>'guardian_phone', guardian_phone),
           guardian_name = coalesce(p_payload->>'guardian_name', guardian_name)
     where id = v_student and school_id = v_row.school_id
     returning id::text into v_row_id;
    v_ok := v_row_id is not null;

  elsif p_kind = 'exam_mark' then
    -- the exam and the student must both be this school's rows
    if v_student is not null and exists (
      select 1 from exams e join students st on st.id = v_student
       where e.id = nullif(p_payload->>'exam_id', '')::uuid
         and e.school_id = v_row.school_id and st.school_id = v_row.school_id
    ) then
      insert into exam_marks (exam_id, student_id, score)
      values ((p_payload->>'exam_id')::uuid, v_student, (p_payload->>'score')::numeric)
      on conflict (exam_id, student_id) do update set score = excluded.score
      returning student_id::text into v_row_id;
      v_ok := v_row_id is not null;
    end if;

  elsif p_kind = 'attendance_mark' then
    if v_student is not null and exists (
      select 1 from sessions s join students st on st.id = v_student
       where s.id = nullif(p_payload->>'session_id', '')::uuid
         and s.school_id = v_row.school_id and st.school_id = v_row.school_id
    ) then
      insert into attendance_records (session_id, student_id, status, method)
      values ((p_payload->>'session_id')::uuid, v_student,
              coalesce(p_payload->>'status', 'present'), 'manual')
      on conflict (session_id, student_id) do update set status = excluded.status
      returning student_id::text into v_row_id;
      v_ok := v_row_id is not null;
    end if;

  elsif p_kind = 'payment_record' then
    -- the enrolment is what decides whose books the money lands on
    if exists (
      select 1 from enrolments en
       where en.id = nullif(p_payload->>'enrolment_id', '')::uuid
         and en.school_id = v_row.school_id
    ) then
      insert into payments (school_id, enrolment_id, amount, method, note)
      values (v_row.school_id, (p_payload->>'enrolment_id')::uuid, (p_payload->>'amount')::numeric,
              coalesce(p_payload->>'method', 'cash'), coalesce(p_payload->>'note', 'دفعة من متابعة'))
      returning id::text into v_row_id;
      v_ok := v_row_id is not null;
    end if;
  end if;

  insert into impersonation_actions (session_id, actor_id, school_id, target_user_id, kind, row_id, ok, note)
  values (v_row.id, v_row.actor_id, v_row.school_id, v_row.target_user_id, p_kind, v_row_id, v_ok,
          case when v_ok then null else 'row outside this school' end);

  return jsonb_build_object('ok', v_ok, 'row', v_row_id);
end;
$$;
grant execute on function impersonation_write(text, text, jsonb) to authenticated;

-- 5. The supervisor role is real everywhere a role is chosen.
create or replace function invite_staff(p_school_id uuid, p_email text, p_role text, p_permissions jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_role text := coalesce(nullif(trim(p_role), ''), 'teacher');
begin
  if not (my_role(p_school_id) in ('owner','admin')) then
    raise exception 'not allowed';
  end if;
  if v_role not in ('admin','teacher','assistant','supervisor') then
    raise exception 'bad role';
  end if;

  select id into v_uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_uid is null then
    raise exception 'no account with that email: ask them to sign up first';
  end if;
  if exists (select 1 from memberships where school_id = p_school_id and user_id = v_uid) then
    raise exception 'already a member of this org';
  end if;

  insert into memberships (school_id, user_id, role, permissions)
  values (p_school_id, v_uid, v_role,
          coalesce(p_permissions, '{"attendance": true, "students": true, "finance": false}'::jsonb));

  return v_uid;
end;
$$;

create or replace function set_staff_permissions(p_school_id uuid, p_user_id uuid, p_role text, p_permissions jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (my_role(p_school_id) in ('owner','admin')) then
    raise exception 'not allowed';
  end if;
  if p_role not in ('admin','teacher','assistant','supervisor') then
    raise exception 'bad role';
  end if;
  if (select role from memberships where school_id = p_school_id and user_id = p_user_id) = 'owner' then
    raise exception 'the owner cannot be changed';
  end if;

  update memberships
     set role = p_role, permissions = coalesce(p_permissions, permissions)
   where school_id = p_school_id and user_id = p_user_id;
end;
$$;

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
  if p_role not in ('admin','teacher','assistant','supervisor') then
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

create or replace function staff_list(p_school_id uuid)
returns table (user_id uuid, full_name text, email text, role text, permissions jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id, coalesce(p.full_name, 'بدون اسم'), u.email::text, m.role, m.permissions
  from memberships m
  join auth.users u on u.id = m.user_id
  left join profiles p on p.id = m.user_id
  where m.school_id = p_school_id
    and m.role in ('owner','admin','teacher','assistant','supervisor')
    and m.status = 'active'
    and can_attend(p_school_id)
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'teacher' then 2 when 'supervisor' then 3 else 4 end,
           p.full_name;
$$;

-- 6. A new org starts with the same grants every other org has.
create or replace function seed_role_grants(p_school uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into role_grants (school_id, role, grants)
  select p_school, r.role,
         case when r.role = 'teacher'
              then '{"attendance": true, "students_read": true, "students_write": true, "data_scope_school": false}'::jsonb
              else '{"attendance": true, "students_read": true, "data_scope_school": false}'::jsonb
         end
  from (values ('teacher'), ('assistant'), ('supervisor')) as r(role)
  on conflict (school_id, role) do nothing;
$$;

create or replace function create_school_with_owner(
  p_name text, p_slug text, p_phone text default null,
  p_address text default null, p_full_name text default null, p_org_type text default 'school')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_school uuid;
  v_type text := coalesce(p_org_type, 'school');
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'school name is required';
  end if;
  if v_type not in ('school','centre','private') then
    v_type := 'school';
  end if;

  insert into profiles (id, full_name)
  values (v_uid, p_full_name)
  on conflict (id) do update
    set full_name = coalesce(excluded.full_name, profiles.full_name);

  insert into schools (name, slug, phone, address, org_type)
  values (trim(p_name), p_slug, p_phone, p_address, v_type)
  returning id into v_school;

  insert into memberships (school_id, user_id, role)
  values (v_school, v_uid, 'owner');

  perform seed_role_grants(v_school);

  return v_school;
end;
$$;

-- 8. The grant map is the owner's business, not every teacher's.
drop policy if exists role_grants_read on role_grants;
create policy role_grants_read on role_grants for select
  using (school_id in (select my_school_ids()) and my_role(school_id) in ('owner', 'admin'));

-- 9. Asking to join answers the same whether or not the slug exists.
create or replace function request_join(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school schools;
  v_same jsonb := jsonb_build_object('ok', true, 'message', 'طلبك اتبعت. استنى موافقة المؤسسة.');
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'message', 'سجّل دخول الأول.');
  end if;

  select * into v_school from schools
   where lower(trim(slug)) = lower(trim(coalesce(p_slug, '')))
   limit 1;

  if v_school.id is null or v_school.suspended_at is not null then
    return v_same;
  end if;
  if exists (select 1 from memberships where school_id = v_school.id and user_id = auth.uid()) then
    return v_same;
  end if;

  insert into memberships (school_id, user_id, role, status, permissions)
  values (v_school.id, auth.uid(), 'teacher', 'pending',
          '{"attendance": false, "students": false, "finance": false}'::jsonb);

  return v_same;
end;
$$;
