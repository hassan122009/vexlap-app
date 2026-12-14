-- Invite an existing account into the org as staff, and manage what they may do.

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
  if v_role not in ('admin','teacher','assistant') then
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
  values (
    p_school_id,
    v_uid,
    v_role,
    coalesce(p_permissions, case when v_role = 'assistant'
      then '{"attendance": true, "students": true, "finance": false}'::jsonb
      else '{"attendance": true, "students": true, "finance": false}'::jsonb end)
  );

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
  if p_role not in ('admin','teacher','assistant') then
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

create or replace function remove_staff(p_school_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (my_role(p_school_id) in ('owner','admin')) then
    raise exception 'not allowed';
  end if;
  if (select role from memberships where school_id = p_school_id and user_id = p_user_id) = 'owner' then
    raise exception 'the owner cannot be removed';
  end if;
  delete from memberships where school_id = p_school_id and user_id = p_user_id;
end;
$$;

-- staff list with names, readable by anyone who can see the org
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
    and m.role in ('owner','admin','teacher','assistant')
    and can_attend(p_school_id)
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'teacher' then 2 else 3 end, p.full_name;
$$;

grant execute on function invite_staff(uuid, text, text, jsonb) to authenticated;
grant execute on function set_staff_permissions(uuid, uuid, text, jsonb) to authenticated;
grant execute on function remove_staff(uuid, uuid) to authenticated;
grant execute on function staff_list(uuid) to authenticated;

-- kill a student's share link
create or replace function revoke_report_link(p_student_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_count integer;
begin
  select school_id into v_school from students where id = p_student_id;
  if v_school is null or not can_manage_students(v_school) then
    raise exception 'not allowed';
  end if;
  delete from report_links where student_id = p_student_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
grant execute on function revoke_report_link(uuid) to authenticated;
