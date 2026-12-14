"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import {
  Card,
  EmptyState,
  Field,
  Notice,
  SectionTitle,
  Spinner,
  ghostButton,
  inputClass,
  primaryButton,
} from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { listClasses, listStudents } from "@/lib/data";
import { parseStudentsCsv } from "@/lib/csv";
import type { ClassRow, Student } from "@/lib/types";

interface Draft {
  full_name: string;
  student_code: string;
  class_id: string;
  guardian_name: string;
  guardian_phone: string;
}

const EMPTY_DRAFT: Draft = {
  full_name: "",
  student_code: "",
  class_id: "",
  guardian_name: "",
  guardian_phone: "",
};

export default function StudentsPage() {
  const school = useSchool();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);
  const fileInput = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    try {
      const [studentRows, classRows] = await Promise.all([
        listStudents(supabase, school.schoolId),
        listClasses(supabase, school.schoolId),
      ]);
      setStudents(studentRows);
      setClasses(classRows);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [school.schoolId]);

  useEffect(() => {
    if (school.schoolId) reload();
  }, [school.schoolId, reload]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter((student) => {
      if (classFilter && student.class_id !== classFilter) return false;
      if (!term) return true;
      return (
        student.full_name.toLowerCase().includes(term) ||
        student.student_code.toLowerCase().includes(term) ||
        (student.guardian_phone ?? "").includes(term)
      );
    });
  }, [students, classFilter, search]);

  const className = useCallback(
    (classId: string | null) => classes.find((row) => row.id === classId)?.name ?? "—",
    [classes],
  );

  async function addStudent(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    setMessage(null);
    const { error: insertError } = await supabase.from("students").insert({
      school_id: school.schoolId,
      full_name: draft.full_name.trim(),
      student_code: draft.student_code.trim() || draft.full_name.trim().replace(/\s+/g, "-").slice(0, 24),
      class_id: draft.class_id || null,
      guardian_name: draft.guardian_name.trim() || null,
      guardian_phone: draft.guardian_phone.trim() || null,
    });
    setBusy(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setDraft({ ...EMPTY_DRAFT, class_id: draft.class_id });
    await reload();
  }

  function startEdit(student: Student) {
    setEditingId(student.id);
    setEditDraft({
      full_name: student.full_name,
      student_code: student.student_code,
      class_id: student.class_id ?? "",
      guardian_name: student.guardian_name ?? "",
      guardian_phone: student.guardian_phone ?? "",
    });
  }

  async function saveEdit(id: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { error: updateError } = await supabase
      .from("students")
      .update({
        full_name: editDraft.full_name.trim(),
        student_code: editDraft.student_code.trim(),
        class_id: editDraft.class_id || null,
        guardian_name: editDraft.guardian_name.trim() || null,
        guardian_phone: editDraft.guardian_phone.trim() || null,
      })
      .eq("id", id);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setEditingId(null);
    await reload();
  }

  async function importCsv(file: File) {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const text = await file.text();
    const parsed = parseStudentsCsv(text);
    if (parsed.rows.length === 0) {
      setBusy(false);
      setError(parsed.errors[0] ?? "مفيش صفوف في الملف.");
      return;
    }

    const classByName = new Map(classes.map((row) => [row.name.trim().toLowerCase(), row.id]));
    const payload = parsed.rows.map((row) => ({
      school_id: school.schoolId as string,
      full_name: row.full_name,
      student_code: row.student_code,
      class_id: row.class_name ? classByName.get(row.class_name.trim().toLowerCase()) ?? null : null,
      guardian_name: row.guardian_name,
      guardian_phone: row.guardian_phone,
    }));

    let inserted = 0;
    for (let index = 0; index < payload.length; index += 100) {
      const chunk = payload.slice(index, index + 100);
      const { error: insertError } = await supabase.from("students").insert(chunk);
      if (insertError) {
        setError(insertError.message);
        break;
      }
      inserted += chunk.length;
    }
    setBusy(false);
    setMessage(`اتضاف ${inserted} طالب من الملف.`);
    if (fileInput.current) fileInput.current.value = "";
    await reload();
  }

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

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <SectionTitle hint={`${students.length} طالب في المدرسة`}>الطلبة</SectionTitle>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <h3 className="mb-3 text-sm font-bold text-slate-800">ضيف طالب</h3>
          <form onSubmit={addStudent} className="grid gap-3 sm:grid-cols-2">
            <Field label="اسم الطالب">
              <input
                className={inputClass}
                required
                value={draft.full_name}
                onChange={(event) => setDraft({ ...draft, full_name: event.target.value })}
              />
            </Field>
            <Field label="كود الطالب" hint="اللي مطبوع على الكارت.">
              <input
                className={inputClass}
                dir="ltr"
                value={draft.student_code}
                onChange={(event) => setDraft({ ...draft, student_code: event.target.value })}
              />
            </Field>
            <Field label="الفصل">
              <select
                className={inputClass}
                value={draft.class_id}
                onChange={(event) => setDraft({ ...draft, class_id: event.target.value })}
              >
                <option value="">بدون فصل</option>
                {classes.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="اسم ولي الأمر">
              <input
                className={inputClass}
                value={draft.guardian_name}
                onChange={(event) => setDraft({ ...draft, guardian_name: event.target.value })}
              />
            </Field>
            <Field label="رقم ولي الأمر">
              <input
                className={inputClass}
                dir="ltr"
                value={draft.guardian_phone}
                onChange={(event) => setDraft({ ...draft, guardian_phone: event.target.value })}
              />
            </Field>
            <div className="flex items-end">
              <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
                {busy ? "..." : "ضيف الطالب"}
              </button>
            </div>
          </form>
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-bold text-slate-800">استيراد من CSV</h3>
          <p className="text-xs leading-6 text-slate-500">
            الأعمدة: الاسم، الكود، الفصل، اسم ولي الأمر، رقم ولي الأمر. لو مفيش صف عناوين، الترتيب
            ده هو اللي بيتقرأ.
          </p>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            className="mt-3 block w-full text-sm"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) importCsv(file);
            }}
          />
          <p className="mt-2 text-[11px] text-slate-400">
            الفصل لازم يكون موجود بنفس الاسم عشان الطالب يتربط بيه.
          </p>
        </Card>
      </div>

      {error ? (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {message ? (
        <div className="mt-4">
          <Notice tone="success">{message}</Notice>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <input
          className={`${inputClass} max-w-xs`}
          placeholder="بحث بالاسم أو الكود"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          className={`${inputClass} max-w-xs`}
          value={classFilter}
          onChange={(event) => setClassFilter(event.target.value)}
        >
          <option value="">كل الفصول</option>
          {classes.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
        <button type="button" className={ghostButton} onClick={reload} disabled={loading}>
          تحديث
        </button>
      </div>

      <div className="mt-3">
        {loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <EmptyState title="مفيش طلبة" hint="ضيف طالب من الفورم فوق أو استورد ملف CSV." />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="p-3 text-start font-semibold">الاسم</th>
                  <th className="p-3 text-start font-semibold">الكود</th>
                  <th className="p-3 text-start font-semibold">الفصل</th>
                  <th className="p-3 text-start font-semibold">ولي الأمر</th>
                  <th className="p-3 text-start font-semibold">الرقم</th>
                  <th className="p-3 text-center font-semibold">تعديل</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((student) => {
                  const editing = editingId === student.id;
                  return (
                    <tr key={student.id} className="border-t border-slate-100">
                      {editing ? (
                        <>
                          <td className="p-2">
                            <input
                              className={inputClass}
                              value={editDraft.full_name}
                              onChange={(event) =>
                                setEditDraft({ ...editDraft, full_name: event.target.value })
                              }
                            />
                          </td>
                          <td className="p-2">
                            <input
                              className={inputClass}
                              dir="ltr"
                              value={editDraft.student_code}
                              onChange={(event) =>
                                setEditDraft({ ...editDraft, student_code: event.target.value })
                              }
                            />
                          </td>
                          <td className="p-2">
                            <select
                              className={inputClass}
                              value={editDraft.class_id}
                              onChange={(event) =>
                                setEditDraft({ ...editDraft, class_id: event.target.value })
                              }
                            >
                              <option value="">بدون فصل</option>
                              {classes.map((row) => (
                                <option key={row.id} value={row.id}>
                                  {row.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <input
                              className={inputClass}
                              value={editDraft.guardian_name}
                              onChange={(event) =>
                                setEditDraft({ ...editDraft, guardian_name: event.target.value })
                              }
                            />
                          </td>
                          <td className="p-2">
                            <input
                              className={inputClass}
                              dir="ltr"
                              value={editDraft.guardian_phone}
                              onChange={(event) =>
                                setEditDraft({ ...editDraft, guardian_phone: event.target.value })
                              }
                            />
                          </td>
                          <td className="p-2">
                            <div className="flex justify-center gap-1">
                              <button
                                type="button"
                                className="rounded-lg bg-indigo-600 px-2 py-1 text-xs font-semibold text-white"
                                onClick={() => saveEdit(student.id)}
                                disabled={busy}
                              >
                                حفظ
                              </button>
                              <button
                                type="button"
                                className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600"
                                onClick={() => setEditingId(null)}
                              >
                                إلغاء
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-3 font-semibold text-slate-800">{student.full_name}</td>
                          <td className="p-3 text-slate-500" dir="ltr">
                            {student.student_code}
                          </td>
                          <td className="p-3 text-slate-600">{className(student.class_id)}</td>
                          <td className="p-3 text-slate-600">{student.guardian_name ?? "—"}</td>
                          <td className="p-3 text-slate-600" dir="ltr">
                            {student.guardian_phone ?? "—"}
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                              onClick={() => startEdit(student)}
                            >
                              تعديل
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
