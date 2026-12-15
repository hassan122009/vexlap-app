-- The role dropdown offers مالك on a member row, but the function refused it, so
-- the option was dead. An owner may now promote a member to owner; nobody else
-- may, and an existing owner's role is left alone.
create or replace function public.set_staff_permissions(p_school_id uuid, p_user_id uuid, p_role text, p_permissions jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_caller text;
  v_target text;
begin
  v_caller := my_role(p_school_id);
  if v_caller not in ('owner','admin') then
    raise exception 'مش مسموح: الأدمن والمالك بس هما اللي بيغيّروا الصلاحيات.';
  end if;
  select role into v_target from memberships where school_id = p_school_id and user_id = p_user_id limit 1;
  if v_target is null then
    raise exception 'العضو ده مش في المؤسسة';
  end if;
  if v_target = 'owner' and p_role <> 'owner' then
    raise exception 'مينفعش تغيّر دور مالك.';
  end if;
  if p_role = 'owner' then
    if v_caller is distinct from 'owner' then
      raise exception 'ترقية مالك بيعملها مالك بس.';
    end if;
  elsif p_role not in ('admin','teacher','assistant') then
    raise exception 'الدور مش صح';
  end if;

  update memberships
  set role = p_role, permissions = coalesce(p_permissions, permissions)
  where school_id = p_school_id and user_id = p_user_id;
end;
$function$;
