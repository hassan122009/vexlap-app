// End-to-end check against a real Supabase project.
//
// Creates two throwaway users, a school for each, students and one attendance
// session for school A, then proves school B cannot read or write school A's
// rows. Every request runs as a real signed-in user with the browser-safe key,
// never with a service key.
//
//   SUPABASE_URL=https://xxx.supabase.co \
//   SUPABASE_ANON_KEY=sb_publishable_xxx \
//   SUPABASE_PAT=sbp_xxx SUPABASE_PROJECT_REF=yourref \
//   node scripts/verify-rls.mjs
//
// The anon key cannot run DDL: run supabase/schema.sql and
// supabase/0002_functions.sql first (./scripts/supabase-sql.sh, or the SQL
// editor). The PAT is only used to create the two throwaway users and to
// confirm them, because a project with email confirmation on returns no
// session from a plain sign-up.

import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  console.error("SUPABASE_URL and SUPABASE_ANON_KEY must be set");
  process.exit(2);
}

const stamp = Date.now().toString(36);
const results = [];
let failed = 0;

function check(name, ok, detail = "") {
  results.push({ name, ok });
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

function newClient() {
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function managementSql(query) {
  const pat = process.env.SUPABASE_PAT;
  const ref = process.env.SUPABASE_PROJECT_REF;
  if (!pat || !ref) {
    return { ok: false, reason: "SUPABASE_PAT and SUPABASE_PROJECT_REF are not set" };
  }
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!response.ok) {
    const body = await response.text();
    return { ok: false, reason: `HTTP ${response.status}: ${body.slice(0, 300)}` };
  }
  return { ok: true, rows: await response.json() };
}

// A project with email confirmation on sends a confirmation mail on sign-up and
// returns no session, and the free tier rate-limits those mails. When a
// Management API token is available, create the throwaway user directly with a
// known password instead, then sign in through the normal auth endpoint.
async function createTestUser(label) {
  const email = `vexlap-verify-${label}-${stamp}@vexlap.com`;
  const password = `Vx-${stamp}-${label}-Aa1!`;
  const client = newClient();

  const insert = await managementSql(`
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
      '${email}', crypt('${password}', gen_salt('bf')), now(), now(), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Verify ${label}"}'::jsonb,
      '', '', '', ''
    ) returning id`);

  if (!insert.ok) {
    throw new Error(`creating test user ${label} failed. ${insert.reason}`);
  }

  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error(`sign-in failed for test user ${label}: ${error?.message ?? "no session"}`);
  }
  return { client, email, password, userId: data.user?.id };
}

async function main() {
  const a = await createTestUser("a");
  const b = await createTestUser("b");
  check("two test users signed in through the normal auth endpoint", Boolean(a.userId && b.userId));

  // ---------- school A ----------
  const { data: schoolA, error: schoolAError } = await a.client.rpc("create_school_with_owner", {
    p_name: "Test School A - delete me",
    p_slug: `test-school-a-${stamp}`,
    p_phone: "01000000000",
    p_address: "Cairo",
    p_full_name: "Verify A",
  });
  check("school A created through create_school_with_owner", !schoolAError && Boolean(schoolA), schoolAError?.message ?? "");

  const { data: classA, error: classAError } = await a.client
    .from("classes")
    .insert({ school_id: schoolA, name: "2/1", grade: "الصف الثاني", academic_year: "2026/2027" })
    .select("id")
    .single();
  check("class inserted in school A", !classAError && Boolean(classA), classAError?.message ?? "");

  const { data: studentsA, error: studentsAError } = await a.client
    .from("students")
    .insert([
      { school_id: schoolA, class_id: classA?.id, full_name: "طالب تجريبي ١", student_code: `A1-${stamp}`, guardian_phone: "01111111111" },
      { school_id: schoolA, class_id: classA?.id, full_name: "طالب تجريبي ٢", student_code: `A2-${stamp}`, guardian_phone: "01222222222" },
    ])
    .select("id");
  check("two students inserted in school A", !studentsAError && studentsA?.length === 2, studentsAError?.message ?? "");

  const today = new Date().toISOString().slice(0, 10);

  const { data: sessionA, error: sessionError } = await a.client.rpc("open_attendance_session", {
    p_class_id: classA?.id,
    p_date: today,
    p_period: "morning",
  });
  check("attendance session opened", !sessionError && Boolean(sessionA), sessionError?.message ?? "");

  const { data: marked, error: markError } = await a.client.rpc("mark_attendance_bulk", {
    p_session_id: sessionA,
    p_records: (studentsA ?? []).map((student, index) => ({
      student_id: student.id,
      status: index === 0 ? "present" : "absent",
      method: "manual",
    })),
  });
  check("two attendance records saved", !markError && Number(marked) === 2, markError?.message ?? "");

  const { data: summary, error: summaryError } = await a.client.rpc("session_summary", {
    p_school_id: schoolA,
    p_date: today,
  });
  const summaryRow = Array.isArray(summary) ? summary[0] : null;
  check(
    "session_summary reports 2 students, 1 present, 1 absent",
    !summaryError &&
      Number(summaryRow?.total_students) === 2 &&
      Number(summaryRow?.present) === 1 &&
      Number(summaryRow?.absent) === 1,
    summaryError?.message ?? JSON.stringify(summaryRow ?? {}),
  );

  // ---------- school B ----------
  const { data: schoolB, error: schoolBError } = await b.client.rpc("create_school_with_owner", {
    p_name: "Test School B - delete me",
    p_slug: `test-school-b-${stamp}`,
    p_phone: null,
    p_address: null,
    p_full_name: "Verify B",
  });
  check("school B created", !schoolBError && Boolean(schoolB), schoolBError?.message ?? "");

  const { data: bSchools } = await b.client.from("schools").select("id, name");
  check(
    "school B sees only its own school",
    (bSchools ?? []).length === 1 && bSchools?.[0]?.id === schoolB,
    `saw ${(bSchools ?? []).length} row(s)`,
  );

  const { data: bStudents } = await b.client.from("students").select("id");
  check("school B cannot read school A students", (bStudents ?? []).length === 0, `saw ${(bStudents ?? []).length} row(s)`);

  const { data: bFiltered } = await b.client.from("students").select("id").eq("school_id", schoolA);
  check(
    "school B cannot read school A students even with an explicit school_id filter",
    (bFiltered ?? []).length === 0,
    `saw ${(bFiltered ?? []).length} row(s)`,
  );

  const { error: bInsertError } = await b.client
    .from("students")
    .insert({ school_id: schoolA, full_name: "اختراق", student_code: `HACK-${stamp}` });
  check("school B cannot insert a student into school A", Boolean(bInsertError), bInsertError?.message ?? "insert was allowed");

  const { data: bRecords } = await b.client.from("attendance_records").select("id");
  check(
    "school B cannot read school A attendance records",
    (bRecords ?? []).length === 0,
    `saw ${(bRecords ?? []).length} row(s)`,
  );

  const { data: bSummary, error: bSummaryError } = await b.client.rpc("session_summary", {
    p_school_id: schoolA,
    p_date: today,
  });
  check(
    "session_summary refuses another school's data",
    Boolean(bSummaryError) || (bSummary ?? []).length === 0,
    bSummaryError?.message ?? `saw ${(bSummary ?? []).length} row(s)`,
  );

  // ---------- school A still sees its own data ----------
  const { data: aStudents } = await a.client.from("students").select("id");
  check("school A still reads its own two students", (aStudents ?? []).length === 2, `saw ${(aStudents ?? []).length} row(s)`);

  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  console.log(`test schools: A=${schoolA}, B=${schoolB}`);
  console.log(`test users: ${a.email}, ${b.email}`);
  console.log("to remove the test data later: delete from schools where name like 'Test School %'; delete from auth.users where email like 'vexlap-verify-%';");
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(`\nABORTED: ${error.message}`);
  process.exit(1);
});
