"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import {
  Card,
  EmptyState,
  Field,
  Notice,
  SectionTitle,
  Spinner,
  inputClass,
  primaryButton,
} from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { listClasses, listStudents } from "@/lib/data";
import { academicYearNow } from "@/lib/format";
import type { ClassRow } from "@/lib/types";

export default function ClassesPage() {
  const school = useSchool();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [year, setYear] = useState("");

  useEffect(() => {
    setYear(academicYearNow());
  }, []);

  const reload = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    try {
      const [classRows, students] = await Promise.all([
        listClasses(supabase, school.schoolId),
        listStudents(supabase, school.schoolId),
      ]);
      setClasses(classRows);
      const nextCounts: Record<string, number> = {};
      students.forEach((student) => {
        if (student.class_id) {
          nextCounts[student.class_id] = (nextCounts[student.class_id] ?? 0) + 1;
        }
      });
      setCounts(nextCounts);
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

  async function addClass(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    const { error: insertError } = await supabase.from("classes").insert({
      school_id: school.schoolId,
      name: name.trim(),
      grade: grade.trim() || null,
      academic_year: year.trim() || academicYearNow(),
    });
    setBusy(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setName("");
    setGrade("");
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
      <SectionTitle hint="الفصل = مجموعة طلبة بتتسجل حضورها مع بعض">الفصول</SectionTitle>

      <Card className="mb-6">
        <form onSubmit={addClass} className="grid gap-3 sm:grid-cols-4">
          <Field label="اسم الفصل">
            <input
              className={inputClass}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="2/1"
            />
          </Field>
          <Field label="الصف">
            <input
              className={inputClass}
              value={grade}
              onChange={(event) => setGrade(event.target.value)}
              placeholder="الصف الثاني الثانوي"
            />
          </Field>
          <Field label="السنة الدراسية">
            <input
              className={inputClass}
              dir="ltr"
              value={year}
              onChange={(event) => setYear(event.target.value)}
            />
          </Field>
          <div className="flex items-end">
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "بيضيف..." : "ضيف فصل"}
            </button>
          </div>
        </form>
        {error ? (
          <div className="mt-3">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}
      </Card>

      {loading ? (
        <Spinner />
      ) : classes.length === 0 ? (
        <EmptyState title="مفيش فصول لسه" hint="ابدأ بفصل واحد، وبعدها ضيف الطلبة عليه." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {classes.map((row) => (
            <div key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-lg font-extrabold text-slate-900">{row.name}</div>
                  <div className="text-xs text-slate-500">{row.grade ?? "بدون صف"}</div>
                </div>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                  {counts[row.id] ?? 0} طالب
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>{row.academic_year}</span>
                <a
                  href={`/attendance?class=${row.id}`}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  سجّل الحضور
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
