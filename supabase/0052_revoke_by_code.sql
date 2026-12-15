-- A code sent to the wrong number has to die. The owner sees the code, not its id,
-- so revoking by code is the action the screen can actually offer.
create or replace function public.revoke_guardian_invite_by_code(p_code text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_school uuid;
begin
  select school_id into v_school from guardian_invites where upper(trim(p_code)) = code and used_at is null limit 1;
  if v_school is null then
    raise exception 'الكود مش موجود أو اتستخدم بالفعل.';
  end if;
  if not can_finance(v_school) then
    raise exception 'مش مسموح.';
  end if;
  delete from guardian_invites where upper(trim(p_code)) = code and used_at is null;
end;
$function$;
grant execute on function revoke_guardian_invite_by_code(text) to authenticated;
