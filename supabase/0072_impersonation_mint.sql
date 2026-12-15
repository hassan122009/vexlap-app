-- Mint a short-lived Supabase access token for an impersonation session, inside the database.
-- The project's JWT secret is read from Vault (never leaves the DB, no read policy for app roles).

create or replace function impersonation_jwt_secret()
returns text
language sql
security definer
set search_path = vault, public
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'vexlap_jwt_secret' limit 1
$$;

revoke all on function impersonation_jwt_secret() from public, anon, authenticated;

create or replace function impersonation_mint(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  s        impersonation_sessions;
  v_secret text;
  v_exp    bigint;
  v_head   text;
  v_body   text;
  v_sig    text;
  v_jwt    text;
  v_iat    bigint := extract(epoch from now())::bigint;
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

  v_secret := impersonation_jwt_secret();
  if v_secret is null or length(v_secret) = 0 then
    return jsonb_build_object('ok', false, 'error', 'jwt secret not in vault');
  end if;

  v_exp := extract(epoch from least(now() + interval '10 minutes', s.expires_at))::bigint;

  v_head := rtrim(translate(replace(encode(convert_to('{"alg":"HS256","typ":"JWT"}', 'utf8'), 'base64'), E'\n', ''), '+/', '-_'), '=');
  v_body := rtrim(translate(replace(encode(convert_to(jsonb_build_object(
              'sub',        s.target_user_id,
              'role',       'authenticated',
              'aud',        'authenticated',
              'iat',        v_iat,
              'exp',        v_exp,
              'session_id', s.id,
              'imp_school', s.school_id,
              'imp_actor',  s.actor_id,
              'imp_scope',  s.scope
            )::text, 'utf8'), 'base64'), E'\n', ''), '+/', '-_'), '=');
  v_sig := rtrim(translate(replace(encode(extensions.hmac(v_head || '.' || v_body, v_secret, 'sha256'), 'base64'), E'\n', ''), '+/', '-_'), '=');
  v_jwt := v_head || '.' || v_body || '.' || v_sig;

  return jsonb_build_object('ok', true, 'access_token', v_jwt,
                            'expires_at', to_timestamp(v_exp),
                            'target_user_id', s.target_user_id,
                            'scope', s.scope);
end;
$$;

revoke all on function impersonation_mint(text) from public, anon;
grant execute on function impersonation_mint(text) to authenticated;

-- A live session check the app calls on load and before each action: a revoked session stops here.
create or replace function impersonation_live(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare s impersonation_sessions;
begin
  select * into s from impersonation_sessions
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if s.id is null then return jsonb_build_object('ok', false, 'error', 'no session'); end if;
  if s.ended_at is not null then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if s.expires_at <= now() then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  return jsonb_build_object('ok', true, 'session', s.id, 'school_id', s.school_id,
                            'target_user_id', s.target_user_id, 'scope', s.scope,
                            'expires_at', s.expires_at, 'target_role', s.target_role);
end;
$$;

revoke all on function impersonation_live(text) from public, anon;
grant execute on function impersonation_live(text) to authenticated;
