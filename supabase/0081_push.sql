-- Web push: a guardian learns their kid arrived even with the app closed.
-- The browser subscription is stored against the student the guardian is signed
-- in for; the sender (edge function) reads these rows with the service key.

create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_ok_at   timestamptz,
  failed_count integer not null default 0
);

create index if not exists push_subscriptions_student_idx on public.push_subscriptions (student_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_none on public.push_subscriptions;
create policy push_subscriptions_none on public.push_subscriptions for select using (false);

-- the guardian app has no auth session, only its token
create or replace function public.guardian_save_push(
  p_token text,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
begin
  select student_id, school_id into s
    from guardian_sessions
   where token = p_token and expires_at > now();
  if s.student_id is null then
    return false;
  end if;
  insert into push_subscriptions (school_id, student_id, endpoint, p256dh, auth, user_agent)
  values (s.school_id, s.student_id, p_endpoint, p_p256dh, p_auth, p_user_agent)
  on conflict (endpoint) do update
     set p256dh = excluded.p256dh,
         auth = excluded.auth,
         school_id = excluded.school_id,
         student_id = excluded.student_id,
         user_agent = excluded.user_agent,
         failed_count = 0;
  return true;
end;
$$;

create or replace function public.guardian_remove_push(p_token text, p_endpoint text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
begin
  select student_id into s from guardian_sessions
   where token = p_token and expires_at > now();
  if s.student_id is null then
    return false;
  end if;
  delete from push_subscriptions where endpoint = p_endpoint and student_id = s.student_id;
  return true;
end;
$$;

-- what the sender needs for one scan: who arrived, and every device to tell
create or replace function public.push_targets_for_scan(p_record_id uuid)
returns table (
  student_name text,
  class_name text,
  endpoint text,
  p256dh text,
  auth text
)
language sql
stable
security definer
set search_path = public
as $$
  select st.full_name,
         c.name,
         ps.endpoint,
         ps.p256dh,
         ps.auth
    from attendance_records ar
    join students st on st.id = ar.student_id
    left join classes c on c.id = st.class_id
    join push_subscriptions ps on ps.student_id = ar.student_id
   where ar.id = p_record_id;
$$;

revoke all on function public.push_targets_for_scan(uuid) from anon, authenticated;
grant execute on function public.guardian_save_push(text, text, text, text, text) to anon, authenticated;
grant execute on function public.guardian_remove_push(text, text) to anon, authenticated;
