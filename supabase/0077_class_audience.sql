-- A class audience: the guardians and the students of that class, and nobody else.
-- Staff targeting stays at everyone or one role.

alter table app_notifications add column if not exists audience_class uuid references classes(id) on delete cascade;
alter table app_notifications drop constraint if exists app_notifications_audience_kind_check;
alter table app_notifications add constraint app_notifications_audience_kind_check
  check (audience_kind in ('all', 'role', 'user', 'class'));

create table if not exists app_notification_subject_reads (
  notification_id uuid not null references app_notifications(id) on delete cascade,
  subject text not null,
  opens integer not null default 0,
  last_open_at timestamptz,
  primary key (notification_id, subject)
);
alter table app_notification_subject_reads enable row level security;

create or replace function notification_create(
  p_school uuid, p_title text, p_body text,
  p_audience_kind text default 'all', p_audience_role text default null,
  p_audience_user uuid default null, p_show_days integer default null,
  p_show_opens integer default null, p_audience_class uuid default null)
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
  if p_audience_kind not in ('all', 'role', 'user', 'class') then
    return jsonb_build_object('ok', false, 'error', 'الجمهور مش معروف');
  end if;
  if p_audience_kind = 'role' and p_audience_role is null then
    return jsonb_build_object('ok', false, 'error', 'اختار الدور');
  end if;
  if p_audience_kind = 'user' and p_audience_user is null then
    return jsonb_build_object('ok', false, 'error', 'اختار الشخص');
  end if;
  if p_audience_kind = 'class' and p_audience_class is null then
    return jsonb_build_object('ok', false, 'error', 'اختار الفصل');
  end if;
  if p_audience_kind = 'class'
     and not exists (select 1 from classes c where c.id = p_audience_class and c.school_id = p_school) then
    return jsonb_build_object('ok', false, 'error', 'الفصل ده مش في المؤسسة');
  end if;

  insert into app_notifications (school_id, title, body, audience_kind, audience_role, audience_user,
                                 audience_class, show_days, show_opens, created_by)
  values (p_school, trim(p_title), nullif(trim(coalesce(p_body, '')), ''),
          p_audience_kind,
          case when p_audience_kind = 'role' then p_audience_role end,
          case when p_audience_kind = 'user' then p_audience_user end,
          case when p_audience_kind = 'class' then p_audience_class end,
          nullif(p_show_days, 0), nullif(p_show_opens, 0), auth.uid())
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function notification_create(uuid, text, text, text, text, uuid, integer, integer, uuid) from public, anon;
grant execute on function notification_create(uuid, text, text, text, text, uuid, integer, integer, uuid) to authenticated;

-- the classes a guardian's children sit in, for the composer preview and the reader
create or replace function guardian_notifications(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student uuid;
  v_school uuid;
  v_phone text;
begin
  select gs.student_id, gs.school_id into v_student, v_school
  from guardian_sessions gs where gs.token = p_token and gs.expires_at > now();
  if v_student is null then
    raise exception 'الجلسة انتهت. ادخل تاني بالكود والرقم السري.';
  end if;

  select coalesce(nullif(trim(s.guardian_phone), ''), nullif(trim(s.father_phone), ''), nullif(trim(s.mother_phone), ''))
    into v_phone
  from students s where s.id = v_student;

  return jsonb_build_object('ok', true, 'items', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', n.id, 'title', n.title, 'body', n.body, 'at', n.created_at,
             'class', (select c.name from classes c where c.id = n.audience_class),
             'opened', coalesce((select r.opens from app_notification_subject_reads r
                                  where r.notification_id = n.id and r.subject = 'student:' || v_student::text), 0) > 0
           ) order by n.created_at desc), '[]'::jsonb)
    from app_notifications n
    where n.school_id = v_school
      and n.audience_kind = 'class'
      and n.canceled_at is null
      and (n.show_days is null or n.created_at + make_interval(days => n.show_days) > now())
      and (
        n.show_opens is null
        or coalesce((select r.opens from app_notification_subject_reads r
                      where r.notification_id = n.id and r.subject = 'student:' || v_student::text), 0) < n.show_opens
      )
      and n.audience_class in (
        select s.class_id from students s
         where s.school_id = v_school and s.active and s.class_id is not null
           and (s.id = v_student
                or (v_phone is not null and (
                     trim(coalesce(s.guardian_phone, '')) = v_phone
                  or trim(coalesce(s.father_phone, '')) = v_phone
                  or trim(coalesce(s.mother_phone, '')) = v_phone)))
      )
    limit 100
  ));
end;
$$;

revoke all on function guardian_notifications(text) from public;
grant execute on function guardian_notifications(text) to anon, authenticated;

create or replace function guardian_notification_open(p_token text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_student uuid;
begin
  select gs.student_id into v_student
  from guardian_sessions gs where gs.token = p_token and gs.expires_at > now();
  if v_student is null then
    raise exception 'الجلسة انتهت. ادخل تاني بالكود والرقم السري.';
  end if;

  insert into app_notification_subject_reads (notification_id, subject, opens, last_open_at)
  values (p_id, 'student:' || v_student::text, 1, now())
  on conflict (notification_id, subject) do update
    set opens = app_notification_subject_reads.opens + 1,
        last_open_at = now();

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function guardian_notification_open(text, uuid) from public;
grant execute on function guardian_notification_open(text, uuid) to anon, authenticated;

-- what a class audience actually reaches, so the composer can say it out loud
create or replace function class_audience_count(p_school uuid, p_class uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'students', (select count(*) from students s where s.class_id = p_class and s.school_id = p_school and s.active),
    'guardians', (select count(distinct coalesce(nullif(trim(s.guardian_phone), ''), nullif(trim(s.father_phone), ''), nullif(trim(s.mother_phone), '')))
                   from students s where s.class_id = p_class and s.school_id = p_school and s.active)
  );
$$;
grant execute on function class_audience_count(uuid, uuid) to authenticated;
