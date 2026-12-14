"use client";

import { useEffect, useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Avatar, EmptyState, Notice, SearchField, Spinner, ghostButton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { egp, listBalances, type BalanceRow } from "@/lib/groups";

const MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

type Chip = "all" | "due" | "paid" | "extra";

export default function FinancePage() {
  const school = useSchool();
  const [rows, setRows] = useState<BalanceRow[]>([]);
  const [expenses, setExpenses] = useState(0);
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [chip, setChip] = useState<Chip>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    const year = new Date().getFullYear();
    const monthStart = new Date(year, month, 1).toISOString().slice(0, 10);
    const monthEnd = new Date(year, month + 1, 1).toISOString().slice(0, 10);
    Promise.all([
      listBalances(supabase, school.schoolId),
      supabase
        .from("expenses")
        .select("amount, spent_at")
        .eq("school_id", school.schoolId)
        .gte("spent_at", monthStart)
        .lt("spent_at", monthEnd),
    ])
      .then(([balances, expenseRows]) => {
        setRows(balances);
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
    const due = rows.reduce((sum, row) => sum + Math.max(row.balance, 0), 0);
    return { charged, paid, due };
  }, [rows]);

  const visible = useMemo(() => {
    const term = search.trim();
    return rows.filter((row) => {
      if (term && !row.student_name.includes(term)) return false;
      if (chip === "due") return row.balance > 0;
      if (chip === "paid") return row.balance <= 0;
      if (chip === "extra") return row.charged > row.paid && row.paid > 0;
      return true;
    });
  }, [rows, chip, search]);

  if (school.loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <Spinner />
      </AppShell>
    );
  }
  if (school.problem) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <SetupNotice problem={school.problem} />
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
        <div className="text-sm font-bold text-fg">
          {MONTHS[month]} {new Date().getFullYear()}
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
            const { data, error: rpcError } = await supabase.rpc("run_monthly_charges", {
              p_school_id: school.schoolId,
              p_period: period,
            });
            setBusy(false);
            if (rpcError) {
              setError(rpcError.message);
              return;
            }
            const made = Number(data ?? 0);
            setMessage(
              made === 0
                ? `اشتراكات ${MONTHS[month]} متولدة بالفعل.`
                : made === 1
                  ? `اتولد اشتراك واحد لشهر ${MONTHS[month]}.`
                  : made === 2
                    ? `اتولد اشتراكين لشهر ${MONTHS[month]}.`
                    : `اتولدت ${made} اشتراكات لشهر ${MONTHS[month]}.`,
            );
            setReloadKey((value) => value + 1);
          }}
        >
          {busy ? "..." : `توليد اشتراكات ${MONTHS[month]}`}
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
        <div className="mt-4 grid grid-cols-3 divide-x divide-line/60 text-center">
          <div>
            <div className="text-sm font-extrabold text-danger">{egp(totals.due)}</div>
            <div className="text-[10px] text-muted">المتبقي (إجمالي)</div>
          </div>
          <div>
            <div className="text-sm font-extrabold text-fg">{egp(totals.charged)}</div>
            <div className="text-[10px] text-muted">إجمالي المطلوب</div>
          </div>
          <div>
            <div className="text-sm font-extrabold text-warn">{egp(expenses)}</div>
            <div className="text-[10px] text-muted">مصاريف {MONTHS[month]}</div>
          </div>
        </div>
      </div>

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {(
          [
            ["all", "الكل"],
            ["due", "عليهم دفع"],
            ["paid", "تم الدفع"],
            ["extra", "مستحقات إضافية"],
          ] as [Chip, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setChip(key)}
            className={`shrink-0 rounded-2xl border px-3 py-2 text-xs font-bold transition ${
              chip === key ? "border-accent/40 bg-accent/15 text-accent" : "border-line bg-surface text-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3">
        <SearchField value={search} onChange={setSearch} placeholder="ابحث عن طالب" />
      </div>

      {error ? (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      <div className="mt-3">
        {loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <EmptyState
            title="مفيش حسابات لسه"
            hint="الحسابات بتتكوّن من الاشتراكات والمدفوعات. سجّل طلبة في مجموعات الأول."
            illustration="wallet"
          />
        ) : (
          <ul className="space-y-2">
            {visible.map((row) => (
              <li key={row.enrolment_id} className="flex items-center gap-3 rounded-[20px] border border-line/60 bg-surface px-3 py-3">
                <Avatar name={row.student_name} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-fg">{row.student_name}</div>
                  <div className="truncate text-[11px] text-muted">{row.group_name}</div>
                </div>
                <div className={`text-sm font-extrabold ${row.balance > 0 ? "text-danger" : row.balance < 0 ? "text-success" : "text-muted"}`}>
                  {egp(Math.abs(row.balance))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
