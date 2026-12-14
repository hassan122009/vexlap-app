-- create_school_with_owner learns the account type.
create or replace function create_school_with_owner(
  p_name text,
  p_slug text,
  p_phone text default null,
  p_address text default null,
  p_full_name text default null,
  p_org_type text default 'school'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_school uuid;
  v_type text := coalesce(nullif(trim(p_org_type), ''), 'school');
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'school name is required';
  end if;
  if v_type not in ('school','centre','private') then
    v_type := 'school';
  end if;

  insert into profiles (id, full_name)
  values (v_uid, p_full_name)
  on conflict (id) do update
    set full_name = coalesce(excluded.full_name, profiles.full_name);

  insert into schools (name, slug, phone, address, org_type)
  values (trim(p_name), p_slug, p_phone, p_address, v_type)
  returning id into v_school;

  insert into memberships (school_id, user_id, role)
  values (v_school, v_uid, 'owner');

  return v_school;
end;
$$;

revoke all on function create_school_with_owner(text, text, text, text, text, text) from public;
grant execute on function create_school_with_owner(text, text, text, text, text, text) to authenticated;
