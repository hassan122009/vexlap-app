-- Follow-ups the review run turned up: the supervisor role is refused by a table
-- constraint, and a locked reset code should say it is locked.

alter table memberships drop constraint if exists memberships_role_check;
alter table memberships add constraint memberships_role_check
  check (role in ('owner', 'admin', 'assistant', 'teacher', 'supervisor'));

alter table reset_codes add column if not exists locked_at timestamptz;

create or replace function redeem_reset_code(p_email text, p_code text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row reset_codes;
  v_email text;
begin
  if length(coalesce(p_password, '')) < 8 then
    return jsonb_build_object('ok', false, 'message', 'كلمة السر لازم ٨ حروف على الأقل');
  end if;

  select rc.* into v_row
    from reset_codes rc
    join auth.users u on u.id = rc.user_id
   where lower(u.email) = lower(trim(coalesce(p_email, '')))
     and rc.used_at is null and rc.expires_at > now()
   order by rc.created_at desc
   limit 1;

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'message', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد من المؤسسة.');
  end if;
  if v_row.locked_at is not null or v_row.attempts >= 5 then
    update reset_codes set locked_at = coalesce(locked_at, now()) where id = v_row.id;
    return jsonb_build_object('ok', false, 'message', 'الكود اتقفل بعد محاولات غلط كتير. اطلب كود جديد من المؤسسة.');
  end if;

  if crypt(upper(trim(coalesce(p_code, ''))), v_row.code_hash) <> v_row.code_hash then
    update reset_codes
       set attempts = attempts + 1,
           locked_at = case when attempts + 1 >= 5 then now() else locked_at end
     where id = v_row.id;
    return jsonb_build_object('ok', false, 'message', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد من المؤسسة.');
  end if;

  update auth.users
     set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = v_row.user_id
   returning email into v_email;

  update reset_codes set used_at = now() where id = v_row.id;
  return jsonb_build_object('ok', true, 'email', v_email);
end;
$$;
