"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import DateField from "@/components/DateField";
import CardScanner from "@/components/CardScanner";
import { playSound } from "@/lib/sound";
import SetupNotice from "@/components/SetupNotice";
import {
  Card,
  EmptyState,
  Field,
  Notice,
  SectionTitle,
  Spinner,
  StatusPill,
  ghostButton,
  inputClass,
  primaryButton,
  PageSkeleton,
} from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { listClasses, listRecords, listStudents, markBulk, openSession } from "@/lib/data";
import { termsFor } from "@/lib/org";
import { STATUS_LABELS, STATUS_ORDER, STATUS_ACTIVE, formatArabicDate, studentsCount, todayISO } from "@/lib/format";
import { ar } from "@/lib/org";
import type { AttendanceStatus, ClassRow, Student } from "@/lib/types";

const PERIOD_ORDINALS = ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة"];

interface Mark {
  status: AttendanceStatus;
  method: "card" | "manual";
}

export default function AttendancePage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState("");
  const [period, setPeriod] = useState("1");
  const [slots, setSlots] = useState<{ value: string; label: string }[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [cardUid, setCardUid] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);

  // The period picker reads the class's own timetable, so الحصة الأولى is the first
  // slot it actually has, not a generic list.
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !classId) {
      setSlots([]);
      return;
    }
    let cancelled = false;
    supabase
      .from("sessions")
      .select("starts_at")
      .eq("group_id", classId)
      .order("starts_at", { ascending: true })
      .then(({ data }) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const times: string[] = [];
        for (const row of (data ?? []) as { starts_at: string }[]) {
          const date = new Date(row.starts_at);
          if (Number.isNaN(date.getTime())) continue;
          const key = `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
          if (seen.has(key)) continue;
          seen.add(key);
          times.push(key);
        }
        times.sort((a, b) => {
          const [ah, am] = a.split(":").map(Number);
          const [bh, bm] = b.split(":").map(Number);
          return ah * 60 + am - (bh * 60 + bm);
        });
        setSlots(
          times.map((key, index) => {
            const [hour, minute] = key.split(":").map(Number);
            const suffix = hour < 12 ? "ص" : "م";
            const hour12 = hour % 12 === 0 ? 12 : hour % 12;
            return {
              value: String(index + 1),
              label: `الحصة ${PERIOD_ORDINALS[index] ?? index + 1} — ${hour12}:${String(minute).padStart(2, "0")} ${suffix}`,
            };
          }),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [classId]);

  useEffect(() => {
    setDate(todayISO());
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("class");
    if (fromUrl) setClassId(fromUrl);
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    listClasses(supabase, school.schoolId)
      .then((rows) => {
        setClasses(rows);
        setClassId((current) => current || rows[0]?.id || "");
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [school.schoolId]);

  const loadRoster = useCallback(
    async (targetClassId: string) => {
      const supabase = getSupabase();
      if (!supabase) return;
      setLoading(true);
      setSessionId(null);
      setMarks({});
      setDirty(false);
      try {
        const roster = await listStudents(supabase, school.schoolId as string, targetClassId, { activeOnly: true });
        setStudents(roster);
        setError(null);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [school.schoolId],
  );

  useEffect(() => {
    if (classId) loadRoster(classId);
  }, [classId, loadRoster]);

  async function startSession() {
    const supabase = getSupabase();
    if (!supabase || !classId || !date) return;
    setBusy(true);
    setError(null);
    try {
      const id = await openSession(supabase, classId, date, period);
      setSessionId(id);
      const existing = await listRecords(supabase, id);
      const nextMarks: Record<string, Mark> = {};
      existing.forEach((record) => {
        nextMarks[record.student_id] = { status: record.status, method: record.method };
      });
      setMarks(nextMarks);
      // A student who moved class keeps the attendance he already has here, so the
      // register still shows him for the sessions he actually attended.
      const known = new Set(students.map((student) => student.id));
      const missing = existing.map((record) => record.student_id).filter((studentId) => !known.has(studentId));
      if (missing.length > 0) {
        const { data: extraRows } = await supabase
          .from("students")
          .select("id, school_id, class_id, full_name, student_code, guardian_name, guardian_phone, student_phone, father_phone, mother_phone, active")
          .in("id", missing);
        const extra = ((extraRows ?? []) as Student[]).map((student) => ({ ...student }));
        if (extra.length > 0) {
          setStudents((current) => [
            ...current,
            ...extra.filter((student) => !current.some((row) => row.id === student.id)),
          ]);
        }
      }
      setDirty(false);
      setFlash(`الحصة مفتوحة. اتسجل قبل كده ${studentsCount(existing.length)}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function setStatus(studentId: string, status: AttendanceStatus, method: "card" | "manual" = "manual") {
    setMarks((current) => ({ ...current, [studentId]: { status, method } }));
    setDirty(true);
  }

  function markAllPresent() {
    const next: Record<string, Mark> = { ...marks };
    students.forEach((student) => {
      if (!next[student.id]) next[student.id] = { status: "present", method: "manual" };
    });
    setMarks(next);
    setDirty(true);
  }

  async function save() {
    const supabase = getSupabase();
    if (!supabase || !sessionId) return;
    const records = Object.entries(marks).map(([studentId, mark]) => ({
      student_id: studentId,
      status: mark.status,
      method: mark.method,
    }));
    if (records.length === 0) {
      setFlash("مفيش حد متسجل لسه.");
      return;
    }
    setBusy(true);
    try {
      const saved = await markBulk(supabase, sessionId, records);
      setDirty(false);
      setFlash(`اتحفظ حضور ${studentsCount(saved)}.`);
      playSound("save");
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function applyCardCode(rawUid: string) {
    const supabase = getSupabase();
    const uid = rawUid.trim();
    if (!supabase || !school.schoolId || !uid) return;
    setCardUid("");
    const { data, error: cardError } = await supabase
      .from("cards")
      .select("student_id, status")
      .eq("school_id", school.schoolId)
      .eq("uid", uid)
      .maybeSingle();
    if (cardError) {
      setError(cardError.message);
      return;
    }
    let student = data ? students.find((row) => row.id === data.student_id) : undefined;

    // a printed card may carry the student code itself; accept it when no card row exists
    if (!student) {
      const byCode = students.find(
        (row) => row.student_code.toLowerCase() === uid.toLowerCase(),
      );
      if (byCode) {
        student = byCode;
      } else if (data) {
        setFlash(`الكارت مش تابع ${t.unitTo} الحصة دي.`);
        return;
      } else {
        setFlash(`الكارت ${uid} مش مسجل.`);
        return;
      }
    }
    setStatus(student.id, "present", "card");
    setFlash(`${student.full_name} حاضر بالكارت.`);
    playSound("scan");
    if (sessionId) {
      markBulk(supabase, sessionId, [{ student_id: student.id, status: "present", method: "card" }]).catch(
        (err: Error) => setError(err.message),
      );
    }
  }

  async function scanCard(event: React.FormEvent) {
    event.preventDefault();
    await applyCardCode(cardUid);
  }

  const counts = useMemo(() => {
    const base: Record<AttendanceStatus | "none", number> = {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      none: 0,
    };
    students.forEach((student) => {
      const mark = marks[student.id];
      base[mark ? mark.status : "none"] += 1;
    });
    return base;
  }, [students, marks]);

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

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <SectionTitle hint={date ? formatArabicDate(date) : ""}>الحصة</SectionTitle>
      <a
        href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/register/"}
        className="mb-3 inline-block text-xs font-bold text-link"
      >
        سجل الحضور الشهري
      </a>

      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label={t.unitColumn}>
            <select
              className={inputClass}
              value={classId}
              onChange={(event) => setClassId(event.target.value)}
            >
              {classes.length === 0 ? <option value="">مفيش {t.unitPlural}</option> : null}
              {classes.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="التاريخ">
            <DateField value={date} onChange={setDate} />
          </Field>
          <Field label="الحصة">
            <select
              className={inputClass}
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            >
              {slots.length > 0
                ? slots.map((slot) => (
                    <option key={slot.value} value={slot.value}>
                      {slot.label}
                    </option>
                  ))
                : PERIOD_ORDINALS.map((name, index) => (
                    <option key={index} value={String(index + 1)}>
                      الحصة {name}
                    </option>
                  ))}
            </select>
          </Field>
          <div className="flex items-end">
            <button
              type="button"
              className={`${primaryButton} w-full`}
              onClick={startSession}
              disabled={busy || !classId}
            >
              {sessionId ? "افتح تاني" : "افتح الحصة"}
            </button>
          </div>
        </div>
      </Card>

      {error ? (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {flash ? (
        <div className="mb-4">
          <Notice tone="info">{flash}</Notice>
        </div>
      ) : null}

      {!sessionId ? (
        <EmptyState
          title="مفيش حصة مفتوحة"
          hint={`اختار ${t.unitDef} والتاريخ من فوق، واضغط «افتح الحصة» عشان تبدأ التسجيل.`}
        />
      ) : loading ? (
        <Spinner />
      ) : students.length === 0 ? (
        <EmptyState title={`${t.unitDef} مفيش فيه طلبة`} hint="ضيف الطلبة من صفحة الطلبة الأول." />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            {STATUS_ORDER.map((status) => (
              <div key={status} className="rounded-xl border border-line bg-surface p-3 text-center shadow-sm">
                <div className="text-xs text-muted">{STATUS_LABELS[status]}</div>
                <div className="text-xl font-extrabold text-fg">{counts[status]}</div>
              </div>
            ))}
            <div className="rounded-xl border border-line bg-surface p-3 text-center shadow-sm">
              <div className="text-xs text-muted">لسه</div>
              <div className="text-xl font-extrabold text-fg">{counts.none}</div>
            </div>
          </div>

          <Card className="mb-4">
            <form onSubmit={scanCard} className="flex flex-wrap items-end gap-2">
              <Field label="مسح كارت (NFC / QR)">
                <input
                  className={`${inputClass} min-w-[240px]`}
                  dir="ltr"
                  value={cardUid}
                  onChange={(event) => setCardUid(event.target.value)}
                  placeholder="امسح الكارت أو اكتب الكود + Enter"
                />
              </Field>
              <button type="submit" className={ghostButton}>
                سجّل بالكارت
              </button>
              <button type="button" className={ghostButton} onClick={() => setCameraOpen((open) => !open)}>
                {cameraOpen ? "اقفل الكاميرا" : "امسح بالكاميرا"}
              </button>
              <button type="button" className={ghostButton} onClick={markAllPresent}>
                الباقي حاضر
              </button>
              <button type="button" className={primaryButton} onClick={save} disabled={busy || !dirty}>
                {busy ? "بيحفظ..." : "حفظ"}
              </button>
            </form>
          </Card>

          {cameraOpen ? (
            <div className="mb-4">
              <CardScanner onCode={(code) => applyCardCode(code)} onClose={() => setCameraOpen(false)} />
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-xs text-muted">
                <tr>
                  <th className="p-3 text-start font-semibold">الطالب</th>
                  <th className="p-3 text-start font-semibold">الكود</th>
                  <th className="p-3 text-center font-semibold">الحالة</th>
                  <th className="p-3 text-center font-semibold">التسجيل</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => {
                  const mark = marks[student.id];
                  return (
                    <tr key={student.id} className="border-t border-line/60">
                      <td className="p-3 font-semibold text-fg">{student.full_name}</td>
                      <td className="whitespace-nowrap p-3 text-muted" dir="ltr">
                        {student.student_code}
                      </td>
                      <td className="p-3 text-center">
                        {mark ? <StatusPill status={mark.status} /> : <span className="text-xs text-muted/70">لسه</span>}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap justify-center gap-1">
                          {STATUS_ORDER.map((status) => {
                            const active = mark?.status === status;
                            return (
                              <button
                                key={status}
                                type="button"
                                onClick={() => setStatus(student.id, status)}
                                className={`rounded-lg border px-2 py-1 text-xs font-semibold transition ${
                                  active
                                    ? STATUS_ACTIVE[status]
                                    : "border-line bg-surface text-muted hover:bg-surface-2"
                                }`}
                              >
                                {STATUS_LABELS[status]}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {dirty ? (
            <p className="mt-3 text-xs font-semibold text-warn">فيه تغييرات لسه مااتحفظتش.</p>
          ) : null}
        </>
      )}
    </AppShell>
  );
}
