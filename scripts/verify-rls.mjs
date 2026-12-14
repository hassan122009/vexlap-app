// End-to-end check against a real Supabase project.
//
// Creates two throwaway users, a school for each, students and one attendance
// session for school A, then proves school B cannot read or write school A's
// rows. Test data is named "Test ... - delete me" so it is easy to spot.
//
//   SUPABASE_URL=https://xxx.supabase.co SUPABASE_ANON_KEY=eyJ... node scripts/verify-rls.mjs
//
// The anon key cannot run DDL: run supabase/schema.sql and
// supabase/0002_functions.sql first (SQL editor or psql).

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

// When the project requires email confirmation (mailer_autoconfirm is false),
// a sign-up returns no session. With a Management API token we can confirm the
// throwaway test user ourselves and sign in properly, which keeps the RLS test
// honest: every request still runs as that user with the browser-safe key.
async function confirmTestUser(email) {
  const pat = process.env.SUPABASE_PAT;
  const ref = process.env.SUPABASE_PROJECT_REF;
  if (!pat || !ref) return false;
  const query = `update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), confirmed_at = coalesce(confirmed_at, now()) where email = '${email.replace(/'/g, "''")}'`;
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  return response.ok;
}

async function signUpUser(label) {
  const client = newClient();
  const email = `vexlap-verify-${label}-${stamp}@example.com`;
  const password = `Vx-${stamp}-${label}-Aa1!`;
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: { data: { full_name: `Verify ${label}` } },
  });
  if (error) throw new Error(`signUp ${label}: ${error.message}`);
  if (data.session) {
    return { client, email, password, userId: data.user?.id, confirmed: false };
  }
  const confirmed = await confirmTestUser(email);
  if (!confirmed) {
    throw new Error(
      "EMAIL_CONFIRMATION_ON: sign-up returned no session and no SUPABASE_PAT/SUPABASE_PROJECT_REF was available to confirm the test user. Nothing was tested.",
    );
  }
  const { data: signIn, error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError || !signIn?.session) {
    throw new Error(`sign-in after confirming the test user failed: ${signInError?.message ?? "no session"}`);
  }
  return { client, email, password, userId: signIn.user?.id, confirmed: true };
}

async function main() {
  const a = await signUpUser("a");
  const b = await signUpUser("b");
  check("two test users signed in", Boolean(a.userId && b.userId));
  if (a.confirmed || b.confirmed) {
    console.log("note  email confirmation was on, so the throwaway test users were confirmed through the Management API");
  }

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

  const { data: sessionA, error: sessionError } = await a.client.rpc("open_attendance_session", {
    p_class_id: classA?.id,
    p_date: new Date().toISOString().slice(0, 10),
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
    p_date: new Date().toISOString().slice(0, 10),
  });
  const summaryRow = Array.isArray(summary) ? summary[0] : null;
  check(
    "session_summary reports 2 students, 1 present, 1 absent",
    !summaryError && Number(summaryRow?.total_students) === 2 && Number(summaryRow?.present) === 1 && Number(summaryRow?.absent) === 1,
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
  check("school B cannot read school A students even with an explicit school_id filter", (bFiltered ?? []).length === 0, `saw ${(bFiltered ?? []).length} row(s)`);

  const { error: bInsertError } = await b.client
    .from("students")
    .insert({ school_id: schoolA, full_name: "اختراق", student_code: `HACK-${stamp}` });
  check("school B cannot insert a student into school A", Boolean(bInsertError), bInsertError?.message ?? "insert was allowed");

  const { data: bRecords } = await b.client.from("attendance_records").select("id");
  check("school B cannot read school A attendance records", (bRecords ?? []).length === 0, `saw ${(bRecords ?? []).length} row(s)`);

  const { data: bSummary, error: bSummaryError } = await b.client.rpc("session_summary", {
    p_school_id: schoolA,
    p_date: new Date().toISOString().slice(0, 10),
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
  console.log(`test schools: ${schoolA} (A), ${schoolB} (B); users: ${a.email}, ${b.email}`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(`\nABORTED: ${error.message}`);
  process.exit(1);
});
