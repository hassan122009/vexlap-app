# Sessions that act as another account

## The thing that will trip the next person

This project signs access tokens with **ES256**, an asymmetric key. Look at the
header of any access token: `{"alg":"ES256","kid":"..."}`. That means:

- the JWT secret is not a signing secret here, so a database function can never
  mint a valid token, with or without the secret;
- there is no "put the secret in Vault and sign with hmac" route. We tried it,
  built it, and it produced tokens nothing would accept.

## How a session is actually opened

GoTrue signs. We only give it a session to sign for.

1. `impersonation_open(school, user, reason, minutes)` writes the audit row first
   and returns a random token. If the audit row cannot be written, no session opens.
2. `impersonation_mint(token)` creates a row in `auth.sessions` and a row in
   `auth.refresh_tokens` for the target account, and returns the refresh token.
   GoTrue stores refresh tokens in the clear in this version and matches them
   **case-sensitively**; mirror an existing row exactly.
3. The client exchanges it: `POST /auth/v1/token?grant_type=refresh_token`. GoTrue
   returns a real access token and refresh token for that account, signed with the
   project's own key.
4. The access token carries `session_id`. That is the handle the database uses.

## Why closing a session actually bites

An access token is stateless for an hour, so deleting the session does not stop it
by itself. Every sensitive table therefore carries one **restrictive** policy,
`impersonation_gate`, which can only take access away:

    not impersonation_blocked()

`impersonation_blocked()` is true when the caller's `session_id` claim belongs to an
impersonation session that has been closed or has run out. After `impersonation_close`
the same live token reads nothing and writes nothing, immediately.

## What a session may do

Four writes only, each proved to belong to the session's school:
`attendance_mark`, `exam_mark`, `student_contact`, `payment_record`.
Everything else is refused and the refusal is written to the log.
A suspended school gets a read-only session. One platform admin cannot open a
session on another.

## The audit

`impersonation_sessions` and `impersonation_actions` are append-only. A trigger
rejects every update and delete, with one exception: closing a session may set its
end time and outcome. The GoTrue session id and refresh token live in
`impersonation_session_auth`, beside the log, not in it.
