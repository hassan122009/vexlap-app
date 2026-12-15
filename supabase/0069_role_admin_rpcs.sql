-- The owner edits grants; staff joins wait for approval.

create or replace function role_grants_list(p_school_id uuid)
returns table (role text, grants jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select r.role, coalesce(g.grants, '{}'::jsonb)
  from (values ('supervisor'), ('teacher'), ('assistant')) as r(role)
  left join role_grants g on g.school_id = p_school_id and g.role = r.role
  where my_role(p_school_id) in ('owner', 'admin');
$$;
grant execute on function role_grants_list(uuid) to authenticated;

create or replace function role_grants_set(p_school_id uuid, p_role text, p_grants jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if my_role(p_school_id) not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'message', 'مش مسموح');
  end if;
  if p_role not in ('supervisor', 'teacher', 'assistant') then
    return jsonb_build_object('ok', false, 'message', 'الدور ده مش موجود');
  end if;

  insert into role_grants (school_id, role, grants, updated_at)
  values (p_school_id, p_role, coalesce(p_grants, '{}'::jsonb), now())
  on conflict (school_id, role) do update
    set grants = excluded.grants, updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function role_grants_set(uuid, text, jsonb) to authenticated;

create or replace function staff_pending(p_school_id uuid)
returns table (user_id uuid, full_name text, email text, role text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id,
         coalesce(nullif(trim(p.full_name), ''), split_part(u.email, '@', 1)),
         u.email,
         m.role,
         m.created_at
  from memberships m
  join auth.users u on u.id = m.user_id
  left join profiles p on p.id = m.user_id
  where m.school_id = p_school_id
    and m.status = 'pending'
    and my_role(p_school_id) in ('owner', 'admin')
  order by m.created_at;
$$;
grant execute on function staff_pending(uuid) to authenticated;

create or replace function staff_decide(p_school_id uuid, p_user_id uuid, p_approve boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if my_role(p_school_id) not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'message', 'مش مسموح');
  end if;
  if p_user_id = auth.uid() then
    return jsonb_build_object('ok', false, 'message', 'مش من حقك توافق على نفسك');
  end if;

  select role into v_role from memberships where school_id = p_school_id and user_id = p_user_id;
  if v_role is null then
    return jsonb_build_object('ok', false, 'message', 'مفيش طلب بالحساب ده');
  end if;

  update memberships
     set status = case when p_approve then 'active' else 'refused' end
   where school_id = p_school_id and user_id = p_user_id;

  return jsonb_build_object('ok', true, 'status', case when p_approve then 'active' else 'refused' end);
end;
$$;
grant execute on function staff_decide(uuid, uuid, boolean) to authenticated;
