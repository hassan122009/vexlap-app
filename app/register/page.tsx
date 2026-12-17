"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Card, EmptyState, Field, SectionTitle, Spinner, ghostButton, inputClass, PageSkeleton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { termsFor } from "@/lib/org";
import { listClasses } from "@/lib/data";
import { formatArabicDate } from "@/lib/format";
import type { AttendanceStatus, ClassRow } from "@/lib/types";

interface SessionRow { id: string; session_date: string }
interface RecordRow { session_id: string; student_id: string; status: AttendanceStatus }
interface StudentRow { id: string; full_name: string; student_code: string; active: boolean }

const SHORT: Record<AttendanceStatus, string> = { present: "ح", absent: "غ", late: "م", excused: "ب" };

const MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

function monthRange(year: number, month: number) {
  const from = new Date(year, month, 1).toISOString().slice(0, 10);
  const to = new Date(year, month + 1, 1).toISOString().slice(0, 10);
  return { from, to };
}

export default function RegisterPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState("");
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const year = new Date().getFullYear();

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    listClasses(supabase, school.schoolId)
      .then((rows) => {
        setClasses(rows);
        setClassId((current) => current || rows[0]?.id || "");
      })
      .catch((err: Error) => setError(err.message));
  }, [school.schoolId]);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !classId) return;
    setLoading(true);
    setError(null);
    const { from, to } = monthRange(year, month);
    const [sessionResult, studentResult] = await Promise.all([
      supabase
        .from("attendance_sessions")
        .select("id, session_date")
        .eq("school_id", school.schoolId)
        .eq("class_id", classId)
        .gte("session_date", from)
        .lt("session_date", to)
        .order("session_date", { ascending: true }),
      supabase
        .from("students")
        .select("id, full_name, student_code, active")
        .eq("class_id", classId)
        .order("full_name", { ascending: true }),
    ]);
    if (sessionResult.error || studentResult.error) {
      setError((sessionResult.error ?? studentResult.error)?.message ?? null);
      setLoading(false);
      return;
    }
    const sessionRows = (sessionResult.data ?? []) as SessionRow[];
    setSessions(sessionRows);
    setStudents((studentResult.data ?? []) as StudentRow[]);
    if (sessionRows.length > 0) {
      const { data: recordRows, error: recordError } = await supabase
        .from("attendance_records")
        .select("session_id, student_id, status")
        .in("session_id", sessionRows.map((row) => row.id));
      if (recordError) {
        setError(recordError.message);
        setLoading(false);
        return;
      }
      setRecords((recordRows ?? []) as RecordRow[]);
    } else {
      setRecords([]);
    }
    setLoading(false);
  }, [school.schoolId, classId, month, year]);

  useEffect(() => {
    if (classId) load();
  }, [classId, load]);

  const grid = useMemo(() => {
    const byKey = new Map<string, AttendanceStatus>();
    for (const record of records) byKey.set(`${record.session_id}:${record.student_id}`, record.status);
    return students.map((student) => {
      const cells = sessions.map((session) => byKey.get(`${session.id}:${student.id}`) ?? null);
      const counts = { present: 0, absent: 0, late: 0, excused: 0 };
      for (const cell of cells) if (cell) counts[cell] += 1;
      const attended = counts.present + counts.late;
      const total = cells.filter(Boolean).length;
      return { student, cells, counts, attended, total, rate: total === 0 ? null : Math.round((attended / total) * 100) };
    });
  }, [students, sessions, records]);

  function exportCsv() {
    const header = ["الاسم", "الكود", ...sessions.map((session) => session.session_date), "حضر", "غاب", "متأخر", "بإذن", "النسبة"];
    const lines = [header.join(",")];
    for (const row of grid) {
      const cells = row.cells.map((cell) => (cell ? SHORT[cell] : ""));
      lines.push(
        [
          `"${row.student.full_name.replace(/"/g, '""')}"`,
          row.student.student_code,
          ...cells,
          row.counts.present,
          row.counts.absent,
          row.counts.late,
          row.counts.excused,
          row.rate === null ? "" : `${row.rate}%`,
        ].join(","),
      );
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const className = classes.find((row) => row.id === classId)?.name ?? "register";
    link.download = `سجل-${className}-${MONTHS[month]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (school.loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <PageSkeleton />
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
      <SectionTitle hint={`${MONTHS[month]} ${year}`}>سجل الحضور</SectionTitle>

      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.unitName}>
            <select className={inputClass} value={classId} onChange={(event) => setClassId(event.target.value)}>
              {classes.length === 0 ? <option value="">مفيش {t.unitPlural}</option> : null}
              {classes.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="الشهر">
            <select className={inputClass} value={month} onChange={(event) => setMonth(Number(event.target.value))}>
              {MONTHS.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${ghostButton} flex-1`} onClick={load} disabled={loading}>
            {loading ? "..." : "تحديث"}
          </button>
          <button type="button" className={`${ghostButton} flex-1`} onClick={exportCsv} disabled={grid.length === 0}>
            تصدير CSV
          </button>
        </div>
      </Card>

      {error ? (
        <div className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</div>
      ) : null}

      <div className="mt-4">
        {loading ? (
          <Spinner />
        ) : sessions.length === 0 ? (
          <EmptyState title="مفيش حصص الشهر ده" hint="افتح حصة من شاشة الحضور الأول، وبعدها السجل هيتملى لوحده." />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="sticky start-0 bg-surface px-2 py-2 text-start font-bold">الطالب</th>
                  {sessions.map((session) => (
                    <th key={session.id} className="px-1 py-2 font-bold" title={formatArabicDate(session.session_date)}>
                      <span dir="ltr">
                        {session.session_date.slice(8, 10)}/{session.session_date.slice(5, 7)}
                      </span>
                    </th>
                  ))}
                  <th className="px-2 py-2 font-bold">النسبة</th>
                </tr>
              </thead>
              <tbody>
                {grid.map((row) => (
                  <tr key={row.student.id} className={`border-b border-line/50 ${row.student.active ? "" : "opacity-60"}`}>
                    <td className="sticky start-0 max-w-[150px] bg-surface px-2 py-2 font-bold text-fg">
                      <div className="truncate">{row.student.full_name}</div>
                      <div className="text-[9px] font-normal text-muted" dir="ltr">
                        {row.student.student_code}
                        {row.student.active ? null : " · موقوف"}
                      </div>
                    </td>
                    {row.cells.map((cell, index) => (
                      <td
                        key={`${row.student.id}-${index}`}
                        className={`px-1 py-2 text-center font-bold ${
                          cell === "absent" ? "text-danger" : cell === "late" ? "text-warn" : cell ? "text-success" : "text-muted"
                        }`}
                      >
                        {cell ? SHORT[cell] : "·"}
                      </td>
                    ))}
                    <td className="px-2 py-2 text-center font-extrabold text-fg" dir="ltr">
                      {row.rate === null ? "—" : `${row.rate}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-2 text-[10px] text-muted">ح حاضر · غ غايب · م متأخر · ب بإذن</div>
      </div>
    </AppShell>
  );
}
