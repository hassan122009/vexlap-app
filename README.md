# VexLap — فيكس لاب

نظام حضور المدارس: تسجيل مدرسة، فصول وطلبة، وفتح حصة لتسجيل الحضور بالكارت
أو يدوي. واجهة عربية بالكامل (RTL)، Next.js + Tailwind + Supabase.

![الصفحة الرئيسية](docs/screenshots/home.png)

![لوحة المدرسة على بيانات حقيقية](docs/screenshots/dashboard-live.png)

![تسجيل الحضور](docs/screenshots/attendance-live.png)

## التشغيل السريع

1. اعمل مشروع على Supabase.
2. في SQL Editor نفّذ `supabase/schema.sql` وبعده `supabase/0002_functions.sql`.
3. انسخ `.env.local.example` لـ `.env.local` وحط:
   `NEXT_PUBLIC_SUPABASE_URL` و `NEXT_PUBLIC_SUPABASE_ANON_KEY`. المفتاح ده
   المفتاح الآمن للمتصفح: يا إما anon key القديم (بيبدأ بـ `eyJ`) يا إما
   publishable key الجديد (بيبدأ بـ `sb_publishable_`).
4. `npm install` وبعدها `npm run dev`.

من غير المتغيرين، التطبيق بيفتح عادي وكل شاشة بتقولك إن Supabase مش مربوط.

School attendance for Egyptian schools: register a school, add classes and
students, open an attendance session, and mark students present / absent /
late / excused — by scanning a card or by hand.

Next.js (App Router) + TypeScript + Tailwind CSS v4 + Supabase (Postgres, Auth,
Row Level Security). Arabic, right-to-left UI.

## What works today (slice 1 + 2)

**Slice 1 — school and students**

- `/onboarding` — create the owner account, then the school (name, phone,
  address, academic year). The caller becomes `owner` through the
  `create_school_with_owner` function.
- `/login` — email + password sign-in.
- `/classes` — list classes and add one (name, grade, academic year).
- `/students` — list, search, filter by class, add, edit, and CSV import.
  CSV columns: name, code, class, guardian name, guardian phone — with or
  without a header row, Arabic or English headers.
- `/dashboard` — school overview: classes, students, today's present/absent,
  and one row per class with today's attendance.

**Slice 2 — attendance**

- `/attendance` — pick a class, date and period, open the session, then mark
  every student with one tap, or scan a card UID (`cards.uid`) to mark present
  with `method = 'card'`. "الباقي حاضر" fills everyone still unmarked. Save
  writes the whole roster in one call (`mark_attendance_bulk`).
- `/attendance/today` — every class and its attendance for today, with an
  attendance percentage.

## Setup

1. Create a Supabase project.
2. In the SQL editor, run `supabase/schema.sql`, then
   `supabase/0002_functions.sql`.
3. Copy `.env.local.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`, the browser-safe key. Either form works:
     the legacy anon JWT (`eyJ...`) or a publishable key (`sb_publishable_...`).
     `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is accepted as an alias. Only this
     key belongs in the app; the service_role / secret key never does.
4. `npm install && npm run dev` → http://localhost:3000

The app builds and renders without those env vars: every screen shows a
"Supabase not connected" notice instead of crashing.

## Data model

`supabase/schema.sql` holds the tables: schools, profiles, memberships,
classes, students, cards, attendance_sessions, attendance_records,
notifications — with row level security so one school can never read another
school's rows.

`supabase/0002_functions.sql` holds the functions the app calls:

| function | used by |
| --- | --- |
| `create_school_with_owner(name, slug, phone, address, full_name)` | onboarding |
| `open_attendance_session(class_id, date, period)` | attendance |
| `mark_attendance_bulk(session_id, records jsonb)` | attendance save + card scan |
| `session_summary(school_id, date)` | dashboard, today |

## Verifying against a real project

The browser-safe key cannot create tables, so the schema goes in through the
Management API with a personal access token (`sbp_...`), or by hand in the SQL
editor:

```bash
SUPABASE_PAT=sbp_xxx SUPABASE_PROJECT_REF=yourref ./scripts/supabase-sql.sh supabase/schema.sql
SUPABASE_PAT=sbp_xxx SUPABASE_PROJECT_REF=yourref ./scripts/supabase-sql.sh supabase/0002_functions.sql
```

Then prove the row level security actually isolates schools:

```bash
SUPABASE_URL=https://yourref.supabase.co SUPABASE_ANON_KEY=sb_publishable_xxx SUPABASE_PAT=sbp_xxx SUPABASE_PROJECT_REF=yourref node scripts/verify-rls.mjs
```

It creates two throwaway users, gives each a school, adds a class, two
students, an attendance session and two marks for school A, then asserts that
school B sees only its own school, reads zero students and zero attendance
rows, cannot insert into school A, and that session_summary refuses another
school id. Every request runs as a real signed-in user with the browser-safe
key, never with the service key. The PAT is used only to create those two
users, because a project with email confirmation on sends a mail and returns no
session from a plain sign-up.

Verified on project mgtpzbkgltksebzwaczi on 14 Dec 2026: 15 of 15 checks
passed, including "new row violates row-level security policy for table
students" when school B tried to write into school A.

## Not built yet

- Guardian notifications (`notifications` table exists, nothing sends).
- Card issuing: no screen creates `cards` rows yet, so card scanning works only
  once UIDs are in the table (SQL or a future screen).
- Reports beyond today: repeated-absence list and Excel export.
- Multi-school switching: a user with several memberships sees the first one.
- Roles: only `owner` exists in practice; admin/teacher permissions are stored
  but not enforced differently in the UI.

## Plan

`docs/PLAN.md` holds the product plan in Arabic.
