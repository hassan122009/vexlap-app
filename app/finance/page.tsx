"use client";

import { playSound } from "@/lib/sound";
import { useEffect, useMemo, useRef, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Avatar, EmptyState, Field, Notice, SearchField, Spinner, ghostButton, inputClass, primaryButton, PageSkeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { termsFor } from "@/lib/org";
import { arabicError } from "@/lib/errors";
import { egp, listBalances, type BalanceRow } from "@/lib/groups";
import { canManage } from "@/lib/permissions";
import { arabicCount, studentsCount } from "@/lib/format";
import { formatArabicDate, toLatinDigits, waNumber } from "@/lib/format";

const MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

type Chip = "all" | "due" | "paid" | "extra";

export default function FinancePage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const isSchool = t.orgType === "school";
  const [rows, setRows] = useState<BalanceRow[]>([]);

  const owing = useMemo(() => {
    const owingRows = rows.filter((row) => row.period_due > 0);
    return { count: owingRows.length, total: owingRows.reduce((sum, row) => sum + row.period_due, 0) };
  }, [rows]);
  const [expenses, setExpenses] = useState(0);
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [chip, setChip] = useState<Chip>(() => {
    if (typeof window === "undefined") return "all";
    return new URLSearchParams(window.location.search).get("chip") === "due" ? "due" : "all";
  });
  const [phones, setPhones] = useState<Record<string, string | null>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [paying, setPaying] = useState<BalanceRow | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payNote, setPayNote] = useState("");
  const [payPeriod, setPayPeriod] = useState("");
  const [historyFor, setHistoryFor] = useState<BalanceRow | null>(null);
  const [history, setHistory] = useState<
    { id: string; receipt_no: string | null; amount: number; method: string; paid_at: string; cancelled: boolean }[]
  >([]);
  const [ledgerFor, setLedgerFor] = useState<BalanceRow | null>(null);
  const [rowMenu, setRowMenu] = useState<BalanceRow | null>(null);
  const [ledger, setLedger] = useState<
    {
      key: string;
      kind: "charge" | "payment";
      label: string;
      amount: number;
      date: string;
      running: number;
      voided?: boolean;
      reason?: string | null;
    }[]
  >([]);
  const [receipt, setReceipt] = useState<
    {
      no: string;
      name: string;
      group: string;
      amount: number;
      method: string;
      date: string;
      code?: string;
      remaining?: number;
      period?: string;
      periodRemaining?: number;
      overallRemaining?: number;
      nextDuePeriod?: string;
      nextDueAmount?: number;
    } | null
  >(null);

  const [reloadKey, setReloadKey] = useState(0);
  const [monthCharged, setMonthCharged] = useState(0);
  const [monthPaid, setMonthPaid] = useState(0);
  const [sessionsThisMonth, setSessionsThisMonth] = useState(0);
  const [chargeCountThisMonth, setChargeCountThisMonth] = useState(0);
  const [lateJoins, setLateJoins] = useState<
    { charge_id: string; student_name: string; group_name: string; amount: number; joined_at: string }[]
  >([]);
  const [lateEdit, setLateEdit] = useState<{ id: string; amount: string } | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    supabase
      .from("students")
      .select("id, guardian_phone")
      .eq("school_id", school.schoolId)
      .then(({ data }) => {
        const map: Record<string, string | null> = {};
        for (const row of (data ?? []) as { id: string; guardian_phone: string | null }[]) {
          map[row.id] = row.guardian_phone;
        }
        setPhones(map);
      });
  }, [school.schoolId]);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    const year = new Date().getFullYear();
    const monthStart = new Date(year, month, 1).toISOString().slice(0, 10);
    const monthEnd = new Date(year, month + 1, 1).toISOString().slice(0, 10);
    const period = `${year}-${String(month + 1).padStart(2, "0")}`;
    supabase
      .rpc("late_join_charges", { p_school_id: school.schoolId, p_period: period })
      .then(({ data }) => {
        setLateJoins(
          ((data ?? []) as { charge_id: string; student_name: string; group_name: string; amount: number | string; joined_at: string }[]).map(
            (row) => ({ ...row, amount: Number(row.amount ?? 0) }),
          ),
        );
      });
    supabase
      .from("attendance_sessions")
      .select("id", { count: "exact", head: true })
      .eq("school_id", school.schoolId)
      .gte("session_date", monthStart)
      .lt("session_date", monthEnd)
      .then(({ count }) => setSessionsThisMonth(Number(count ?? 0)));
    Promise.all([
      listBalances(supabase, school.schoolId),
      supabase
        .from("charges")
        .select("amount")
        .eq("school_id", school.schoolId)
        .eq("period", period),
      supabase
        .from("payments")
        .select("amount, period, paid_at")
        .eq("school_id", school.schoolId)
        .is("cancelled_at", null)
        .or(`period.eq.${period},and(period.is.null,paid_at.gte.${monthStart},paid_at.lt.${monthEnd})`),
      supabase
        .from("expenses")
        .select("amount, spent_at")
        .eq("school_id", school.schoolId)
        .gte("spent_at", monthStart)
        .lt("spent_at", monthEnd),
    ])
      .then(([balances, monthChargeRows, monthPaymentRows, expenseRows]) => {
        setRows(balances);
        setMonthCharged(
          ((monthChargeRows.data ?? []) as { amount: number | string }[]).reduce((sum, row) => sum + Number(row.amount ?? 0), 0),
        );
        setChargeCountThisMonth((monthChargeRows.data ?? []).length);
        setMonthPaid(
          ((monthPaymentRows.data ?? []) as { amount: number | string }[]).reduce((sum, row) => sum + Number(row.amount ?? 0), 0),
        );
        const total = ((expenseRows.data ?? []) as { amount: number | string }[]).reduce(
          (sum, row) => sum + Number(row.amount ?? 0),
          0,
        );
        setExpenses(total);
        setError(expenseRows.error?.message ?? null);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [school.schoolId, month, reloadKey]);

  const totals = useMemo(() => {
    const charged = rows.reduce((sum, row) => sum + row.charged, 0);
    const paid = rows.reduce((sum, row) => sum + row.paid, 0);
    const due = rows.reduce((sum, row) => sum + row.period_due, 0);
    const credit = rows.reduce((sum, row) => sum + Math.max(-row.balance, 0), 0);
    return { charged, paid, due, credit };
  }, [rows]);

  function reminderHref(row: BalanceRow): string | null {
    const phone = waNumber(phones[row.student_id]);
    if (!phone) return null;
    const groupPhrase = row.group_name.trim().startsWith(t.unit) ? row.group_name.trim() : `${t.unitTo} ${row.group_name}`;
    const text = `السلام عليكم، مع حضرتك ${school.schoolName ?? ""}. متبقي على ${row.student_name} ${egp(row.period_due > 0 ? row.period_due : row.balance)} ${groupPhrase} عن شهر ${MONTHS[month]}. لو تحب نبعت تفاصيل الحساب أو تحدد ميعاد، أنا تحت أمرك.`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }

  const visible = useMemo(() => {
    const term = search.trim();
    return rows.filter((row) => {
      if (term && !row.student_name.includes(term)) return false;
      if (chip === "due") return row.period_due > 0;
      if (chip === "paid") return row.period_due <= 0 && row.balance <= 0;
      if (chip === "extra") return row.charged > row.paid && row.paid > 0;
      return true;
    });
  }, [rows, chip, search]);

  async function cancelPayment(item: { id: string; receipt_no: string | null; amount: number }) {
    const supabase = getSupabase();
    if (!supabase || !historyFor) return;
    const before = historyFor.balance;
    const after = before + item.amount;
    const ok = window.confirm(
      `هتلغي الدفعة #${item.receipt_no ?? "—"} بمبلغ ${egp(item.amount)}؟\nالرصيد هيتغير من ${egp(before)} لـ ${egp(after)}.`,
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("cancel_payment", {
      p_payment_id: item.id,
      p_reason: "إلغاء من شاشة المالية",
    });
    setBusy(false);
    if (rpcError) {
      setError(arabicError(rpcError.message));
      return;
    }
    const row = ((data ?? []) as { balance_after?: number }[])[0];
    setMessage(`اتلغت الدفعة. الرصيد بقى ${egp(Number(row?.balance_after ?? after))}.`);
    setHistoryFor(null);
    setReloadKey((value) => value + 1);
  }

  async function openLedger(row: BalanceRow) {
    const supabase = getSupabase();
    if (!supabase) return;
    setLedgerFor(row);
    setLedger([]);
    const [charges, payments] = await Promise.all([
      supabase
        .from("charges")
        .select("id, kind, amount, period, note, created_at")
        .in("enrolment_id", row.enrolment_ids.length > 0 ? row.enrolment_ids : [row.enrolment_id])
        .order("created_at", { ascending: true }),
      supabase
        .from("payments")
        .select("id, amount, method, receipt_no, paid_at, cancelled_at, cancel_reason")
        .in("enrolment_id", row.enrolment_ids.length > 0 ? row.enrolment_ids : [row.enrolment_id])
        .order("paid_at", { ascending: true }),
    ]);
    if (charges.error || payments.error) {
      setError((charges.error ?? payments.error)?.message ?? null);
      return;
    }
    const CHARGES: Record<string, string> = {
      lesson: "حصة",
      book: "كتاب",
      notes: "مذكرات",
      exam: "امتحان",
      other: "أخرى",
    };
    const rows: {
      key: string;
      kind: "charge" | "payment";
      label: string;
      amount: number;
      date: string;
      /** a cancelled payment stays on the ledger as a struck-through line */
      voided?: boolean;
      reason?: string | null;
    }[] = [];
    for (const item of (charges.data ?? []) as { id: string; kind: string; amount: number | string; period: string | null; note: string | null; created_at: string }[]) {
      const note = (item.note ?? "").trim();
      const base = note || CHARGES[item.kind] || item.kind;
      rows.push({
        key: `c-${item.id}`,
        kind: "charge",
        label: `${base}${item.period && !base.includes(item.period) ? ` · ${item.period}` : ""}`,
        amount: Number(item.amount ?? 0),
        date: item.created_at,
      });
    }
    for (const item of (payments.data ?? []) as {
      id: string;
      amount: number | string;
      method: string;
      receipt_no: string | null;
      paid_at: string;
      cancelled_at: string | null;
      cancel_reason: string | null;
    }[]) {
      rows.push({
        key: `p-${item.id}`,
        kind: "payment",
        label: `دفعة · ${METHOD_LABELS[item.method] ?? item.method}${item.receipt_no ? ` · #${item.receipt_no}` : ""}`,
        amount: Number(item.amount ?? 0),
        date: item.paid_at,
        voided: Boolean(item.cancelled_at),
        reason: item.cancel_reason,
      });
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    setLedger(
      rows.map((row) => {
        if (!row.voided) running += row.kind === "charge" ? row.amount : -row.amount;
        return { ...row, running };
      }),
    );
  }

  async function openHistory(row: BalanceRow) {
    const supabase = getSupabase();
    if (!supabase) return;
    setHistoryFor(row);
    setHistory([]);
    const { data, error: readError } = await supabase
      .from("payments")
      .select("id, receipt_no, amount, method, paid_at, cancelled_at")
      .in("enrolment_id", row.enrolment_ids.length > 0 ? row.enrolment_ids : [row.enrolment_id])
      .order("paid_at", { ascending: false });
    if (readError) {
      setError(readError.message);
      return;
    }
    setHistory(
      ((data ?? []) as { id: string; receipt_no: string | null; amount: number | string; method: string; paid_at: string; cancelled_at: string | null }[]).map(
        (item) => ({
          id: item.id,
          receipt_no: item.receipt_no,
          amount: Number(item.amount ?? 0),
          method: item.method,
          paid_at: item.paid_at,
          cancelled: item.cancelled_at !== null,
        }),
      ),
    );
  }

  /** The six months a payment can be booked against, newest first: "2026-12". */
  function recentPeriods(): string[] {
    const list: string[] = [];
    const now = new Date();
    for (let index = 0; index < 6; index += 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
      list.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
    }
    return list;
  }

  function monthPeriod(): string {
    const year = new Date().getFullYear();
    return `${year}-${String(month + 1).padStart(2, "0")}`;
  }

  function periodLabel(period: string): string {
    const [year, month] = period.split("-").map((part) => Number(part));
    return `${MONTHS[(month ?? 1) - 1] ?? ""} ${year}`;
  }

  async function recordPayment(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !paying) return;
    const amount = Number(payAmount);
    if (!amount || amount <= 0) {
      setError("اكتب مبلغ أكبر من صفر.");
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: insertError } = await supabase
      .from("payments")
      .insert({
        school_id: school.schoolId,
        enrolment_id: paying.enrolment_id,
        amount,
        method: payMethod,
        note: payNote.trim() || null,
        period: payPeriod || null,
      })
      .select("receipt_no, amount, paid_at")
      .single();
    setBusy(false);
    if (insertError) {
      setError(arabicError(insertError.message));
      return;
    }
    const saved = data as { receipt_no?: string; amount?: number; paid_at?: string };
    // The verdict belongs to the month the money was booked to, not to the year's net.
    const booked = payPeriod || monthPeriod();
    const [{ data: chargeRows }, { data: payRows }] = await Promise.all([
      supabase
        .from("charges")
        .select("amount, period")
        .in("enrolment_id", paying.enrolment_ids.length > 0 ? paying.enrolment_ids : [paying.enrolment_id]),
      supabase
        .from("payments")
        .select("amount, period")
        .in("enrolment_id", paying.enrolment_ids.length > 0 ? paying.enrolment_ids : [paying.enrolment_id])
        .is("cancelled_at", null),
    ]);
    const perPeriod = new Map<string, { charged: number; paid: number }>();
    const bucket = (key: string) => {
      const current = perPeriod.get(key) ?? { charged: 0, paid: 0 };
      perPeriod.set(key, current);
      return current;
    };
    for (const row of (chargeRows ?? []) as { amount: number | string; period: string | null }[]) {
      bucket(row.period ?? "").charged += Number(row.amount ?? 0);
    }
    for (const row of (payRows ?? []) as { amount: number | string; period: string | null }[]) {
      bucket(row.period ?? "").paid += Number(row.amount ?? 0);
    }
    const bookedBucket = perPeriod.get(booked) ?? { charged: 0, paid: 0 };
    let overallRemaining = 0;
    for (const value of perPeriod.values()) overallRemaining += Math.max(value.charged - value.paid, 0);
    // the first month still short, so a receipt can name it instead of saying "شهور تانية"
    let nextDuePeriod: string | undefined;
    let nextDueAmount = 0;
    for (const [period, value] of [...perPeriod.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (!period) continue;
      const remaining = value.charged - value.paid;
      if (remaining > 0.001) {
        nextDuePeriod = period;
        nextDueAmount = remaining;
        break;
      }
    }
    setReceipt({
      no: saved.receipt_no ?? "—",
      name: paying.student_name,
      group: paying.group_name,
      amount: Number(saved.amount ?? amount),
      method: payMethod,
      date: saved.paid_at ?? new Date().toISOString(),
      code: paying.student_code,
      remaining: paying.balance - amount,
      period: booked,
      periodRemaining: bookedBucket.charged - bookedBucket.paid,
      overallRemaining,
      nextDuePeriod,
      nextDueAmount,
    });
    const over = amount - paying.balance;
    if (over > 0.001) {
    playSound("tick");
      setMessage(`اتسجلت الدفعة. ${egp(over)} زيادة عن المتبقي، محفوظة رصيد دائن للطالب.`);
    }
    setPaying(null);
    setPayAmount("");
    setPayNote("");
    setPayPeriod("");
    setReloadKey((value) => value + 1);
  }

  function exportBalances() {
    const header = ["الاسم", "الكود", t.unitColumn, "المطلوب", "المدفوع", "المتبقي", "الحالة"];
    const lines = [header.join(",")];
    for (const row of visible) {
      lines.push(
        [
          `"${row.student_name.replace(/"/g, '""')}"`,
          row.student_code,
          `"${row.group_name.replace(/"/g, '""')}"`,
          row.charged,
          row.paid,
          row.balance,
          row.student_active === false ? "موقوف" : "نشط",
        ].join(","),
      );
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `المالية-${MONTHS[month]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const METHOD_LABELS: Record<string, string> = {
    cash: "كاش",
    card: "كارت",
    transfer: "تحويل",
    wallet: "محفظة",
    other: "أخرى",
  };

  if (receipt) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <div className="rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <div className="text-xs text-muted">إيصال</div>
            <div className="text-xs font-bold text-fg" dir="ltr">
              #{receipt.no}
            </div>
          </div>
          <div className="mt-4 text-center">
            <div className="text-[11px] text-muted">المبلغ</div>
            <div className="text-3xl font-extrabold text-success" dir="ltr">{egp(receipt.amount)}</div>
          </div>
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">الطالب</span>
              <span className="font-bold text-fg">{receipt.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">{t.unitColumn}</span>
              <span className="text-fg">{receipt.group}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">طريقة الدفع</span>
              <span className="text-fg">{METHOD_LABELS[receipt.method] ?? receipt.method}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">التاريخ</span>
              <span className="text-fg">{formatArabicDate(receipt.date.slice(0, 10))}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">كود الطالب</span>
              <span className="font-bold text-fg" dir="ltr">{receipt.code || "—"}</span>
            </div>
            {typeof receipt.periodRemaining === "number" ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted">{`الباقي على ${periodLabel(receipt.period ?? monthPeriod())}`}</span>
                  <span className={`font-bold ${receipt.periodRemaining > 0 ? "text-danger" : "text-success"}`} dir="ltr">
                    {receipt.periodRemaining > 0 ? egp(receipt.periodRemaining) : "خلاص سدد"}
                  </span>
                </div>
                {receipt.periodRemaining <= 0 && (receipt.overallRemaining ?? 0) > 0.001 ? (
                  <div className="flex justify-between">
                    <span className="text-muted">
                      {receipt.nextDuePeriod && receipt.nextDuePeriod !== receipt.period
                        ? `لسه على ${periodLabel(receipt.nextDuePeriod)}`
                        : "لسه على الطالب في شهور تانية"}
                    </span>
                    <span className="font-bold text-danger" dir="ltr">
                      {egp(receipt.nextDueAmount && receipt.nextDueAmount > 0 ? receipt.nextDueAmount : (receipt.overallRemaining ?? 0))}
                    </span>
                  </div>
                ) : null}
                {receipt.periodRemaining < -0.001 ? (
                  <div className="flex justify-between">
                    <span className="text-muted">{`دفعت زيادة في ${periodLabel(receipt.period ?? monthPeriod())}`}</span>
                    <span className="font-bold text-success" dir="ltr">
                      {egp(-receipt.periodRemaining)}
                    </span>
                  </div>
                ) : null}
              </>
            ) : null}
            <div className="flex justify-between">
              <span className="text-muted">المؤسسة</span>
              <span className="text-fg">{school.schoolName ?? "—"}</span>
            </div>
          </div>
          <div className="mt-8 flex flex-col gap-3 text-[11px] text-muted sm:flex-row sm:items-end sm:justify-between">
            <div className="border-t border-dashed border-line pt-1">توقيع المستلم</div>
            <div className="border-t border-dashed border-line pt-1">توقيع ولي الأمر</div>
          </div>
          <div className="mt-5 flex gap-2 print:hidden">
            <button type="button" className={`${primaryButton} flex-1`} onClick={() => window.print()}>
              طباعة
            </button>
            <button type="button" className={ghostButton} onClick={() => setReceipt(null)}>
              تم
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  if (school.loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <PageSkeleton />
      </AppShell>
    );
  }
  if (school.permissions?.finance === false && school.role !== "owner" && school.role !== "admin") {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <Notice tone="warn">
          <span className="font-bold">مش عندك صلاحية المالية.</span> الحساب ده مش مسموح له يشوف فلوس المؤسسة. لو محتاجها، المالك أو الأدمن يقدر يفعّلها من شاشة الفريق.
        </Notice>
      </AppShell>
    );
  }
  if (school.problem) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <SetupNotice problem={school.problem} onRetry={school.retry} />
      </AppShell>
    );
  }

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <div className="flex items-center justify-between rounded-2xl border border-line/60 bg-surface px-3 py-2">
        <button
          type="button"
          aria-label="الشهر السابق"
          onClick={() => setMonth((value) => (value + 11) % 12)}
          className="flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-surface-2"
        >
          <Icon name="chevronRight" className="h-4 w-4" />
        </button>
        <div className="text-center">
          <div className="text-sm font-bold text-fg">
            {MONTHS[month]} {new Date().getFullYear()}
          </div>
          <div className="text-[10px] text-muted">
            مستحقات {MONTHS[month]} · التحصيل والمستحقات إجمالي كل الفترات
          </div>
        </div>
        <button
          type="button"
          aria-label="الشهر التالي"
          onClick={() => setMonth((value) => (value + 1) % 12)}
          className="flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-surface-2"
        >
          <Icon name="chevronLeft" className="h-4 w-4" />
        </button>
      </div>

      {sessionsThisMonth > 0 && chargeCountThisMonth === 0 && !loading ? (
        <div className="mt-3 rounded-2xl border border-warn/40 bg-warn-soft px-3 py-2 text-[12px] font-bold leading-relaxed text-fg">
          في {arabicCount(sessionsThisMonth, "حصة واحدة مسجلة", "حصتين مسجلين", "حصص مسجلة", "حصة مسجلة")} في {MONTHS[month]} ولسه مستحقاتها ما اتولدتش. المستحقات مش بتتولد لوحدها، اضغط الزرار اللي تحت عشان تتحسب على الطلبة.
        </div>
      ) : null}

      <div className="mt-3">
        <button
          type="button"
          className={`${ghostButton} w-full`}
          disabled={busy}
          onClick={async () => {
            const supabase = getSupabase();
            if (!supabase || !school.schoolId) return;
            setBusy(true);
            setMessage(null);
            setError(null);
            const year = new Date().getFullYear();
            const period = `${year}-${String(month + 1).padStart(2, "0")}`;
            const from = new Date(year, month, 1).toISOString().slice(0, 10);
            const to = new Date(year, month + 1, 0).toISOString().slice(0, 10);
            const { data, error: rpcError } = await supabase.rpc("run_charges", {
              p_school_id: school.schoolId,
              p_from: from,
              p_to: to,
              p_period: period,
            });
            setBusy(false);
            if (rpcError) {
              setError(arabicError(rpcError.message));
              return;
            }
            const made = Number(data ?? 0);
            setMessage(
              made === 0
                ? `مفيش مستحقات جديدة لشهر ${MONTHS[month]}.`
                : made === 1
                  ? `اتولد مستحق واحد لشهر ${MONTHS[month]}.`
                  : made === 2
                    ? `اتولد مستحقين لشهر ${MONTHS[month]}.`
                    : `اتولدت ${made} مستحقات لشهر ${MONTHS[month]}.`,
            );
            setReloadKey((value) => value + 1);
          }}
        >
          {busy ? "..." : isSchool ? `توليد مستحقات حصص ${MONTHS[month]}` : `توليد اشتراكات ${MONTHS[month]}`}
        </button>
      </div>

      {message ? (
        <div className="mt-2">
          <Notice tone="success">{message}</Notice>
        </div>
      ) : null}
      {error ? (
        <div className="mt-2">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      <div className="mt-3 rounded-[22px] border border-line/70 bg-gradient-to-br from-surface-2 to-surface p-4">
        <div className="text-[11px] text-muted">تم التحصيل (إجمالي)</div>
        <div className="mt-1 text-2xl font-extrabold text-success">{egp(totals.paid)}</div>
        <div className="mt-2 flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2">
          <span className="text-[11px] font-bold text-muted">الصافي</span>
          <span className={`text-sm font-extrabold ${totals.due - totals.credit - expenses >= 0 ? "text-danger" : "text-success"}`} dir="ltr">
            {egp(Math.abs(totals.due - totals.credit - expenses))}
          </span>
        </div>
        <div className="mt-1 text-[10px] text-muted">
          {totals.due - totals.credit - expenses >= 0 ? `المتبقي على الطلبة للمدرسة بعد خصم المصاريف` : "مدفوع زيادة من الطلبة بعد المصاريف"}
        </div>
        {totals.credit > 0 ? (
          <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2 py-1 text-[11px] font-bold text-success">
            رصيد دائن عند الطلبة {egp(totals.credit)} · مدفوع زيادة، بيتخصم من المستحقات الجاية
          </div>
        ) : null}
        <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2">
          <div className="text-[11px] font-bold text-muted">مستحقات {MONTHS[month]}</div>
          <div className="mt-1 flex items-center justify-between text-[11px]">
            <span className="text-fg">
              المطلوب هذا الشهر <span className="font-extrabold">{egp(monthCharged)}</span>
            </span>
            <span className="text-success">
              اتحصل <span className="font-extrabold">{egp(monthPaid)}</span>
            </span>
          </div>
        </div>
        {lateJoins.length > 0 ? (
          <div className="mt-3 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2">
            <div className="text-[11px] font-bold text-warn">
              {studentsCount(lateJoins.length)} {lateJoins.length === 1 ? "اشترك" : "اشتركوا"} بعد أول {MONTHS[month]} ومستحق {lateJoins.length === 1 ? "عليه" : "عليهم"} شهر كامل
            </div>
            <ul className="mt-1 space-y-1">
              {lateJoins.map((row) => (
                <li key={row.charge_id} className="flex items-start justify-between gap-2 text-[11px] text-fg">
                  <span className="min-w-0 leading-tight">
                    <span className="block break-words">
                      {row.student_name} · {row.group_name}
                    </span>
                    <span className="block text-[10px] text-muted">من {formatArabicDate(row.joined_at)}</span>
                  </span>
                  {lateEdit && lateEdit.id === row.charge_id ? (
                    <span className="flex shrink-0 items-center gap-1">
                      <input
                        className={`${inputClass} w-16 px-1 py-0.5 text-[11px]`}
                        dir="ltr"
                        value={lateEdit.amount}
                        onChange={(event) => setLateEdit({ id: row.charge_id, amount: toLatinDigits(event.target.value) })}
                      />
                      <button
                        type="button"
                        className="font-bold text-link"
                        onClick={async () => {
                          const supabase = getSupabase();
                          if (!supabase) return;
                          const { error: rpcError } = await supabase.rpc("adjust_charge", {
                            p_charge_id: row.charge_id,
                            p_amount: Number(lateEdit.amount) || 0,
                          });
                          if (rpcError) {
                            setError(arabicError(rpcError.message));
                            return;
                          }
                          setLateEdit(null);
                          setMessage("اتظبط مبلغ المستحق.");
                          setReloadKey((value) => value + 1);
                        }}
                      >
                        احفظ
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="shrink-0 font-bold text-link"
                      onClick={() => setLateEdit({ id: row.charge_id, amount: String(row.amount) })}
                    >
                      {egp(row.amount)} · عدّل
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-3 divide-x divide-line/60 text-center">
          <div>
            <div className="text-sm font-extrabold text-fg">{egp(totals.charged)}</div>
            <div className="text-[10px] text-muted">المطلوب</div>
          </div>
          <div>
            <div className="text-sm font-extrabold text-success">{egp(totals.paid)}</div>
            <div className="text-[10px] text-muted">اتحصل</div>
          </div>
          <div>
            <div className="text-sm font-extrabold text-danger">{egp(Math.max(0, totals.charged - totals.paid))}</div>
            <div className="text-[10px] text-muted">الباقي</div>
          </div>
        </div>
        <div className="mt-2 text-center text-[10px] text-muted">
          المطلوب ناقص اللي اتحصل. مصاريف {t.orgDef} {egp(expenses)}، والصافي بعدها {egp(Math.abs(totals.due - totals.credit - expenses))}.
        </div>
      </div>

      {/* one control, four equal segments: a row of loose pills reads as four
          separate filters and leaves a ragged edge on a phone */}
      <div className="mt-4 flex rounded-[18px] border border-line bg-surface-2 p-1">
        {(
          [
            ["all", "الكل"],
            ["due", "عليهم مستحقات"],
            ["paid", "تم الدفع"],
            ["extra", "مستحقات إضافية"],
          ] as [Chip, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setChip(key)}
            className={`h-9 flex-1 rounded-[14px] px-1 text-[11px] font-bold transition ${
              chip === key
                ? "bg-accent text-white shadow-[var(--shadow-card)]"
                : "text-muted hover:text-fg"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3">
        <SearchField value={search} onChange={setSearch} placeholder="ابحث عن طالب" />
      </div>

      <button type="button" className={`${ghostButton} mt-2 w-full`} onClick={exportBalances} disabled={visible.length === 0}>
        نزّل كشف المالية CSV
      </button>

      {error ? (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {owing.count > 0 ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-danger/40 bg-danger/10 px-3 py-2">
          <span className="text-[11px] font-bold text-danger">
            {owing.count} طلبة عليهم متأخرات بإجمالي {egp(owing.total)}
            {totals.credit > 0 ? ` · رصيد دائن ${egp(totals.credit)} · الصافي ${egp(Math.abs(totals.due - totals.credit))}` : ""}
          </span>
          <button
            type="button"
            className={`flex h-9 items-center rounded-xl border border-danger/40 px-3 text-[11px] font-bold text-danger ${chip === "due" ? "bg-danger/15" : ""}`}
            onClick={() => setChip(chip === "due" ? "all" : "due")}
          >
            {chip === "due" ? "اعرض الكل" : "اعرضهم"}
          </button>
        </div>
      ) : null}

      <div className="mt-3">
        {loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <EmptyState
            title="مفيش حسابات لسه"
            hint={`الحسابات بتتكوّن لما تسجّل طلبة في ${t.unitPlural} وتحصّل منهم. ابدأ من صفحة ${t.screen}.`}
            illustration="wallet"
          />
        ) : (
          <ul className="space-y-2">
            {visible.map((row) => (
              <li key={row.enrolment_id} className="flex items-center gap-3 rounded-[20px] border border-line/60 bg-surface px-3 py-3">
                <Avatar name={row.student_name} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-sm font-bold text-fg">{row.student_name}</span>
                    {row.student_active === false ? (
                      <span className="shrink-0 rounded-full border border-warn/50 bg-warn/10 px-1.5 py-0.5 text-[9px] font-bold text-warn">
                        موقوف
                      </span>
                    ) : null}
                    {row.group_active === false ? (
                      <span className="shrink-0 rounded-full border border-line bg-surface-2 px-1.5 py-0.5 text-[9px] font-bold text-muted">
                        {`${t.unit} موقوف${isSchool ? "" : "ة"}`}
                      </span>
                    ) : null}
                  </div>
                  <div className="truncate text-[11px] text-muted">{row.group_name}</div>
                  {row.period_due > 0 ? (
                    reminderHref(row) ? (
                      <a
                        href={reminderHref(row) as string}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 rounded-lg border border-success/50 bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success"
                      >
                        واتساب تذكير
                      </a>
                    ) : (
                      <div className="mt-1 text-[10px] text-muted">مفيش رقم ولي أمر</div>
                    )
                  ) : null}
                </div>
                <div className="text-end">
                  <div
                    className={`text-sm font-extrabold ${
                      row.period_due > 0 ? "text-danger" : row.balance < 0 ? "text-success" : "text-muted"
                    }`}
                  >
                    {egp(row.period_due > 0 ? row.period_due : Math.abs(row.balance))}
                  </div>
                  <div className="mt-1 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      className="rounded-lg bg-accent px-2.5 py-1 text-[10px] font-bold text-white"
                      onClick={() => {
                        setPaying(row);
                        setPayAmount(row.period_due > 0 ? String(row.period_due) : "");
                        setPayPeriod(monthPeriod());
                      }}
                    >
                      سجّل دفعة
                    </button>
                    <button
                      type="button"
                      aria-label="المزيد"
                      className="rounded-lg border border-line px-2 py-1 text-[10px] font-bold text-muted"
                      onClick={() => setRowMenu(row)}
                    >
                      المزيد
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {rowMenu ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3 pb-24" onClick={() => setRowMenu(null)}>
          <div
            className="w-full rounded-2xl border border-line bg-surface p-3"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <div className="text-sm font-bold text-fg">{rowMenu.student_name}</div>
              <button type="button" className="text-xs font-bold text-muted" onClick={() => setRowMenu(null)}>
                إغلاق
              </button>
            </div>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm font-bold text-fg"
              onClick={() => {
                const row = rowMenu;
                setRowMenu(null);
                openHistory(row);
              }}
            >
              <span>الدفعات المسجّلة</span>
              <span className="text-[11px] font-bold text-muted">وصل وملاحظة</span>
            </button>
            <button
              type="button"
              className="mt-2 flex w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm font-bold text-fg"
              onClick={() => {
                const row = rowMenu;
                setRowMenu(null);
                openLedger(row);
              }}
            >
              <span>كشف الحساب</span>
              <span className="text-[11px] font-bold text-muted">حركة الرصيد</span>
            </button>
          </div>
        </div>
      ) : null}

      {ledgerFor ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3 pb-24 print:hidden">
          <div className="max-h-[80vh] w-full overflow-y-auto rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-fg">كشف حساب {ledgerFor.student_name}</div>
              <button type="button" className="text-xs font-bold text-muted" onClick={() => setLedgerFor(null)}>
                إغلاق
              </button>
            </div>
            <div className="mt-1 text-[11px] text-muted">{ledgerFor.group_name}</div>
            {ledger.length === 0 ? (
              <div className="mt-3 text-xs text-muted">مفيش حركات على الحساب.</div>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {ledger.map((row) => (
                  <li
                    key={row.key}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${
                      row.voided ? "border-line/40 bg-ink" : "border-line/60 bg-surface-2"
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`truncate text-[12px] font-bold ${
                          row.voided ? "text-muted line-through" : "text-fg"
                        }`}
                      >
                        {row.label}
                      </div>
                      <div className="text-[11px] text-muted">
                        {formatArabicDate(row.date.slice(0, 10))}
                        {row.voided ? ` · ملغية${row.reason ? `: ${row.reason}` : ""}` : ""}
                      </div>
                    </div>
                    <div className="text-end">
                      {/* money never wears a minus sign: the word says which way it went */}
                      <div
                        className={`text-[12px] font-bold ${
                          row.voided ? "text-muted line-through" : row.kind === "charge" ? "text-danger" : "text-success"
                        }`}
                      >
                        {egp(row.amount)} {row.kind === "charge" ? "عليه" : "دفع"}
                      </div>
                      <div className="text-[11px] text-muted">
                        {row.running === 0
                          ? "الرصيد مسدد"
                          : row.running > 0
                            ? `الرصيد عليه ${egp(row.running)}`
                            : `الرصيد ليه ${egp(Math.abs(row.running))}`}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {historyFor ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3 pb-24 print:hidden">
          <div className="w-full rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-fg">دفعات {historyFor.student_name}</div>
              <button type="button" className="text-xs font-bold text-muted" onClick={() => setHistoryFor(null)}>
                إغلاق
              </button>
            </div>
            {history.length === 0 ? (
              <div className="mt-3 text-xs text-muted">مفيش دفعات مسجلة.</div>
            ) : (
              <ul className="mt-3 space-y-2">
                {history.map((item) => (
                  <li key={item.id} className={`flex items-center justify-between rounded-xl border px-3 py-2 ${item.cancelled ? "border-danger/40 bg-danger/5" : "border-line bg-surface-2"}`}>
                    <div className="min-w-0">
                      <div className={`text-xs font-bold ${item.cancelled ? "text-muted line-through" : "text-fg"}`} dir="ltr">
                        #{item.receipt_no ?? "—"} · {item.amount} ج.م
                      </div>
                      {item.cancelled ? <div className="text-[10px] font-bold text-danger">ملغي</div> : null}
                      <div className="text-[10px] text-muted">
                        {formatArabicDate(item.paid_at.slice(0, 10))} · {METHOD_LABELS[item.method] ?? item.method}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="rounded-lg border border-accent/40 px-2 py-1 text-[10px] font-bold text-link"
                      onClick={() => {
                        setReceipt({
                          no: item.receipt_no ?? "—",
                          name: historyFor.student_name,
                          group: historyFor.group_name,
                          amount: item.amount,
                          method: item.method,
                          date: item.paid_at,
                          code: historyFor.student_code,
                        });
                        setHistoryFor(null);
                      }}
                    >
                      الإيصال
                    </button>
                    {!item.cancelled ? (
                      <button
                        type="button"
                        className="rounded-lg border border-danger/40 px-2 py-1 text-[10px] font-bold text-danger"
                        disabled={busy}
                        onClick={() => cancelPayment(item)}
                      >
                        إلغاء
                      </button>
                    ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {paying ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3 pb-24 print:hidden">
          <form onSubmit={recordPayment} className="w-full rounded-2xl border border-line bg-surface p-4">
            <div className="text-sm font-bold text-fg">سجّل دفعة — {paying.student_name}</div>
            <div className="mt-1 text-[11px] text-muted">
              {paying.balance < 0
                ? `رصيد دائن ${egp(Math.abs(paying.balance))}`
                : `المتبقي ${egp(paying.balance)}`}{' '}
              · {paying.group_name}
            </div>
            <div className="mt-3 grid gap-3">
              <Field label="المبلغ">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  dir="ltr"
                  required
                  value={payAmount}
                  onChange={(event) => setPayAmount(toLatinDigits(event.target.value))}
                />
              </Field>
              <Field label="الشهر اللي عليه الدفعة" hint="بيتسجل على كشف الشهر ده لولي الأمر.">
                <select className={inputClass} value={payPeriod} onChange={(event) => setPayPeriod(event.target.value)}>
                  {recentPeriods().map((period) => (
                    <option key={period} value={period}>
                      {periodLabel(period)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="طريقة الدفع">
                <select className={inputClass} value={payMethod} onChange={(event) => setPayMethod(event.target.value)}>
                  <option value="cash">كاش</option>
                  <option value="card">كارت</option>
                  <option value="transfer">تحويل</option>
                  <option value="wallet">محفظة</option>
                  <option value="other">أخرى</option>
                </select>
              </Field>
              <Field label="ملاحظة (اختياري)">
                <input className={inputClass} value={payNote} onChange={(event) => setPayNote(event.target.value)} />
              </Field>
            </div>
            <div className="mt-4 flex gap-2">
              <button type="submit" className={`${primaryButton} flex-1`} disabled={busy}>
                {busy ? "..." : "احفظ واطبع الإيصال"}
              </button>
              <button type="button" className={ghostButton} onClick={() => setPaying(null)}>
                إلغاء
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </AppShell>
  );
}
