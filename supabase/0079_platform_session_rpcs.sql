-- What the platform screen needs to open a session: the people, with ids, and the
-- sessions already opened on a school.

create or replace function platform_members(p_school uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_platform_admin() then
    return jsonb_build_object('ok', false, 'error', 'not platform admin');
  end if;

  return jsonb_build_object('ok', true, 'members', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'user_id', m.user_id, 'role', m.role, 'status', m.status,
             'name', coalesce(p.full_name, 'بدون اسم'), 'email', u.email
           ) order by case m.role when 'owner' then 0 when 'admin' then 1 when 'teacher' then 2 else 3 end), '[]'::jsonb)
    from memberships m
    join auth.users u on u.id = m.user_id
    left join profiles p on p.id = m.user_id
    where m.school_id = p_school and m.status = 'active'
  ));
end;
$$;

revoke all on function platform_members(uuid) from public, anon;
grant execute on function platform_members(uuid) to authenticated;

create or replace function platform_impersonations(p_school uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_platform_admin() then
    return jsonb_build_object('ok', false, 'error', 'not platform admin');
  end if;

  return jsonb_build_object('ok', true, 'sessions', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id, 'actor', s.actor_email, 'reason', s.reason, 'scope', s.scope,
             'target_role', s.target_role, 'outcome', s.outcome,
             'started_at', s.started_at, 'ended_at', s.ended_at,
             'actions', (select count(*) from impersonation_actions a where a.session_id = s.id),
             'refused', (select count(*) from impersonation_actions a where a.session_id = s.id and not a.ok)
           ) order by s.started_at desc), '[]'::jsonb)
    from (select * from impersonation_sessions where school_id = p_school order by started_at desc limit 20) s
  ));
end;
$$;

revoke all on function platform_impersonations(uuid) from public, anon;
grant execute on function platform_impersonations(uuid) to authenticated;
