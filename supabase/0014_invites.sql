-- One-time guardian invite codes: the teacher sends the code, the parent redeems it.

create table if not exists guardian_invites (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools(id) on delete cascade,
  student_id  uuid not null references students(id) on delete cascade,
  code        text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  used_by     uuid references profiles(id),
  created_by  uuid references profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists guardian_invites_student_idx on guardian_invites (student_id);

alter table guardian_invites enable row level security;
drop policy if exists guardian_invites_staff on guardian_invites;
create policy guardian_invites_staff on guardian_invites for all
  using (school_id in (select my_school_ids()) and is_staff(school_id))
  with check (school_id in (select my_school_ids()) and is_staff(school_id));

-- short code, easy to read over a phone: no 0/o, 1/l/i
create or replace function create_guardian_invite(p_student_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_code text;
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  i integer;
begin
  select school_id into v_school from students where id = p_student_id;
  if v_school is null then
    raise exception 'student not found';
  end if;
  if not can_manage_students(v_school) then
    raise exception 'not allowed';
  end if;

  delete from guardian_invites where student_id = p_student_id and used_at is null;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from guardian_invites where code = v_code);
  end loop;

  insert into guardian_invites (school_id, student_id, code, expires_at, created_by)
  values (v_school, p_student_id, v_code, now() + interval '7 days', auth.uid());

  return v_code;
end;
$$;

create or replace function redeem_guardian_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite record;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select id, school_id, student_id, expires_at, used_at
  into v_invite
  from guardian_invites
  where upper(trim(p_code)) = code;

  if v_invite.id is null then
    raise exception 'code not found';
  end if;
  if v_invite.used_at is not null then
    raise exception 'code already used';
  end if;
  if v_invite.expires_at < now() then
    raise exception 'code expired';
  end if;

  insert into guardian_links (school_id, profile_id, student_id, relation)
  values (v_invite.school_id, auth.uid(), v_invite.student_id, 'guardian')
  on conflict (profile_id, student_id) do nothing;

  update guardian_invites set used_at = now(), used_by = auth.uid() where id = v_invite.id;

  return v_invite.student_id;
end;
$$;

revoke all on function create_guardian_invite(uuid) from public;
revoke all on function redeem_guardian_invite(text) from public;
grant execute on function create_guardian_invite(uuid) to authenticated;
grant execute on function redeem_guardian_invite(text) to authenticated;
