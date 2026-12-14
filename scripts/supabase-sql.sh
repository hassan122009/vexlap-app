#!/usr/bin/env bash
# Run a .sql file against the Supabase project through the Management API,
# which needs a personal access token (sbp_...), not the database password.
#
#   SUPABASE_PAT=sbp_xxx SUPABASE_PROJECT_REF=abcdefghijklmnop ./scripts/supabase-sql.sh supabase/schema.sql
#
# The token is read from the environment and never printed.
set -euo pipefail

: "${SUPABASE_PAT:?SUPABASE_PAT is required}"
: "${SUPABASE_PROJECT_REF:?SUPABASE_PROJECT_REF is required}"
file="${1:?usage: supabase-sql.sh <file.sql>}"
[ -f "$file" ] || { echo "no such file: $file" >&2; exit 1; }

body="$(mktemp)"
trap 'rm -f "$body"' EXIT
python3 -c 'import json,sys; print(json.dumps({"query": open(sys.argv[1]).read()}))' "$file" > "$body"

echo "running $file against project $SUPABASE_PROJECT_REF"
code="$(curl -sS -X POST \
  "https://api.supabase.com/v1/projects/${SUPABASE_PROJECT_REF}/database/query" \
  -H "Authorization: Bearer ${SUPABASE_PAT}" \
  -H "Content-Type: application/json" \
  --data-binary @"$body" \
  -o /tmp/supabase-sql-response.json \
  -w '%{http_code}')"

echo "HTTP $code"
head -c 2000 /tmp/supabase-sql-response.json
echo
[ "$code" = "200" ] || [ "$code" = "201" ]
