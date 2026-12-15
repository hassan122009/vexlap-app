-- A real session without the JWT secret: GoTrue signs, we only hand it a refresh
-- token bound to a session row we created. And because the access token is stateless
-- for an hour, the database gates every table on the impersonation session itself, so
-- closing it bites immediately instead of when the token happens to expire.

-- the audit row stays append-only, so the GoTrue session it minted lives beside it
create table if not exists impersonation_session_auth (
  session_id uuid primary key references impersonation_sessions(id) on delete cascade,
  auth_session_id uuid,
  refresh_token text,
  created_at timestamptz not null default now()
);
alter table impersonation_session_auth enable row level security;

-- true when the caller is an impersonation session that has been closed or has run out
create or replace function impersonation_blocked()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from impersonation_session_auth a
    join impersonation_sessions s on s.id = a.session_id
    where a.auth_session_id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid
      and (s.ended_at is not null or s.expires_at <= now())
  );
$$;

grant execute on function impersonation_blocked() to authenticated, anon;

-- one restrictive policy per table: it can only take access away, never grant it
do $$
declare
  t text;
begin
  foreach t in array array['students', 'classes', 'attendance_records', 'payments', 'exam_marks',
                           'enrolments', 'sessions', 'exams', 'app_notifications']
  loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = t) then
      execute format('drop policy if exists impersonation_gate on %I', t);
      execute format('create policy impersonation_gate on %I as restrictive for all using (not impersonation_blocked()) with check (not impersonation_blocked())', t);
    end if;
  end loop;
end;
$$;

-- the mint: create the GoTrue session and refresh row, hand back the refresh token.
-- The client exchanges it at /auth/v1/token?grant_type=refresh_token and GoTrue signs.
create or replace function impersonation_mint(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s impersonation_sessions;
  v_auth_session uuid;
  v_refresh text;
begin
  if not is_platform_admin() then
    return jsonb_build_object('ok', false, 'error', 'not platform admin');
  end if;

  select * into s from impersonation_sessions
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if s.id is null then
    return jsonb_build_object('ok', false, 'error', 'no session');
  end if;
  if s.ended_at is not null then
    return jsonb_build_object('ok', false, 'error', 'session closed');
  end if;
  if s.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'session expired');
  end if;

  -- one live GoTrue session per impersonation session
  delete from auth.refresh_tokens
   where session_id in (select auth_session_id from impersonation_session_auth where session_id = s.id);
  delete from auth.sessions
   where id in (select auth_session_id from impersonation_session_auth where session_id = s.id);

  insert into auth.sessions (id, user_id, created_at, updated_at, user_agent, aal, not_after)
  values (gen_random_uuid(), s.target_user_id, now(), now(), 'vexlap-impersonation', 'aal1', s.expires_at)
  returning id into v_auth_session;

  v_refresh := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=', 'xyz'), 1, 12));

  insert into auth.refresh_tokens (instance_id, token, user_id, revoked, created_at, updated_at, session_id)
  values ('00000000-0000-0000-0000-000000000000', v_refresh, s.target_user_id::text, false, now(), now(), v_auth_session);

  insert into impersonation_session_auth (session_id, auth_session_id, refresh_token)
  values (s.id, v_auth_session, v_refresh)
  on conflict (session_id) do update
    set auth_session_id = excluded.auth_session_id,
        refresh_token = excluded.refresh_token;

  return jsonb_build_object('ok', true, 'refresh_token', v_refresh, 'auth_session', v_auth_session,
                            'target_user_id', s.target_user_id, 'scope', s.scope,
                            'expires_at', s.expires_at);
end;
$$;

revoke all on function impersonation_mint(text) from public, anon;
grant execute on function impersonation_mint(text) to authenticated;

-- closing a session kills the GoTrue session and its refresh token at the same moment
create or replace function impersonation_close(p_token text, p_outcome text default 'closed')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare s impersonation_sessions;
begin
  select * into s from impersonation_sessions
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if s.id is null then
    return jsonb_build_object('ok', false, 'error', 'no session');
  end if;
  if not is_platform_admin() and auth.uid() <> s.actor_id then
    return jsonb_build_object('ok', false, 'error', 'not allowed');
  end if;

  delete from auth.refresh_tokens
   where session_id in (select auth_session_id from impersonation_session_auth where session_id = s.id);
  delete from auth.sessions
   where id in (select auth_session_id from impersonation_session_auth where session_id = s.id);

  update impersonation_sessions
     set ended_at = coalesce(ended_at, now()),
         outcome = coalesce(p_outcome, outcome)
   where id = s.id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function impersonation_close(text, text) from public, anon;
grant execute on function impersonation_close(text, text) to authenticated;
