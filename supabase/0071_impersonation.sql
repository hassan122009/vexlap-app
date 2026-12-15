-- Spy mode, database side. A session is opened by a platform admin with a reason,
-- writes an audit row before anything else, and expires on its own. Reads are the
-- point; writes are a short allowed list and each one records who really did it.

drop function if exists set_member_password(uuid, uuid, text);

create table if not exists impersonation_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,
  actor_id uuid not null,
  actor_email text,
  school_id uuid not null references schools(id) on delete cascade,
  target_user_id uuid not null,
  target_role text,
  reason text not null,
  scope text not null default 'read',
  outcome text not null default 'opened',
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  ended_at timestamptz
);
alter table impersonation_sessions enable row level security;
drop policy if exists impersonation_sessions_read on impersonation_sessions;
create policy impersonation_sessions_read on impersonation_sessions for select using (is_platform_admin());

create table if not exists impersonation_actions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references impersonation_sessions(id) on delete cascade,
  actor_id uuid not null,
  school_id uuid not null,
  target_user_id uuid not null,
  kind text not null,
  table_name text,
  row_id text,
  ok boolean not null default true,
  note text,
  at timestamptz not null default now()
);
alter table impersonation_actions enable row level security;
drop policy if exists impersonation_actions_read on impersonation_actions;
create policy impersonation_actions_read on impersonation_actions for select using (is_platform_admin());

-- the log is append-only: nothing can edit or delete it, including definer code
create or replace function impersonation_log_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_table_name = 'impersonation_sessions'
     and tg_op = 'UPDATE'
     and old.ended_at is null
     and new.ended_at is not null
     and new.id = old.id
     and new.token_hash = old.token_hash
     and new.actor_id = old.actor_id
     and new.school_id = old.school_id
     and new.target_user_id = old.target_user_id
     and new.reason = old.reason
     and new.scope = old.scope
     and new.started_at = old.started_at
     and new.expires_at = old.expires_at
  then
    return new;  -- closing a session is the only permitted change
  end if;
  raise exception 'سجل الجلسات بيتكتب بس ومش بيتعدل ولا بيتشال';
end;
$$;

drop trigger if exists impersonation_sessions_no_update on impersonation_sessions;
create trigger impersonation_sessions_no_update before update or delete on impersonation_sessions
for each row execute function impersonation_log_guard();

drop trigger if exists impersonation_actions_no_change on impersonation_actions;
create trigger impersonation_actions_no_change before update or delete on impersonation_actions
for each row execute function impersonation_log_guard();

-- one place to add a second factor later
create or replace function impersonation_second_factor_ok(p_actor uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select true;  -- single switch: return a real check here when he wants 2FA
$$;

create or replace function impersonation_open(p_school_id uuid, p_user_id uuid, p_reason text, p_minutes integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text;
  v_role text;
  v_scope text;
  v_suspended timestamptz;
  v_id uuid;
  v_minutes integer := least(greatest(coalesce(p_minutes, 30), 1), 120);
begin
  if not is_platform_admin() then
    return jsonb_build_object('ok', false, 'message', 'مش مسموح');
  end if;
  if not impersonation_second_factor_ok(auth.uid()) then
    return jsonb_build_object('ok', false, 'message', 'محتاج تحقق تاني الأول');
  end if;
  if length(coalesce(trim(p_reason), '')) < 4 then
    return jsonb_build_object('ok', false, 'message', 'اكتب سبب الدخول');
  end if;
  if exists (select 1 from platform_admins where user_id = p_user_id) then
    return jsonb_build_object('ok', false, 'message', 'مش مسموح تدخل على حساب أدمن منصة تاني');
  end if;

  select m.role into v_role
  from memberships m
  where m.school_id = p_school_id and m.user_id = p_user_id and m.status = 'active';
  if v_role is null then
    return jsonb_build_object('ok', false, 'message', 'الحساب ده مش عضو نشط في المؤسسة');
  end if;

  select suspended_at into v_suspended from schools where id = p_school_id;
  -- a suspended org can be looked at, never written to
  v_scope := case when v_suspended is null then 'read_write' else 'read' end;

  v_token := encode(gen_random_bytes(24), 'hex');
  insert into impersonation_sessions (token_hash, actor_id, actor_email, school_id, target_user_id, target_role, reason, scope, expires_at)
  values (encode(digest(v_token, 'sha256'), 'hex'), auth.uid(),
          (select lower(email) from auth.users where id = auth.uid()),
          p_school_id, p_user_id, v_role, trim(p_reason), v_scope, now() + make_interval(mins => v_minutes))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'token', v_token, 'session', v_id, 'scope', v_scope,
                            'expires_at', now() + make_interval(mins => v_minutes));
end;
$$;
grant execute on function impersonation_open(uuid, uuid, text, integer) to authenticated;

create or replace function impersonation_session(p_token text)
returns table (session_id uuid, school_id uuid, target_user_id uuid, target_role text, scope text, actor_id uuid, expires_at timestamptz, ended_at timestamptz)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select s.id, s.school_id, s.target_user_id, s.target_role, s.scope, s.actor_id, s.expires_at, s.ended_at
  from impersonation_sessions s
  where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and s.ended_at is null
    and s.expires_at > now();
$$;
grant execute on function impersonation_session(text) to authenticated;

create or replace function impersonation_close(p_token text, p_outcome text default 'closed')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row impersonation_sessions;
begin
  select * into v_row from impersonation_sessions
  where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and ended_at is null;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'message', 'مفيش جلسة مفتوحة');
  end if;
  if not is_platform_admin() and v_row.actor_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'message', 'مش مسموح');
  end if;

  update impersonation_sessions
     set ended_at = now(),
         outcome = case when p_outcome in ('revoked', 'expired', 'closed') then p_outcome else 'closed' end
   where id = v_row.id;

  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function impersonation_close(text, text) to authenticated;

-- the only write path a session has. anything else is refused here, not in the UI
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
  v_school uuid;
begin
  select * into v_row from impersonation_sessions
  where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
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

  if p_kind = 'student_contact' then
    update students
       set guardian_phone = coalesce(p_payload->>'guardian_phone', guardian_phone),
           guardian_name = coalesce(p_payload->>'guardian_name', guardian_name)
     where id = (p_payload->>'student_id')::uuid and school_id = v_row.school_id
     returning id::text into v_row_id;
    v_ok := v_row_id is not null;
  elsif p_kind = 'exam_mark' then
    insert into exam_marks (exam_id, student_id, score)
    values ((p_payload->>'exam_id')::uuid, (p_payload->>'student_id')::uuid, (p_payload->>'score')::numeric)
    on conflict (exam_id, student_id) do update set score = excluded.score
    returning student_id::text into v_row_id;
    v_ok := v_row_id is not null;
  elsif p_kind = 'attendance_mark' then
    insert into attendance_records (session_id, student_id, status, method)
    values ((p_payload->>'session_id')::uuid, (p_payload->>'student_id')::uuid, coalesce(p_payload->>'status', 'present'), 'manual')
    on conflict (session_id, student_id) do update set status = excluded.status
    returning student_id::text into v_row_id;
    v_ok := v_row_id is not null;
  elsif p_kind = 'payment_record' then
    insert into payments (school_id, enrolment_id, amount, method, note)
    values (v_row.school_id, (p_payload->>'enrolment_id')::uuid, (p_payload->>'amount')::numeric,
            coalesce(p_payload->>'method', 'cash'), coalesce(p_payload->>'note', 'دفعة من متابعة'))
    returning id::text into v_row_id;
    v_ok := v_row_id is not null;
  end if;

  insert into impersonation_actions (session_id, actor_id, school_id, target_user_id, kind, row_id, ok)
  values (v_row.id, v_row.actor_id, v_row.school_id, v_row.target_user_id, p_kind, v_row_id, v_ok);

  return jsonb_build_object('ok', v_ok, 'row', v_row_id);
end;
$$;
grant execute on function impersonation_write(text, text, jsonb) to authenticated;
