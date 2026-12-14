-- Settings extras: currency, logo, and a way to get a fresh recovery code while signed in.

alter table schools add column if not exists currency text not null default 'EGP';
alter table schools add column if not exists logo_url text;

create or replace function regenerate_recovery_code(p_current_password text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select encrypted_password into v_hash from auth.users where id = v_uid;
  if v_hash is null or crypt(coalesce(p_current_password, ''), v_hash) <> v_hash then
    raise exception 'كلمة السر الحالية مش صح.';
  end if;

  return make_recovery_code(v_uid);
end;
$$;

grant execute on function regenerate_recovery_code(text) to authenticated;
