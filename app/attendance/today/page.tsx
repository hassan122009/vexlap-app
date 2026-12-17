"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { EmptyState, Notice, SectionTitle, Spinner, StatCard, PageSkeleton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { getSessionSummary } from "@/lib/data";
import { formatArabicDate, todayISO } from "@/lib/format";
import { termsFor } from "@/lib/org";
import type { SessionSummary } from "@/lib/types";

export default function TodayPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [rows, setRows] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState("");

  useEffect(() => {
    setToday(todayISO());
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !today) return;
    setLoading(true);
    getSessionSummary(supabase, school.schoolId, today)
      .then(setRows)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [school.schoolId, today]);

  if (school.loading) {
    return (
      <AppShell>
        <PageSkeleton />
      </AppShell>
    );
  }
  if (school.problem) {
    return (
      <AppShell>
        <SetupNotice problem={school.problem} onRetry={school.retry} />
      </AppShell>
    );
  }

  const present = rows.reduce((sum, row) => sum + row.present, 0);
  const absent = rows.reduce((sum, row) => sum + row.absent, 0);
  const late = rows.reduce((sum, row) => sum + row.late, 0);

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <SectionTitle hint={today ? formatArabicDate(today) : ""}>حضور اليوم</SectionTitle>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="mb-5 grid grid-cols-3 gap-3">
        <StatCard label="حاضر" value={present} tone="emerald" />
        <StatCard label="غايب" value={absent} tone="rose" />
        <StatCard label="متأخر" value={late} tone="amber" />
      </div>

      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState title={`مفيش ${t.unitPlural}`} hint={`ضيف ${t.unit} وطلبة الأول.`} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-muted">
              <tr>
                <th className="p-3 text-start font-semibold">{t.unitColumn}</th>
                <th className="p-3 text-center font-semibold">طلبة</th>
                <th className="p-3 text-center font-semibold">حاضر</th>
                <th className="p-3 text-center font-semibold">غايب</th>
                <th className="p-3 text-center font-semibold">متأخر</th>
                <th className="p-3 text-center font-semibold">بإذن</th>
                <th className="p-3 text-center font-semibold">نسبة الحضور</th>
                <th className="p-3 text-center font-semibold"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const percent = row.total_students
                  ? Math.round(((row.present + row.late) / row.total_students) * 100)
                  : 0;
                return (
                  <tr key={row.class_id} className="border-t border-line/60">
                    <td className="p-3 font-semibold text-fg">{row.class_name}</td>
                    <td className="p-3 text-center text-muted">{row.total_students}</td>
                    <td className="p-3 text-center text-success">{row.present}</td>
                    <td className="p-3 text-center text-danger">{row.absent}</td>
                    <td className="p-3 text-center text-warn">{row.late}</td>
                    <td className="p-3 text-center text-muted">{row.excused}</td>
                    <td className="p-3 text-center font-semibold text-fg">{percent}%</td>
                    <td className="p-3 text-center">
                      <Link
                        href={`/attendance?class=${row.class_id}`}
                        className="rounded-lg bg-accent/15 px-2 py-1 text-xs font-semibold text-link"
                      >
                        {row.session_id ? "افتح الحصة" : "سجّل الحضور"}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
