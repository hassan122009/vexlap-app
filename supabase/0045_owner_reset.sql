-- Owner-to-owner password reset is the second way back into a school whose only
-- owner is locked out. An admin or a teacher must never be able to reset an
-- owner's password, so the owner target gets its own check.
create or replace function public.set_member_password(p_school_id uuid, p_user_id uuid, p_new_password text)
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_caller text;
  v_target text;
begin
  v_caller := my_role(p_school_id);
  select role into v_target from memberships where school_id = p_school_id and user_id = p_user_id limit 1;
  if v_target is null then
    raise exception 'العضو ده مش في المؤسسة';
  end if;
  if v_target = 'owner' then
    if v_caller is distinct from 'owner' then
      raise exception 'كلمة سر المالك مالك تاني بس هو اللي بيغيّرها.';
    end if;
  else
    if v_caller not in ('owner','admin') then
      raise exception 'مش مسموح: الأدمن والمالك بس هما اللي بيغيّروا كلمات السر.';
    end if;
  end if;
  if p_user_id = auth.uid() then
    raise exception 'كلمة سرك إنت بتتغير من كود الاستعادة، مش من هنا.';
  end if;
  if length(coalesce(p_new_password, '')) < 8 then
    raise exception 'كلمة السر لازم ٨ حروف على الأقل.';
  end if;

  update auth.users
     set encrypted_password = crypt(p_new_password, gen_salt('bf')),
         updated_at = now()
   where id = p_user_id;

  delete from auth.sessions where user_id = p_user_id;
end;
$function$;
