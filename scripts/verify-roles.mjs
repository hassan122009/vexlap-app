// Role and logic checks against the live project, signed in as a real user.
const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.TEST_EMAIL;
const PASSWORD = process.env.TEST_PASSWORD;
const SCHOOL = process.env.TEST_SCHOOL;
const CLASS = process.env.TEST_CLASS;

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (ok) pass += 1;
  else fail += 1;
};

const signIn = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const session = await signIn.json();
if (!session.access_token) {
  console.log("could not sign in:", session);
  process.exit(1);
}
const auth = { apikey: KEY, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };

const rpc = async (name, body) => {
  const res = await fetch(`${URL}/rest/v1/rpc/${name}`, { method: "POST", headers: auth, body: JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { ok: res.ok, status: res.status, body: json };
};
const rest = async (path, init = {}) => {
  const res = await fetch(`${URL}/rest/v1/${path}`, { ...init, headers: { ...auth, ...(init.headers ?? {}) } });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { ok: res.ok, status: res.status, body: json };
};

// 1. assistant without the finance permission sees no money
const balances = await rpc("school_balances", { p_school_id: SCHOOL });
check("assistant gets no balances", balances.ok && Array.isArray(balances.body) && balances.body.length === 0,
  `rows ${Array.isArray(balances.body) ? balances.body.length : "?"}`);

// 2. assistant cannot write an expense
const expense = await rest("expenses", {
  method: "POST",
  headers: { Prefer: "return=representation" },
  body: JSON.stringify({ school_id: SCHOOL, amount: 10, note: "role check" }),
});
check("assistant cannot add an expense", !expense.ok, `status ${expense.status}`);

// 3. assistant can take attendance
const today = new Date().toISOString().slice(0, 10);
const opened = await rpc("open_attendance_session", { p_class_id: CLASS, p_date: today, p_period: "morning" });
check("assistant can open a session", opened.ok && typeof opened.body === "string", `status ${opened.status}`);

// 4. a session in the future is refused
const future = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
const futureOpen = await rpc("open_attendance_session", { p_class_id: CLASS, p_date: future, p_period: "morning" });
check("future session refused", !futureOpen.ok, `status ${futureOpen.status}`);

// 5. marking a student who is not in this group is refused
let outsider = await rest("students?select=id&class_id=not.eq." + CLASS + "&limit=1");
let outsiderId = outsider.body?.[0]?.id;
if (!outsiderId) {
  const newClass = await rest("classes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ school_id: SCHOOL, name: "فصل اختبار الصلاحيات", academic_year: "2026/2027" }),
  });
  const classId = newClass.body?.[0]?.id;
  if (classId) {
    const made = await rest("students", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ school_id: SCHOOL, class_id: classId, full_name: "طالب فصل تاني", student_code: "OUT-" + Date.now() }),
    });
    outsiderId = made.body?.[0]?.id;
  }
}
if (outsiderId && opened.body) {
  const marked = await rpc("mark_attendance_bulk", {
    p_session_id: opened.body,
    p_records: [{ student_id: outsiderId, status: "present", method: "manual" }],
  });
  check("cannot mark a student from another group", !marked.ok, `status ${marked.status}`);
} else {
  check("cannot mark a student from another group", false, "no outsider student to test with");
}

// 6. session generation is idempotent and lands on Cairo time
const slots = await rest(`group_slots?group_id=eq.${CLASS}&select=id,weekday,starts_at`);
if (!slots.body?.length) {
  const created = await rest("group_slots", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ school_id: SCHOOL, group_id: CLASS, weekday: 1, starts_at: "16:00", ends_at: "17:30" }),
  });
  check("assistant can add a slot", created.ok, `status ${created.status}`);
} else {
  check("assistant can add a slot", true, "slot already present");
}
const first = await rpc("generate_sessions", { p_group_id: CLASS, p_weeks: 2 });
const second = await rpc("generate_sessions", { p_group_id: CLASS, p_weeks: 2 });
check("generation runs", first.ok, `made ${first.body}`);
check("generation is idempotent", second.ok && Number(second.body) === 0, `second run made ${second.body}`);

const made = await rest(`sessions?group_id=eq.${CLASS}&from_timetable=is.true&select=starts_at&order=starts_at&limit=1`);
const startsAt = made.body?.[0]?.starts_at;
const cairoHour = startsAt
  ? new Date(startsAt).toLocaleString("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" })
  : "";
check("generated session is on Cairo time", cairoHour === "16:00", `stored ${startsAt} = ${cairoHour} Cairo`);

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail === 0 ? 0 : 1);
