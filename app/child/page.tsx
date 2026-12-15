"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, EmptyState, Notice, Spinner } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { egp } from "@/lib/groups";
import { arabicCount, formatArabicDate } from "@/lib/format";

interface ChildMark {
  id: string;
  title: string;
  score: number;
  max: number;
  date: string | null;
  average: number | null;
  count: number;
}

interface ChildRow {
  student_id: string;
  student_name: string;
  group_name: string | null;
  present: number;
  absent: number;
  balance: number;
  sessions: { date: string; status: string }[];
  marks: ChildMark[];
}

export default function ChildPage() {
  const [rows, setRows] = useState<ChildRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user) {
        setSignedIn(false);
        setLoading(false);
        return;
      }

      const { data: links, error: linkError } = await supabase
        .from("guardian_links")
        .select("student_id, students(full_name, classes(name))")
        .eq("profile_id", userData.user.id);
      if (linkError) {
        setError(linkError.message);
        setLoading(false);
        return;
      }

      const built: ChildRow[] = [];
      for (const link of (links ?? []) as Record<string, unknown>[]) {
        const student = (Array.isArray(link.students) ? link.students[0] : link.students) as
          | { full_name?: string; classes?: { name?: string } | { name?: string }[] | null }
          | null;
        const group = Array.isArray(student?.classes) ? student?.classes[0] : student?.classes;
        const studentId = String(link.student_id);

        const [records, enrolments] = await Promise.all([
          supabase
            .from("attendance_records")
            .select("status, marked_at, attendance_sessions(session_date)")
            .eq("student_id", studentId)
            .order("marked_at", { ascending: false })
            .limit(20),
          supabase.from("enrolments").select("id").eq("student_id", studentId),
        ]);

        const counts = { present: 0, absent: 0 };
        const sessions: { date: string; status: string }[] = [];
        for (const row of (records.data ?? []) as Record<string, unknown>[]) {
          const status = String(row.status);
          if (status === "present" || status === "late") counts.present += 1;
          if (status === "absent") counts.absent += 1;
          const session = (Array.isArray(row.attendance_sessions)
            ? row.attendance_sessions[0]
            : row.attendance_sessions) as { session_date?: string } | null;
          sessions.push({
            date: session?.session_date ?? String(row.marked_at ?? "").slice(0, 10),
            status,
          });
        }

        // the child's own marks, and the class average as an aggregate the server computes
        const { data: markRows } = await supabase
          .from("exam_marks")
          .select("score, exams(id, title, max_score, exam_date)")
          .eq("student_id", studentId);
        const marks: ChildMark[] = [];
        for (const row of (markRows ?? []) as Record<string, unknown>[]) {
          const exam = (Array.isArray(row.exams) ? row.exams[0] : row.exams) as
            | { id?: string; title?: string; max_score?: number | string; exam_date?: string | null }
            | null;
          if (!exam?.id) continue;
          const { data: stats } = await supabase.rpc("exam_average", { p_exam_id: exam.id });
          const stat = stats as { ok?: boolean; average?: number | string | null; count?: number } | null;
          marks.push({
            id: String(exam.id),
            title: exam.title ?? "امتحان",
            score: Number(row.score ?? 0),
            max: Number(exam.max_score ?? 0),
            date: exam.exam_date ?? null,
            average: stat?.ok && stat.average !== null && stat.average !== undefined ? Number(stat.average) : null,
            count: Number(stat?.count ?? 0),
          });
        }
        marks.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));

        const enrolmentIds = ((enrolments.data ?? []) as { id: string }[]).map((row) => row.id);
        let balance = 0;
        if (enrolmentIds.length > 0) {
          const [charges, payments] = await Promise.all([
            supabase.from("charges").select("amount").in("enrolment_id", enrolmentIds),
            supabase.from("payments").select("amount").in("enrolment_id", enrolmentIds),
          ]);
          const charged = ((charges.data ?? []) as { amount: number | string }[]).reduce(
            (sum, row) => sum + Number(row.amount ?? 0),
            0,
          );
          const paid = ((payments.data ?? []) as { amount: number | string }[]).reduce(
            (sum, row) => sum + Number(row.amount ?? 0),
            0,
          );
          balance = charged - paid;
        }

        built.push({
          student_id: studentId,
          student_name: student?.full_name ?? "—",
          group_name: group?.name ?? null,
          present: counts.present,
          absent: counts.absent,
          balance,
          sessions,
          marks,
        });
      }

      setRows(built);
      setLoading(false);
    })();
  }, []);

  return (
    <main className="mx-auto w-full max-w-md px-5 py-8">
      <div className="mb-5 flex items-center gap-2">
        <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>

      {loading ? (
        <Spinner />
      ) : !signedIn ? (
        <Card>
          <p className="text-sm text-muted">سجّل دخول الأول عشان تشوف بيانات ابنك.</p>
          <Link href="/login" className="mt-3 block text-sm font-bold text-accent">
            دخول
          </Link>
        </Card>
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : rows.length === 0 ? (
        <EmptyState
          title="مفيش طالب مربوط بحسابك"
          hint="لو المدرس بعتلك كود، افتحه من اللينك اللي معاه أو اكتبه في صفحة الكود."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <Card key={row.student_id}>
              <div className="text-sm font-bold text-fg">{row.student_name}</div>
              <div className="text-[11px] text-muted">{row.group_name ?? "بدون مجموعة"}</div>
              {row.sessions.length === 0 ? (
                <div className="mt-3 rounded-xl border border-line/70 bg-surface-2 px-3 py-2 text-[11px] leading-6 text-muted">
                  لسه مفيش حضور مسجل ل{row.student_name}. أول ما المدرس يسجل حصة، هتلاقيها هنا.
                </div>
              ) : null}
              <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 text-center">
                <div>
                  <div className="text-lg font-extrabold text-success">{row.present}</div>
                  <div className="text-[10px] text-muted">حضور</div>
                </div>
                <div>
                  <div className="text-lg font-extrabold text-danger">{row.absent}</div>
                  <div className="text-[10px] text-muted">غياب</div>
                </div>
                <div>
                  <div className={`text-lg font-extrabold ${row.balance > 0 ? "text-danger" : "text-success"}`}>
                    {egp(Math.abs(row.balance))}
                  </div>
                  <div className="text-[10px] text-muted">
                    {row.balance > 0 ? "متبقي عليه" : row.balance < 0 ? "دفعت زيادة" : "مسدد"}
                  </div>
                </div>
              </div>
              <div className="mt-3 border-t border-line/60 pt-3">
                <div className="text-[11px] font-bold text-fg">الدرجات</div>
                {row.marks.length === 0 ? (
                  <div className="mt-2 rounded-xl border border-line/70 bg-surface-2 px-3 py-2 text-[11px] leading-6 text-muted">
                    لسه مفيش درجات مسجلة ل{row.student_name}. أول ما المدرس يصحح امتحان، هتلاقيها هنا.
                  </div>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {row.marks.map((mark) => (
                      <li key={mark.id} className="rounded-xl border border-line/60 bg-surface-2 px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-fg">{mark.title}</span>
                          <span className="text-sm font-extrabold text-accent" dir="ltr">
                            {mark.score} / {mark.max}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
                          {mark.date ? <span>{formatArabicDate(mark.date)}</span> : null}
                          {mark.average !== null && mark.count >= 2 ? (
                            <span>متوسط الفصل {mark.average} من {mark.max}</span>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {row.sessions.length > 0 ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-[11px] font-bold text-accent">
                    آخر {arabicCount(row.sessions.length, "حصة", "حصتين", "حصص", "حصة")}
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {row.sessions.map((session, index) => (
                      <li
                        key={`${session.date}-${index}`}
                        className="flex items-center justify-between rounded-lg border border-line/60 bg-surface-2 px-2 py-1 text-[11px]"
                      >
                        <span className="text-muted">{formatArabicDate(session.date)}</span>
                        <span
                          className={
                            session.status === "absent"
                              ? "font-bold text-danger"
                              : session.status === "late"
                                ? "font-bold text-warn"
                                : "font-bold text-success"
                          }
                        >
                          {session.status === "present"
                            ? "حاضر"
                            : session.status === "absent"
                              ? "غايب"
                              : session.status === "late"
                                ? "متأخر"
                                : "بإذن"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
