"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Card, EmptyState, SectionTitle, Spinner, StatCard } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { getSessionSummary } from "@/lib/data";
import { formatArabicDate, todayISO } from "@/lib/format";
import type { SessionSummary } from "@/lib/types";

export default function DashboardPage() {
  const school = useSchool();
  const [rows, setRows] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState("");

  useEffect(() => {
    setToday(todayISO());
  }, []);

  useEffect(() => {
    if (!school.schoolId || !today) return;
    const supabase = getSupabase();
    if (!supabase) return;
    setLoading(true);
    getSessionSummary(supabase, school.schoolId, today)
      .then((data) => setRows(data))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [school.schoolId, today]);

  if (school.loading) {
    return (
      <AppShell>
        <Spinner />
      </AppShell>
    );
  }

  if (school.problem) {
    return (
      <AppShell>
        <SetupNotice problem={school.problem} />
      </AppShell>
    );
  }

  const totalStudents = rows.reduce((sum, row) => sum + row.total_students, 0);
  const present = rows.reduce((sum, row) => sum + row.present, 0);
  const absent = rows.reduce((sum, row) => sum + row.absent, 0);
  const opened = rows.filter((row) => row.session_id).length;

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold text-slate-900">أهلاً، {school.schoolName}</h1>
        <p className="mt-1 text-sm text-slate-500">{today ? formatArabicDate(today) : ""}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="فصول" value={rows.length} tone="indigo" />
        <StatCard label="طلبة" value={totalStudents} />
        <StatCard label="حاضر النهاردة" value={present} tone="emerald" />
        <StatCard label="غايب النهاردة" value={absent} tone="rose" />
      </div>

      <div className="mt-6">
        <SectionTitle hint={`${opened} من ${rows.length} فصل اتفتح`}>حضور النهاردة</SectionTitle>
        {error ? <Card className="text-sm text-rose-700">{error}</Card> : null}
        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState
            title="مفيش فصول لسه"
            hint="ضيف فصل الأول، وبعدها ضيف الطلبة عليه."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="p-3 text-start font-semibold">الفصل</th>
                  <th className="p-3 text-center font-semibold">طلبة</th>
                  <th className="p-3 text-center font-semibold">حاضر</th>
                  <th className="p-3 text-center font-semibold">غايب</th>
                  <th className="p-3 text-center font-semibold">متأخر</th>
                  <th className="p-3 text-center font-semibold">بإذن</th>
                  <th className="p-3 text-center font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.class_id} className="border-t border-slate-100">
                    <td className="p-3 font-semibold text-slate-800">{row.class_name}</td>
                    <td className="p-3 text-center text-slate-600">{row.total_students}</td>
                    <td className="p-3 text-center text-emerald-700">{row.present}</td>
                    <td className="p-3 text-center text-rose-700">{row.absent}</td>
                    <td className="p-3 text-center text-amber-700">{row.late}</td>
                    <td className="p-3 text-center text-slate-600">{row.excused}</td>
                    <td className="p-3 text-center">
                      {row.session_id ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          اتفتح
                        </span>
                      ) : (
                        <Link
                          href={`/attendance?class=${row.class_id}`}
                          className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700"
                        >
                          سجّل الحضور
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Link href="/students" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-300">
          <div className="font-bold text-slate-900">الطلبة</div>
          <p className="mt-1 text-sm text-slate-500">ضيف أو عدّل، أو استورد من CSV.</p>
        </Link>
        <Link href="/classes" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-300">
          <div className="font-bold text-slate-900">الفصول</div>
          <p className="mt-1 text-sm text-slate-500">فصول السنة الدراسية الحالية.</p>
        </Link>
        <Link href="/attendance/today" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-300">
          <div className="font-bold text-slate-900">حضور اليوم</div>
          <p className="mt-1 text-sm text-slate-500">كل فصل وحضوره في جدول واحد.</p>
        </Link>
      </div>
    </AppShell>
  );
}
