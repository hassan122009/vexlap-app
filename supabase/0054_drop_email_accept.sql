-- The email-based guardian accept is gone: /join uses the phone identity now, and
-- leaving the old function callable would leave the takeover path open.
drop function if exists public.accept_guardian_invite(text, text, text, text);
