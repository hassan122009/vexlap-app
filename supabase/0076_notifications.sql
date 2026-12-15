-- In-app notifications: a model with an audience, two caps that decide when an
-- item stops showing, a cancel that hides it from people who have not seen it,
-- and a list the person opens. Phone push comes later with the PWA.

drop table if exists notification_reads cascade;

create table if not exists app_notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  title text not null,
  body text,
  audience_kind text not null default 'all' check (audience_kind in ('all', 'role', 'user')),
  audience_role text,
  audience_user uuid,
  show_days integer,
  show_opens integer,
  created_by uuid,
  created_at timestamptz not null default now(),
  canceled_at timestamptz,
  canceled_by uuid
);

create table if not exists app_notification_reads (
  notification_id uuid not null references app_notifications(id) on delete cascade,
  user_id uuid not null,
  opens integer not null default 0,
  first_open_at timestamptz,
  last_open_at timestamptz,
  primary key (notification_id, user_id)
);

alter table app_notifications enable row level security;
alter table app_notification_reads enable row level security;
-- no policies: reads and writes go through the definer functions below

-- does this notification belong to this person right now?
create or replace function notification_shows(p_row app_notifications, p_user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return p_row.canceled_at is null
     and (p_row.show_days is null or p_row.created_at + make_interval(days => p_row.show_days) > now())
     and (
       p_row.show_opens is null
       or coalesce((select r.opens from app_notification_reads r
                     where r.notification_id = p_row.id and r.user_id = p_user), 0) < p_row.show_opens
     );
end;
$$;

create or replace function notifications_inbox()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not signed in');
  end if;

  return jsonb_build_object('ok', true, 'items', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', n.id, 'title', n.title, 'body', n.body, 'at', n.created_at,
             'school', (select s.name from schools s where s.id = n.school_id),
             'opened', coalesce((select r.opens from app_notification_reads r
                                  where r.notification_id = n.id and r.user_id = v_uid), 0) > 0
           ) order by n.created_at desc), '[]'::jsonb)
    from app_notifications n
    where n.school_id in (select my_school_ids())
      and (
        n.audience_kind = 'all'
        or (n.audience_kind = 'role' and n.audience_role = my_role(n.school_id))
        or (n.audience_kind = 'user' and n.audience_user = v_uid)
      )
      and notification_shows(n, v_uid)
    limit 100
  ));
end;
$$;

create or replace function notification_open(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not signed in');
  end if;

  insert into app_notification_reads (notification_id, user_id, opens, first_open_at, last_open_at)
  values (p_id, v_uid, 1, now(), now())
  on conflict (notification_id, user_id) do update
    set opens = app_notification_reads.opens + 1,
        last_open_at = now();

  return jsonb_build_object('ok', true);
end;
$$;

-- the composer, for whoever runs the school
create or replace function notification_create(
  p_school uuid, p_title text, p_body text,
  p_audience_kind text default 'all', p_audience_role text default null,
  p_audience_user uuid default null, p_show_days integer default null,
  p_show_opens integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if my_role(p_school) not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'مش مسموح');
  end if;
  if coalesce(trim(p_title), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'الإشعار محتاج عنوان');
  end if;
  if p_audience_kind not in ('all', 'role', 'user') then
    return jsonb_build_object('ok', false, 'error', 'الجمهور مش معروف');
  end if;
  if p_audience_kind = 'role' and p_audience_role is null then
    return jsonb_build_object('ok', false, 'error', 'اختار الدور');
  end if;
  if p_audience_kind = 'user' and p_audience_user is null then
    return jsonb_build_object('ok', false, 'error', 'اختار الشخص');
  end if;

  insert into app_notifications (school_id, title, body, audience_kind, audience_role, audience_user,
                             show_days, show_opens, created_by)
  values (p_school, trim(p_title), nullif(trim(coalesce(p_body, '')), ''),
          p_audience_kind,
          case when p_audience_kind = 'role' then p_audience_role end,
          case when p_audience_kind = 'user' then p_audience_user end,
          nullif(p_show_days, 0), nullif(p_show_opens, 0), auth.uid())
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- what was sent, and who has opened it
create or replace function notifications_sent(p_school uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if my_role(p_school) not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'مش مسموح');
  end if;

  return jsonb_build_object('ok', true, 'items', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', n.id, 'title', n.title, 'body', n.body, 'at', n.created_at,
             'audience_kind', n.audience_kind, 'audience_role', n.audience_role,
             'show_days', n.show_days, 'show_opens', n.show_opens,
             'canceled', n.canceled_at is not null,
             'opened', (select count(*) from app_notification_reads r where r.notification_id = n.id)
           ) order by n.created_at desc), '[]'::jsonb)
    from app_notifications n
    where n.school_id = p_school
    limit 100
  ));
end;
$$;

create or replace function notification_cancel(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_school uuid;
begin
  select school_id into v_school from app_notifications where id = p_id;
  if v_school is null then
    return jsonb_build_object('ok', false, 'error', 'الإشعار مش موجود');
  end if;
  if my_role(v_school) not in ('owner', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'مش مسموح');
  end if;

  update app_notifications set canceled_at = now(), canceled_by = auth.uid() where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function notification_shows(notifications, uuid) from public, anon, authenticated;
revoke all on function notifications_inbox() from public, anon;
revoke all on function notification_open(uuid) from public, anon;
revoke all on function notification_create(uuid, text, text, text, text, uuid, integer, integer) from public, anon;
revoke all on function notifications_sent(uuid) from public, anon;
revoke all on function notification_cancel(uuid) from public, anon;

grant execute on function notifications_inbox() to authenticated;
grant execute on function notification_open(uuid) to authenticated;
grant execute on function notification_create(uuid, text, text, text, text, uuid, integer, integer) to authenticated;
grant execute on function notifications_sent(uuid) to authenticated;
grant execute on function notification_cancel(uuid) to authenticated;
