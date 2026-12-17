-- Fires the sender when a card scan lands. pg_net posts to the edge function
-- asynchronously, so a slow or missing function can never hold up attendance.
-- The function is push-on-scan; it needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
-- and VAPID_SUBJECT set as secrets before it can send anything.

create extension if not exists pg_net;

create or replace function public.notify_guardian_on_scan()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.method = 'card' and new.status = 'present' then
    perform net.http_post(
      url := 'https://mgtpzbkgltksebzwaczi.supabase.co/functions/v1/push-on-scan',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object('record', jsonb_build_object('id', new.id)),
      timeout_milliseconds := 5000
    );
  end if;
  return new;
end;
$$;

drop trigger if exists attendance_card_push on public.attendance_records;
create trigger attendance_card_push
  after insert on public.attendance_records
  for each row
  execute function public.notify_guardian_on_scan();
