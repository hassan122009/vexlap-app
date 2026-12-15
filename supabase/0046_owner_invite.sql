-- A second owner is the backup way back into a school. Only an owner may invite
-- one, and the invitation has to be able to carry that role.
create or replace function public.create_staff_invite(p_school_id uuid, p_role text, p_permissions jsonb default null::jsonb)
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_token text;
  v_caller text;
begin
  v_caller := my_role(p_school_id);
  if v_caller not in ('owner','admin') then
    raise exception 'مش مسموح: الأدمن والمالك بس هما اللي بيضيفوا أعضاء.';
  end if;
  if p_role = 'owner' then
    if v_caller is distinct from 'owner' then
      raise exception 'دعوة مالك بيعملها مالك بس.';
    end if;
  elsif p_role not in ('admin','teacher','assistant') then
    raise exception 'الدور مش صح';
  end if;

  v_token := encode(gen_random_bytes(18), 'hex');
  insert into staff_invites (token, school_id, role, permissions, created_by)
  values (v_token, p_school_id, p_role,
          coalesce(p_permissions, '{"attendance": true, "students": true, "finance": false}'::jsonb),
          auth.uid());
  return v_token;
end;
$function$;
