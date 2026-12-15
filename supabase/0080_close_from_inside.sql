-- Whoever is inside the session can end it, not only the admin who opened it:
-- otherwise closing from the target's own screen is refused and the session stays open.

create or replace function impersonation_close(p_token text, p_outcome text default 'closed')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s impersonation_sessions;
  v_inside boolean;
begin
  select * into s from impersonation_sessions
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if s.id is null then
    return jsonb_build_object('ok', false, 'error', 'no session');
  end if;

  select exists (
    select 1 from impersonation_session_auth a
     where a.session_id = s.id
       and a.auth_session_id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid
  ) into v_inside;

  if not (is_platform_admin() or auth.uid() = s.actor_id or v_inside) then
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
