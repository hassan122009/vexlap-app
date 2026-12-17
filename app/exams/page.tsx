"use client";

import { playSound } from "@/lib/sound";
import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import DateField from "@/components/DateField";
import SetupNotice from "@/components/SetupNotice";
import { Card, EmptyState, Field, Notice, Spinner, ghostButton, inputClass, primaryButton, PageSkeleton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { ar, termsFor } from "@/lib/org";
import { arabicError } from "@/lib/errors";
import { formatArabicDate, studentsCount, toLatinDigits, todayISO } from "@/lib/format";
import { canManage } from "@/lib/permissions";

interface ExamRow {
  id: string;
  group_id: string;
  title: string;
  max_score: number;
  exam_date: string;
  group_name: string;
  created_by: string | null;
  marks: number;
  average: number | null;
}

interface StudentRow {
  id: string;
  full_name: string;
}

export default function ExamsPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [groupId, setGroupId] = useState("");
  const [title, setTitle] = useState("");
  const [maxScore, setMaxScore] = useState("20");
  const [examDate, setExamDate] = useState("");

  const [openExam, setOpenExam] = useState<ExamRow | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    const [groupRows, examRows, markRows] = await Promise.all([
      supabase.from("classes").select("id, name").eq("school_id", school.schoolId).eq("active", true).order("name"),
      supabase
        .from("exams")
        .select("id, group_id, title, max_score, exam_date, created_by, classes(name)")
        .eq("school_id", school.schoolId)
        .order("exam_date", { ascending: false }),
      supabase.from("exam_marks").select("exam_id, score"),
    ]);
    if (groupRows.error || examRows.error || markRows.error) {
      setError(arabicError((groupRows.error ?? examRows.error ?? markRows.error)?.message ?? null));
      setLoading(false);
      return;
    }
    const marksByExam = new Map<string, number[]>();
    for (const mark of (markRows.data ?? []) as { exam_id: string; score: number | string }[]) {
      const list = marksByExam.get(mark.exam_id) ?? [];
      list.push(Number(mark.score ?? 0));
      marksByExam.set(mark.exam_id, list);
    }
    setGroups((groupRows.data ?? []) as { id: string; name: string }[]);
    setExams(
      ((examRows.data ?? []) as Record<string, unknown>[]).map((row) => {
        const joined = (Array.isArray(row.classes) ? row.classes[0] : row.classes) as { name?: string } | null;
        const list = marksByExam.get(String(row.id)) ?? [];
        return {
          id: String(row.id),
          group_id: String(row.group_id),
          title: String(row.title ?? ""),
          max_score: Number(row.max_score ?? 0),
          exam_date: String(row.exam_date ?? ""),
          group_name: joined?.name ?? "—",
          created_by: (row.created_by as string | null) ?? null,
          marks: list.length,
          average: list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null,
        };
      }),
    );
    setError(null);
    setLoading(false);
  }, [school.schoolId]);

  useEffect(() => {
    if (school.schoolId) {
      setExamDate(todayISO());
      load();
    }
  }, [school.schoolId, load]);

  async function createExam(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !school.userId) return;
    if (!groupId) {
      setError(`اختار ${t.unit} الأول.`);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: insertError } = await supabase.from("exams").insert({
      school_id: school.schoolId,
      group_id: groupId,
      title: title.trim(),
      max_score: Number(maxScore) || 100,
      exam_date: examDate,
      created_by: school.userId,
    });
    setBusy(false);
    if (insertError) {
      setError(arabicError(insertError.message));
      return;
    }
    const created = title.trim();
    setTitle("");
    setShowForm(false);
    await load();
    playSound("tick");
    setMessage(`اتضاف امتحان "${created}" — سجّل الدرجات من تحته.`);
  }

  async function openMarks(exam: ExamRow) {
    const supabase = getSupabase();
    if (!supabase) return;
    setOpenExam(exam);
    setScores({});
    const [studentRows, markRows] = await Promise.all([
      supabase.from("students").select("id, full_name").eq("class_id", exam.group_id).eq("active", true).order("full_name"),
      supabase.from("exam_marks").select("student_id, score").eq("exam_id", exam.id),
    ]);
    if (studentRows.error) {
      setError(arabicError(studentRows.error.message));
      return;
    }
    setStudents((studentRows.data ?? []) as StudentRow[]);
    const existing: Record<string, string> = {};
    for (const mark of (markRows.data ?? []) as { student_id: string; score: number | string }[]) {
      existing[mark.student_id] = String(Number(mark.score ?? 0));
    }
    setScores(existing);
    setSaved(existing);
    setFieldErrors({});
  }

  async function saveMarks() {
    const supabase = getSupabase();
    if (!supabase || !openExam) return;
    const max = Number(openExam.max_score) || 100;
    const payload: { exam_id: string; student_id: string; score: number }[] = [];
    const problems: Record<string, string> = {};
    for (const student of students) {
      const raw = scores[student.id];
      if (raw === undefined) continue;
      const trimmed = toLatinDigits(String(raw)).trim();
      if (trimmed === "") continue;
      const value = Number(trimmed);
      if (!Number.isFinite(value)) {
        problems[student.id] = "مش رقم";
        continue;
      }
      if (value < 0) {
        problems[student.id] = "أقل من صفر";
        continue;
      }
      if (value > max) {
        problems[student.id] = `أعلى من ${max}`;
        continue;
      }
      payload.push({ exam_id: openExam.id, student_id: student.id, score: value });
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) {
      setError("فيه درجات مش مظبوطة: الدرجة أعلى من أقصى درجة في الامتحان. صحّح الخانة اللي عليها علامة، والباقي هيتحفظ معاها.");
      return;
    }
    setError(null);
    if (payload.length === 0) {
      setError("اكتب درجة طالب واحد على الأقل.");
      return;
    }
    setBusy(true);
    const { error: upsertError } = await supabase
      .from("exam_marks")
      .upsert(payload, { onConflict: "exam_id,student_id" });
    if (upsertError) {
      setBusy(false);
      setError(arabicError(upsertError.message));
      return;
    }
    // A saved sheet has to show its marks when it is opened again.
    const { data: check } = await supabase
      .from("exam_marks")
      .select("student_id")
      .eq("exam_id", openExam.id);
    const saved = new Set((check ?? []).map((row) => (row as { student_id: string }).student_id));
    const missing = payload.filter((row) => !saved.has(row.student_id));
    setBusy(false);
    if (missing.length > 0) {
      setError("الدرجات ما اتحفظتش. جرّب تاني.");
      return;
    }
    setOpenExam(null);
    await load();
    setMessage("الدرجات اتحفظت.");
  }

  async function deleteExam(exam: ExamRow) {
    const supabase = getSupabase();
    if (!supabase) return;
    const marks = exam.marks;
    const countLine =
      marks === 0
        ? "مفيش درجات متسجلة عليه."
        : marks === 1
          ? "هيتشال معاه درجة واحدة متسجلة."
          : `هيتشال معاه ${marks} درجات متسجلة.`;
    const ok = window.confirm(`هتحذف امتحان "${exam.title}"؟ ${countLine}`);
    if (!ok) return;
    setBusy(true);
    setError(null);
    const { error: deleteError } = await supabase.from("exams").delete().eq("id", exam.id);
    setBusy(false);
    if (deleteError) {
      setError(arabicError(deleteError.message));
      return;
    }
    await load();
  }

  const summary = useMemo(() => {
    if (!openExam) return null;
    const values = Object.values(saved)
      .map((value) => Number(value))
      .filter((value) => !Number.isNaN(value) && value >= 0);
    if (values.length === 0) return null;
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const top = Math.max(...values);
    return { average, top, count: values.length };
  }, [openExam, saved]);

  if (school.loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <PageSkeleton />
      </AppShell>
    );
  }
  // Marks belong to the people who teach or run the school. Someone who only
  // takes attendance must not read grades, even though they share a class.
  const readsMarks =
    school.role === "owner" ||
    school.role === "admin" ||
    school.role === "teacher" ||
    Boolean(school.grants?.marks_write);
  if (!school.loading && !readsMarks) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <Notice tone="warn">
          <span className="font-bold">مش عندك صلاحية الدرجات.</span> الحساب ده بيسجل الحضور بس، ومش مسموح له يشوف درجات الامتحانات. لو محتاجها، المالك أو الأدمن يقدر يفعّلها من شاشة الفريق.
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
      <p className="mb-3 text-xs leading-6 text-muted">
        امتحان لكل {t.unit}، ودرجة لكل طالب، والمتوسط يظهر مع النتيجة.
      </p>

      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {message ? (
        <div className="mt-2">
          <Notice tone="success">{message}</Notice>
        </div>
      ) : null}

      {groups.length === 0 ? null : !showForm ? (
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className={`${primaryButton} w-full`}
        >
          امتحان جديد
        </button>
      ) : (
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-fg">امتحان جديد</h3>
          <button
            type="button"
            className="text-xs font-bold text-muted"
            onClick={() => setShowForm(false)}
          >
            إغلاق
          </button>
        </div>
        <form onSubmit={createExam} className="grid gap-3 sm:grid-cols-2">
          <Field label={t.unit}>
            <select className={inputClass} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
              <option value="">اختار {t.unit}</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="اسم الامتحان">
            <input className={inputClass} required value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field label="الدرجة الكاملة">
            <input
              className={inputClass}
              dir="ltr"
              inputMode="decimal"
              value={maxScore}
              onChange={(event) => setMaxScore(toLatinDigits(event.target.value))}
            />
          </Field>
          <Field label="التاريخ">
            <DateField value={examDate || todayISO()} onChange={setExamDate} />
          </Field>
          <div className="sm:col-span-2">
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy || groups.length === 0 || !groupId}>
              {busy ? "..." : "أضف الامتحان"}
            </button>
          </div>
        </form>
      </Card>
      )}

      <div className="mt-4">
        {loading ? (
          <Spinner />
        ) : exams.length === 0 ? (
          <EmptyState
            title="مفيش امتحانات لسه"
            hint={
              groups.length === 0
                ? `اعمل ${t.unit} الأول، وبعدها أضف امتحان ودرجاته.`
                : "أضف امتحان من فوق، وبعدها سجّل درجات الطلبة."
            }
          />
        ) : (
          <ul className="space-y-2">
            {exams.map((exam) => (
              <li key={exam.id} className="rounded-2xl border border-line bg-surface px-3 py-3">
                <button
                  type="button"
                  onClick={() => openMarks(exam)}
                  className="block w-full text-start"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-fg">{exam.title}</div>
                      <div className="text-[11px] leading-5 text-muted">
                        {exam.group_name} · {formatArabicDate(exam.exam_date)} ·{" "}
                        {exam.marks === 0 ? "مفيش درجات لسه" : `اتصحح ${studentsCount(exam.marks)}`}
                      </div>
                    </div>
                    <div className="shrink-0 text-end">
                      <div className="whitespace-nowrap text-[13px] font-extrabold text-fg">
                        {exam.average === null ? "—" : Math.round(exam.average * 10) / 10}
                        <span className="text-[10px] font-bold text-muted"> من {exam.max_score}</span>
                      </div>
                      <div className="text-[10px] text-muted">المتوسط</div>
                    </div>
                  </div>
                </button>
                {canManage(school) || (exam.created_by && exam.created_by === school.userId) ? (
                  <div className="mt-2 border-t border-line/60 pt-2">
                    <button
                      type="button"
                      className="text-[10px] font-bold text-danger"
                      disabled={busy}
                      onClick={() => deleteExam(exam)}
                    >
                      حذف الامتحان
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {openExam ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3">
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-fg">{openExam.title}</div>
                <div className="text-[11px] text-muted">
                  {openExam.group_name} · من {openExam.max_score}
                </div>
              </div>
              <button type="button" className="text-xs font-bold text-muted" onClick={() => setOpenExam(null)}>
                إغلاق
              </button>
            </div>

            {summary ? (
              <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 rounded-xl border border-line bg-surface-2 py-2 text-center">
                <div>
                  <div className="text-sm font-extrabold text-fg">
                    {Math.round(summary.average * 10) / 10} من {openExam.max_score}
                  </div>
                  <div className="text-[11px] text-muted">المتوسط</div>
                </div>
                <div>
                  <div className="text-sm font-extrabold text-success">{summary.top}</div>
                  <div className="text-[11px] text-muted">الأعلى</div>
                </div>
                <div>
                  <div className="text-sm font-extrabold text-fg">{summary.count}</div>
                  <div className="text-[11px] text-muted">درجات مسجّلة</div>
                </div>
              </div>
            ) : null}

            {students.length === 0 ? (
              <div className="mt-3 text-xs text-muted">مفيش طلبة في {t.unit} دي.</div>
            ) : (
              <ul className="mt-3 space-y-2">
                {students.map((student) => (
                  <li key={student.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 basis-0 truncate text-xs font-bold text-fg">
                      {student.full_name}
                    </span>
                    <div className="shrink-0 text-end">
                      <input
                        className={`${inputClass} w-20 basis-20 text-center ${fieldErrors[student.id] ? "border-danger ring-1 ring-danger/40" : ""}`}
                        dir="ltr"
                        inputMode="decimal"
                        placeholder="—"
                        value={scores[student.id] ?? ""}
                        onChange={(event) => {
                          const value = toLatinDigits(event.target.value);
                          setScores({ ...scores, [student.id]: value });
                          if (fieldErrors[student.id]) {
                            const next = { ...fieldErrors };
                            delete next[student.id];
                            setFieldErrors(next);
                          }
                        }}
                      />
                      <span dir="ltr" className={`mt-0.5 block text-right text-[10px] ${fieldErrors[student.id] ? "font-bold text-danger" : "text-muted"}`}>
                        {fieldErrors[student.id] ?? `/ ${openExam.max_score}`}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 flex gap-2">
              <button type="button" className={`${primaryButton} flex-1`} onClick={saveMarks} disabled={busy}>
                {busy ? "..." : "احفظ الدرجات"}
              </button>
              <button type="button" className={ghostButton} onClick={() => setOpenExam(null)}>
                إلغاء
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
