-- المتجر: items the platform admin stocks. Each item carries the roles it shows to
-- and, optionally, one permission key on top. Either can hide it. Nothing is
-- charged here: price_amount + price_currency are a number the school reads, and a
-- request is a row, not an order.

create table if not exists store_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  price_amount numeric,
  price_currency text not null default 'EGP',
  roles text[],
  permission_key text,
  sort integer not null default 100,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists store_requests (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references store_items(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  user_id uuid not null,
  note text,
  status text not null default 'new' check (status in ('new', 'contacted', 'done')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid
);

alter table store_items enable row level security;
alter table store_requests enable row level security;
-- no policies on purpose: every path below is a definer function

create or replace function store_visible(p_item store_items, p_school uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_item.active
     and (p_item.roles is null or cardinality(p_item.roles) = 0
          or my_role(p_school) = any (p_item.roles))
     and (p_item.permission_key is null or granted(p_school, p_item.permission_key));
$$;

create or replace function store_catalog(p_school uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_items jsonb;
begin
  if p_school is null or p_school not in (select my_school_ids()) then
    return jsonb_build_object('ok', false, 'error', 'not a member of this school');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'title', i.title, 'body', i.body,
           'price_amount', i.price_amount, 'price_currency', i.price_currency,
           'roles', i.roles, 'permission_key', i.permission_key,
           'requested', exists (select 1 from store_requests r
                                 where r.item_id = i.id and r.school_id = p_school),
           'request_status', (select r.status from store_requests r
                               where r.item_id = i.id and r.school_id = p_school
                               order by r.created_at desc limit 1)
         ) order by i.sort, i.created_at), '[]'::jsonb)
    into v_items
  from store_items i
  where store_visible(i, p_school);

  return jsonb_build_object('ok', true, 'items', v_items, 'role', my_role(p_school));
end;
$$;

create or replace function store_request(p_item uuid, p_school uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare i store_items;
begin
  if p_school is null or p_school not in (select my_school_ids()) then
    return jsonb_build_object('ok', false, 'error', 'not a member of this school');
  end if;

  select * into i from store_items where id = p_item;
  if i.id is null or not store_visible(i, p_school) then
    return jsonb_build_object('ok', false, 'error', 'العنصر ده مش متاح ليكم');
  end if;

  insert into store_requests (item_id, school_id, user_id, note)
  values (p_item, p_school, auth.uid(), nullif(trim(coalesce(p_note, '')), ''));

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function store_admin_list()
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

  return jsonb_build_object(
    'ok', true,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', i.id, 'title', i.title, 'body', i.body,
               'price_amount', i.price_amount, 'price_currency', i.price_currency,
               'roles', i.roles, 'permission_key', i.permission_key,
               'sort', i.sort, 'active', i.active,
               'requests', (select count(*) from store_requests r where r.item_id = i.id),
               'new_requests', (select count(*) from store_requests r
                                 where r.item_id = i.id and r.status = 'new')
             ) order by i.sort, i.created_at), '[]'::jsonb)
      from store_items i
    ),
    'requests', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id, 'item', i.title, 'school', s.name, 'status', r.status,
               'note', r.note, 'at', r.created_at,
               'by', (select coalesce(u.raw_user_meta_data ->> 'full_name', u.email)
                        from auth.users u where u.id = r.user_id)
             ) order by r.created_at desc), '[]'::jsonb)
      from (select * from store_requests order by created_at desc limit 100) r
      join store_items i on i.id = r.item_id
      join schools s on s.id = r.school_id
    )
  );
end;
$$;

create or replace function store_admin_save(
  p_id uuid, p_title text, p_body text, p_price_amount numeric, p_price_currency text,
  p_roles text[], p_permission_key text, p_sort integer default 100, p_active boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not is_platform_admin() then
    return jsonb_build_object('ok', false, 'error', 'not platform admin');
  end if;
  if coalesce(trim(p_title), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'العنصر محتاج عنوان');
  end if;

  if p_id is null then
    insert into store_items (title, body, price_amount, price_currency, roles, permission_key, sort, active, created_by)
    values (trim(p_title), nullif(trim(coalesce(p_body, '')), ''),
            p_price_amount,
            coalesce(nullif(trim(coalesce(p_price_currency, '')), ''), 'EGP'),
            p_roles, nullif(trim(coalesce(p_permission_key, '')), ''),
            coalesce(p_sort, 100), coalesce(p_active, true), auth.uid())
    returning id into v_id;
  else
    update store_items
       set title = trim(p_title),
           body = nullif(trim(coalesce(p_body, '')), ''),
           price_amount = p_price_amount,
           price_currency = coalesce(nullif(trim(coalesce(p_price_currency, '')), ''), price_currency),
           roles = p_roles,
           permission_key = nullif(trim(coalesce(p_permission_key, '')), ''),
           sort = coalesce(p_sort, sort),
           active = coalesce(p_active, active)
     where id = p_id
     returning id into v_id;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function store_request_set_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_admin() then
    return jsonb_build_object('ok', false, 'error', 'not platform admin');
  end if;
  if p_status not in ('new', 'contacted', 'done') then
    return jsonb_build_object('ok', false, 'error', 'حالة غير معروفة');
  end if;
  update store_requests
     set status = p_status,
         handled_at = case when p_status = 'new' then null else now() end,
         handled_by = case when p_status = 'new' then null else auth.uid() end
   where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function store_visible(store_items, uuid) from public, anon, authenticated;
revoke all on function store_catalog(uuid) from public, anon;
revoke all on function store_request(uuid, uuid, text) from public, anon;
revoke all on function store_admin_list() from public, anon;
revoke all on function store_admin_save(uuid, text, text, numeric, text, text[], text, integer, boolean) from public, anon;
revoke all on function store_request_set_status(uuid, text) from public, anon;

grant execute on function store_catalog(uuid) to authenticated;
grant execute on function store_request(uuid, uuid, text) to authenticated;
grant execute on function store_admin_list() to authenticated;
grant execute on function store_admin_save(uuid, text, text, numeric, text, text[], text, integer, boolean) to authenticated;
grant execute on function store_request_set_status(uuid, text) to authenticated;
