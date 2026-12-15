-- VexLap's own layer, above every org. A platform admin is not an owner, a
-- teacher or an assistant: the table is keyed to the auth user, read is allowed
-- only to platform admins, and nothing in the client can write it.

create table if not exists platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);
alter table platform_admins enable row level security;

create or replace function is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;
grant execute on function is_platform_admin() to anon, authenticated;

drop policy if exists platform_admins_read on platform_admins;
create policy platform_admins_read on platform_admins for select using (is_platform_admin());

insert into platform_admins (user_id, email)
select id, lower(email) from auth.users
where lower(email) in ('hassan@vexlap.com', 'hassan122009pro@gmail.com')
on conflict (user_id) do nothing;

-- suspension: nothing is deleted, the org simply stops serving data
alter table schools add column if not exists suspended_at timestamptz;
alter table schools add column if not exists suspended_note text;

-- one choke point: every policy built on my_school_ids() stops answering for a
-- suspended org, so its users get empty results everywhere, not a hidden button
create or replace function my_school_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.school_id
  from memberships m
  join schools s on s.id = m.school_id
  where m.user_id = auth.uid()
    and s.suspended_at is null;
$$;

-- the app still needs to know an org exists and is suspended, so it can say so
create or replace function my_orgs()
returns table (
  school_id uuid,
  name text,
  org_type text,
  currency text,
  role text,
  permissions jsonb,
  suspended_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select m.school_id, s.name, s.org_type, s.currency, m.role, m.permissions, s.suspended_at
  from memberships m
  join schools s on s.id = m.school_id
  where m.user_id = auth.uid()
  order by s.created_at;
$$;
grant execute on function my_orgs() to authenticated;

create table if not exists platform_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  school_id uuid,
  school_name text,
  action text not null,
  note text,
  created_at timestamptz not null default now()
);
alter table platform_audit enable row level security;
drop policy if exists platform_audit_read on platform_audit;
create policy platform_audit_read on platform_audit for select using (is_platform_admin());

-- every org on the platform, one row each
create or replace function platform_orgs()
returns table (
  school_id uuid,
  name text,
  org_type text,
  owner_name text,
  owner_email text,
  owner_phone text,
  students bigint,
  classes bigint,
  created_at timestamptz,
  last_active timestamptz,
  suspended_at timestamptz,
  suspended_note text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id,
    s.name,
    s.org_type,
    (select coalesce(nullif(trim(p.full_name), ''), split_part(u.email, '@', 1))
       from memberships m
       join auth.users u on u.id = m.user_id
       left join profiles p on p.id = m.user_id
      where m.school_id = s.id and m.role = 'owner'
      order by m.created_at
      limit 1),
    (select u.email from memberships m join auth.users u on u.id = m.user_id
      where m.school_id = s.id and m.role = 'owner' order by m.created_at limit 1),
    s.phone,
    (select count(*) from students st where st.school_id = s.id and st.active),
    (select count(*) from classes c where c.school_id = s.id and c.active),
    s.created_at,
    greatest(
      coalesce((select max(a.opened_at) from attendance_sessions a where a.school_id = s.id), s.created_at),
      coalesce((select max(pay.created_at) from payments pay where pay.school_id = s.id), s.created_at),
      coalesce((select max(st.created_at) from students st where st.school_id = s.id), s.created_at)
    ),
    s.suspended_at,
    s.suspended_note
  from schools s
  where is_platform_admin()
  order by s.created_at desc;
$$;
grant execute on function platform_orgs() to authenticated;

create or replace function platform_org(p_school_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not is_platform_admin() then
    return null;
  end if;

  select jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'org_type', s.org_type,
    'phone', s.phone,
    'address', s.address,
    'currency', s.currency,
    'created_at', s.created_at,
    'suspended_at', s.suspended_at,
    'suspended_note', s.suspended_note,
    'students', (select count(*) from students st where st.school_id = s.id and st.active),
    'students_total', (select count(*) from students st where st.school_id = s.id),
    'classes', (select count(*) from classes c where c.school_id = s.id and c.active),
    'guardians', (select count(distinct regexp_replace(coalesce(st.guardian_phone, ''), '\s+', '', 'g'))
                    from students st where st.school_id = s.id and coalesce(st.guardian_phone, '') <> ''),
    'sessions', (select count(*) from attendance_sessions a where a.school_id = s.id),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(trim(p.full_name), ''), split_part(u.email, '@', 1)),
        'email', u.email,
        'role', m.role
      ) order by m.created_at)
      from memberships m
      join auth.users u on u.id = m.user_id
      left join profiles p on p.id = m.user_id
      where m.school_id = s.id
    ), '[]'::jsonb),
    'audit', coalesce((
      select jsonb_agg(jsonb_build_object(
        'action', a.action, 'at', a.created_at, 'by', a.actor_email, 'note', a.note
      ) order by a.created_at desc)
      from platform_audit a where a.school_id = s.id
    ), '[]'::jsonb)
  ) into v_result
  from schools s
  where s.id = p_school_id;

  return v_result;
end;
$$;
grant execute on function platform_org(uuid) to authenticated;

create or replace function platform_set_suspended(p_school_id uuid, p_suspend boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_email text;
begin
  if not is_platform_admin() then
    return null;
  end if;

  select name into v_name from schools where id = p_school_id;
  if v_name is null then
    return jsonb_build_object('ok', false, 'message', 'المؤسسة مش موجودة');
  end if;

  select lower(email) into v_email from auth.users where id = auth.uid();

  update schools
     set suspended_at = case when p_suspend then now() else null end,
         suspended_note = case when p_suspend then nullif(trim(coalesce(p_note, '')), '') else null end
   where id = p_school_id;

  insert into platform_audit (actor_id, actor_email, school_id, school_name, action, note)
  values (auth.uid(), v_email, p_school_id, v_name,
          case when p_suspend then 'suspend' else 'unsuspend' end,
          nullif(trim(coalesce(p_note, '')), ''));

  return jsonb_build_object('ok', true, 'suspended', p_suspend);
end;
$$;
grant execute on function platform_set_suspended(uuid, boolean, text) to authenticated;

create or replace function platform_audit_list(p_limit integer default 50)
returns table (action text, at timestamptz, by_email text, school_name text, note text)
language sql
stable
security definer
set search_path = public
as $$
  select a.action, a.created_at, a.actor_email, a.school_name, a.note
  from platform_audit a
  where is_platform_admin()
  order by a.created_at desc
  limit greatest(coalesce(p_limit, 50), 1);
$$;
grant execute on function platform_audit_list(integer) to authenticated;
