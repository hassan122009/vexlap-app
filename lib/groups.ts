import type { SupabaseClient } from "@supabase/supabase-js";

/** Egyptian school ladder, KG through technical secondary. */
export const SCHOOL_GRADES: string[] = [
  "KG1 - رياض أطفال ١",
  "KG2 - رياض أطفال ٢",
  "الصف الأول الابتدائي",
  "الصف الثاني الابتدائي",
  "الصف الثالث الابتدائي",
  "الصف الرابع الابتدائي",
  "الصف الخامس الابتدائي",
  "الصف السادس الابتدائي",
  "الصف الأول الإعدادي",
  "الصف الثاني الإعدادي",
  "الصف الثالث الإعدادي",
  "الصف الأول الثانوي",
  "الصف الثاني الثانوي",
  "الصف الثالث الثانوي",
  "الصف الأول الفني",
  "الصف الثاني الفني",
  "الصف الثالث الفني",
];

export type PaymentPlan = "monthly" | "per_session" | "prepaid" | "postpaid";

export const PLAN_LABELS: Record<PaymentPlan, string> = {
  monthly: "شهري",
  per_session: "بالحصة",
  prepaid: "باكدج مقدم",
  postpaid: "بعد كل حصص",
};

export interface GroupSummary {
  group_id: string;
  group_name: string;
  grade: string | null;
  subject: string | null;
  term: string | null;
  price: number;
  payment_plan: PaymentPlan;
  student_count: number;
  online: boolean;
  active: boolean;
}

export async function listGroups(supabase: SupabaseClient, schoolId: string): Promise<GroupSummary[]> {
  const { data, error } = await supabase.rpc("group_summary", { p_school_id: schoolId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    group_id: String(row.group_id),
    group_name: String(row.group_name ?? ""),
    grade: (row.grade as string | null) ?? null,
    subject: (row.subject as string | null) ?? null,
    term: (row.term as string | null) ?? null,
    price: Number(row.price ?? 0),
    payment_plan: ((row.payment_plan as PaymentPlan) ?? "monthly"),
    student_count: Number(row.student_count ?? 0),
    online: Boolean(row.online),
    active: row.active !== false,
  }));
}

export async function createGroup(
  supabase: SupabaseClient,
  input: {
    schoolId: string;
    name: string;
    subject: string | null;
    grade: string | null;
    term: string | null;
    price: number;
    paymentPlan: PaymentPlan;
    online: boolean;
    academicYear: string;
  },
): Promise<void> {
  const { error } = await supabase.from("classes").insert({
    school_id: input.schoolId,
    name: input.name,
    subject: input.subject,
    grade: input.grade,
    term: input.term,
    price: input.price,
    price_per_session: input.price,
    payment_plan: input.paymentPlan,
    is_online: input.online,
    academic_year: input.academicYear,
  });
  if (error) throw new Error(error.message);
}

export interface DaySession {
  id: string;
  starts_at: string;
  ends_at: string | null;
  status: string;
  group_name: string;
  price: number;
  class_id: string | null;
  /** Active students in the class, counted from the same table the attendance roster reads. */
  student_count: number;
}

export async function listSessionsForDay(
  supabase: SupabaseClient,
  schoolId: string,
  day: string,
): Promise<DaySession[]> {
  const start = new Date(`${day}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const { data, error } = await supabase
    .from("sessions")
    .select("id, starts_at, ends_at, status, classes(id, name)")
    .eq("school_id", schoolId)
    .gte("starts_at", start.toISOString())
    .lt("starts_at", end.toISOString())
    .order("starts_at", { ascending: true });
  if (error) throw new Error(error.message);
  const sessions = ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const joined = row.classes as { id?: string; name?: string } | { id?: string; name?: string }[] | null;
    const cls = Array.isArray(joined) ? joined[0] : joined;
    return {
      id: String(row.id),
      starts_at: String(row.starts_at),
      ends_at: (row.ends_at as string | null) ?? null,
      status: String(row.status ?? "upcoming"),
      group_name: cls?.name ?? "مجموعة",
      price: 0,
      class_id: cls?.id ?? null,
      student_count: 0,
    };
  });

  const classIds = [...new Set(sessions.map((session) => session.class_id).filter((id): id is string => Boolean(id)))];
  if (classIds.length > 0) {
    const { data: studentRows } = await supabase
      .from("students")
      .select("class_id")
      .eq("school_id", schoolId)
      .eq("active", true)
      .in("class_id", classIds);
    const counts = new Map<string, number>();
    for (const row of (studentRows ?? []) as { class_id: string | null }[]) {
      if (!row.class_id) continue;
      counts.set(row.class_id, (counts.get(row.class_id) ?? 0) + 1);
    }
    for (const session of sessions) {
      if (session.class_id) session.student_count = counts.get(session.class_id) ?? 0;
    }
  }
  return sessions;
}

export interface BalanceRow {
  enrolment_id: string;
  student_id: string;
  student_name: string;
  group_name: string;
  charged: number;
  paid: number;
  balance: number;
  student_code: string;
  student_active: boolean;
  group_active: boolean;
  /** what is still owed once each month's charges are matched to that month's payments */
  period_due: number;
  /** every enrolment of this child, so a moved student keeps one balance and one statement */
  enrolment_ids: string[];
}

export async function listBalances(supabase: SupabaseClient, schoolId: string): Promise<BalanceRow[]> {
  const { data, error } = await supabase.rpc("school_balances", { p_school_id: schoolId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    enrolment_id: String(row.enrolment_id),
    student_id: String(row.student_id),
    student_name: String(row.student_name ?? ""),
    group_name: String(row.group_name ?? ""),
    charged: Number(row.charged ?? 0),
    paid: Number(row.paid ?? 0),
    student_code: String(row.student_code ?? ""),
    student_active: row.student_active !== false,
    group_active: row.group_active !== false,
    balance: Number(row.balance ?? 0),
    period_due: Number(row.period_due ?? 0),
    enrolment_ids: ((row.enrolment_ids ?? []) as string[]).map(String),
  }));
}

const CURRENCY_SYMBOL: Record<string, string> = {
  EGP: "ج.م",
  SAR: "ر.س",
  AED: "د.إ",
  USD: "$",
};

let ACTIVE_CURRENCY = "EGP";

/** The org's currency, set once by useSchool so every screen prints the same money. */
export function setActiveCurrency(code: string | null | undefined): void {
  ACTIVE_CURRENCY = code && CURRENCY_SYMBOL[code] ? code : "EGP";
}

export function activeCurrency(): string {
  return ACTIVE_CURRENCY;
}

export function egp(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded.toLocaleString("en-EG", { maximumFractionDigits: 2 })} ${CURRENCY_SYMBOL[ACTIVE_CURRENCY] ?? "ج.م"}`;
}
