"use client";

import { createPortal } from "react-dom";
import { playSound } from "@/lib/sound";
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
  PageSkeleton,
} from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { ar, termsFor } from "@/lib/org";
import { arabicError } from "@/lib/errors";
import { formatArabicDate, normalizePhone, studentsCount, waNumber } from "@/lib/format";
import { canUse } from "@/lib/permissions";
import { listClasses, listStudents } from "@/lib/data";
import { parseStudentsCsv } from "@/lib/csv";
import type { ClassRow, Student } from "@/lib/types";

interface Draft {
  full_name: string;
  student_code: string;
  class_id: string;
  student_phone: string;
  father_phone: string;
  mother_phone: string;
  guardian_name: string;
  guardian_phone: string;
  joined_on: string;
}

const EMPTY_DRAFT: Draft = {
  full_name: "",
  student_code: "",
  class_id: "",
  student_phone: "",
  father_phone: "",
  mother_phone: "",
  guardian_name: "",
  guardian_phone: "",
  joined_on: "",
};

/** The app's own address, whatever host it is served from today. */
function appLink(path: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}${base}${path}`;
}

export default function StudentsPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [importResult, setImportResult] = useState<string | null>(null);
  const [preview, setPreview] = useState<
    {
      full_name: string;
      student_code: string;
      class_id: string | null;
      class_name: string | null;
      guardian_name: string | null;
      guardian_phone: string | null;
      phone_bad: boolean;
      joined_on: string | null;
      ok: boolean;
      reason?: string;
    }[] | null
  >(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);
  const fileInput = useRef<HTMLInputElement>(null);
  const [csvName, setCsvName] = useState<string | null>(null);
  const [dupWarning, setDupWarning] = useState<string | null>(null);
  const [linkedStudents, setLinkedStudents] = useState<Set<string>>(new Set());
  const [invite, setInvite] = useState<{ studentId: string; code: string } | null>(null);
  const [guardianPin, setGuardianPin] = useState<{ studentId: string; pin: string } | null>(null);
  const [askPhone, setAskPhone] = useState<{ studentId: string; name: string; phone: string } | null>(null);
  const [recovery, setRecovery] = useState<{ studentId: string; code: string } | null>(null);
  const [codesMenu, setCodesMenu] = useState<string | null>(null);
  const [moreMenu, setMoreMenu] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(100);
  const [report, setReport] = useState<{ studentId: string; url: string } | null>(null);
  const [detail, setDetail] = useState<{ student: Student } | null>(null);
  const [detailRows, setDetailRows] = useState<
    { id: string; session_id: string; status: string; marked_at: string; session_date: string | null }[]
  >([]);
  const dupConfirmed = useRef(false);

  const reload = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    try {
      const [studentRows, classRows, linkRows] = await Promise.all([
        listStudents(supabase, school.schoolId),
        listClasses(supabase, school.schoolId),
        supabase.rpc("guardian_accounts_overview", { p_school_id: school.schoolId }),
      ]);
      setStudents(studentRows);
      setClasses(classRows);
      setLinkedStudents(
        new Set(
          ((linkRows.data ?? []) as { student_id: string; account_id: string | null }[])
            .filter((row) => row.account_id)
            .map((row) => row.student_id),
        ),
      );
      setError(null);
    } catch (err) {
      setError(arabicError((err as Error).message));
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

  useEffect(() => {
    setDrawn(100);
  }, [classFilter, search]);

  const className = useCallback(
    (classId: string | null) => classes.find((row) => row.id === classId)?.name ?? "—",
    [classes],
  );

  function exportCsv() {
    const header = ["الاسم", "الكود", t.unitColumn, "اسم ولي الأمر", "رقم ولي الأمر", "الحالة"];
    const lines = [header.join(",")];
    for (const student of students) {
      lines.push(
        [
          `"${student.full_name.replace(/"/g, '""')}"`,
          student.student_code,
          `"${className(student.class_id).replace(/"/g, '""')}"`,
          `"${(student.guardian_name ?? "").replace(/"/g, '""')}"`,
          student.guardian_phone ?? "",
          student.active ? "نشط" : "موقوف",
        ].join(","),
      );
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "الطلبة.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function addStudent(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    if (!draft.class_id) {
      setError(`اختار ${t.unit} الطالب الأول.`);
      return;
    }
    setBusy(true);
    setMessage(null);
    setError(null);

    const phones = [draft.student_phone, draft.father_phone, draft.mother_phone, draft.guardian_phone]
      .map((value) => value.trim())
      .filter(Boolean);
    if (phones.length > 0 && !dupConfirmed.current) {
      const { data: samePhone } = await supabase
        .from("students")
        .select("full_name, student_phone, guardian_phone")
        .eq("school_id", school.schoolId)
        .or(
          phones
            .flatMap((phone) => [`student_phone.eq.${phone}`, `guardian_phone.eq.${phone}`])
            .join(","),
        )
        .limit(3);
      if (samePhone && samePhone.length > 0) {
        const names = (samePhone as { full_name: string }[]).map((row) => row.full_name).join("، ");
        setDupWarning(`الرقم ده مستخدم قبل كده مع: ${names}. أضيف الطالب برضه؟`);
        setBusy(false);
        return;
      }
    }

    // A code has to be short enough to print on a card and type at the scanner, so it is digits, not the name.
    const randomCode = () => String(Math.floor(100000 + Math.random() * 900000));
    const baseCode = draft.student_code.trim() || randomCode();
    const payload = {
      school_id: school.schoolId,
      full_name: draft.full_name.trim(),
      class_id: draft.class_id,
      student_phone: cleanPhone(draft.student_phone),
      father_phone: cleanPhone(draft.father_phone),
      mother_phone: cleanPhone(draft.mother_phone),
      guardian_name: draft.guardian_name.trim() || null,
      guardian_phone: cleanPhone(draft.guardian_phone),
      joined_on: draft.joined_on || null,
    };

    const typedCode = draft.student_code.trim() !== "";
    let insertError: { code?: string; message: string } | null = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = attempt === 0 ? baseCode : randomCode();
      const { error } = await supabase.from("students").insert({ ...payload, student_code: code });
      insertError = error;
      if (!error) break;
      if (error.code !== "23505") break;
      if (typedCode) break;
    }
    setBusy(false);
    if (insertError) {
      setError(
        insertError.code === "23505" && typedCode
          ? `الكود ${baseCode} مستخدم بالفعل في ${t.orgDef}. غيّره، أو سيب خانة الكود فاضية وأنا أولّد واحد.`
          : arabicError(insertError.message),
      );
      return;
    }
    setDupWarning(null);
    dupConfirmed.current = false;
    const addedName = draft.full_name.trim();
    setDraft({ ...EMPTY_DRAFT, class_id: draft.class_id });
    await reload();
    playSound("tick");
    setMessage(`اتضاف ${addedName} — تقدر تسجله حاضر من صفحة الحضور.`);
  }

  function startEdit(student: Student) {
    setEditingId(student.id);
    setEditDraft({
      full_name: student.full_name,
      student_code: student.student_code,
      class_id: student.class_id ?? "",
      student_phone: student.student_phone ?? "",
      father_phone: student.father_phone ?? "",
      mother_phone: student.mother_phone ?? "",
      guardian_name: student.guardian_name ?? "",
      guardian_phone: student.guardian_phone ?? "",
      joined_on: student.joined_on ?? "",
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
        student_phone: cleanPhone(editDraft.student_phone),
        father_phone: cleanPhone(editDraft.father_phone),
        mother_phone: cleanPhone(editDraft.mother_phone),
        guardian_name: editDraft.guardian_name.trim() || null,
        guardian_phone: cleanPhone(editDraft.guardian_phone),
        joined_on: editDraft.joined_on || null,
      })
      .eq("id", id);
    setBusy(false);
    if (updateError) {
      setError(
        updateError.code === "23505"
          ? `الكود ${editDraft.student_code.trim()} مستخدم بالفعل لطالب تاني في ${t.orgDef}.`
          : arabicError(updateError.message),
      );
      return;
    }
    setEditingId(null);
    await reload();
    playSound("tick");
    setMessage("التعديلات اتحفظت.");
  }

  async function openDetail(student: Student) {
    const supabase = getSupabase();
    if (!supabase) return;
    setDetail({ student });
    setDetailRows([]);
    const { data, error: readError } = await supabase
      .from("attendance_records")
      .select("id, session_id, status, marked_at, attendance_sessions(session_date)")
      .eq("student_id", student.id)
      .order("marked_at", { ascending: false })
      .limit(30);
    if (readError) {
      setError(readError.message);
      return;
    }
    setDetailRows(
      ((data ?? []) as Record<string, unknown>[]).map((row) => {
        const session = (Array.isArray(row.attendance_sessions) ? row.attendance_sessions[0] : row.attendance_sessions) as
          | { session_date?: string }
          | null;
        return {
          id: String(row.id),
          session_id: String(row.session_id),
          status: String(row.status),
          marked_at: String(row.marked_at),
          session_date: session?.session_date ?? null,
        };
      }),
    );
  }

  async function setStatus(sessionId: string, studentId: string, status: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("mark_attendance_bulk", {
      p_session_id: sessionId,
      p_records: [{ student_id: studentId, status, method: "manual" }],
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setDetailRows((rows) =>
      rows.map((row) => (row.session_id === sessionId ? { ...row, status } : row)),
    );
  }

  async function makeReport(student: Student) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("create_report_link", { p_student_id: student.id });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const base = `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/report/`;
    setReport({ studentId: student.id, url: `${base}?token=${data}` });
  }

  async function makeGuardianPin(student: Student) {
    const supabase = getSupabase();
    if (!supabase) return;
    const ok = window.confirm(
      `هيتعمل رقم سري جديد لولي أمر ${student.full_name}، والرقم القديم والجلسات المفتوحة بيه هتبطل. نكمل؟`,
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("set_guardian_pin", { p_student_id: student.id });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setGuardianPin({ studentId: student.id, pin: String(data ?? "") });
  }

  async function makeInvite(student: Student) {
    const supabase = getSupabase();
    if (!supabase) return;
    if (!student.guardian_phone) {
      setAskPhone({ studentId: student.id, name: student.full_name, phone: "" });
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("create_guardian_invite", {
      p_student_id: student.id,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setInvite({ studentId: student.id, code: String(data) });
  }

  async function makeRecoveryCode(student: Student) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("create_guardian_recovery_code", {
      p_student_id: student.id,
    });
    setBusy(false);
    if (rpcError) {
      if (rpcError.message.includes("معملش حساب")) {
        setError(`${student.full_name} لسه من غير حساب. كود الدعوة هو طريق الدخول، وبيتعمل من قائمة أكواد ولي الأمر.`);
        return;
      }
      setError(rpcError.message);
      return;
    }
    setRecovery({ studentId: student.id, code: String(data ?? "") });
  }

  async function savePhoneAndInvite() {
    const supabase = getSupabase();
    if (!supabase || !askPhone) return;
    const phone = askPhone.phone.trim();
    if (phone.length < 8) {
      setError("اكتب رقم ولي أمر سليم.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("students")
      .update({ guardian_phone: phone })
      .eq("id", askPhone.studentId);
    if (updateError) {
      setBusy(false);
      setError(arabicError(updateError.message));
      return;
    }
    const { data, error: rpcError } = await supabase.rpc("create_guardian_invite", {
      p_student_id: askPhone.studentId,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setInvite({ studentId: askPhone.studentId, code: String(data) });
    setAskPhone(null);
    await reload();
  }

  async function toggleActive(student: Student) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { error: updateError } = await supabase
      .from("students")
      .update({ active: !student.active })
      .eq("id", student.id);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await reload();
  }

  /** A mobile is stored as 01xxxxxxxxx; anything else is kept exactly as typed. */
  function cleanPhone(raw: string): string | null {
    const typed = raw.trim();
    if (!typed) return null;
    return normalizePhone(typed) ?? typed;
  }

  /** The quiet line under a phone field when the number is not an Egyptian mobile. */
  function phoneNote(raw: string): string | undefined {
    const typed = raw.trim();
    if (!typed || normalizePhone(typed)) return undefined;
    return "ده مش رقم موبايل مصري، هيتسجل زي ما هو والواتساب مش هيشتغل عليه.";
  }

  function buildPreview(text: string, existing: { full_name: string; student_code: string | null }[]) {
    const parsed = parseStudentsCsv(text);
    const classByName = new Map(classes.map((row) => [row.name.trim().toLowerCase(), row.id]));
    const existingCodes = new Set(existing.map((row) => (row.student_code ?? "").trim().toLowerCase()).filter(Boolean));
    const existingNames = new Set(existing.map((row) => row.full_name.trim().toLowerCase()));
    const seenCodes = new Set<string>();
    const seenNames = new Set<string>();
    const rows = parsed.rows.map((row) => {
      const code = row.student_code.trim();
      const nameKey = row.full_name.trim().toLowerCase();
      const codeKey = code.toLowerCase();
      const classId = row.class_name ? classByName.get(row.class_name.trim().toLowerCase()) ?? null : null;
      let reason: string | undefined;
      if (!classId) reason = row.class_name ? `${t.unit} "${row.class_name}" مش موجود` : `${t.unit} مش محدد`;
      else if (existingCodes.has(codeKey)) reason = "الكود موجود عندك بالفعل";
      else if (existingNames.has(nameKey)) reason = "الاسم موجود عندك بالفعل";
      else if (seenCodes.has(codeKey)) reason = "الكود مكرر جوه القائمة";
      else if (seenNames.has(nameKey)) reason = "الاسم مكرر جوه القائمة";
      if (!reason) {
        seenCodes.add(codeKey);
        seenNames.add(nameKey);
      }
      return {
        full_name: row.full_name,
        student_code: code,
        class_id: classId,
        class_name: row.class_name,
        guardian_name: row.guardian_name,
        guardian_phone: row.guardian_phone,
        phone_bad: row.phone_bad,
        joined_on: row.joined_on,
        ok: !reason,
        reason,
      };
    });
    return { rows, errors: parsed.errors };
  }

  async function reviewImport(text: string) {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const { data, error: readError } = await supabase
      .from("students")
      .select("full_name, student_code")
      .eq("school_id", school.schoolId);
    setBusy(false);
    if (readError) {
      setError(arabicError(readError.message));
      return;
    }
    setImportResult(null);
    const built = buildPreview(text, (data ?? []) as { full_name: string; student_code: string | null }[]);
    if (built.rows.length === 0) {
      setPreview(null);
      setError(built.errors[0] ?? "مفيش صفوف في القائمة.");
      return;
    }
    setPreview(built.rows);
  }

  async function importCsv(file: File) {
    await reviewImport(await file.text());
    if (fileInput.current) fileInput.current.value = "";
  }

  async function commitPreview() {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !preview) return;
    const usable = preview.filter((row) => row.ok);
    const skipped = preview.length - usable.length;
    if (usable.length === 0) {
      setImportResult(`مفيش حاجة تتحفظ. اتخطى ${studentsCount(skipped)}.`);
      return;
    }
    setBusy(true);
    setError(null);
    const payload = usable.map((row) => ({
      school_id: school.schoolId as string,
      full_name: row.full_name,
      student_code: row.student_code,
      class_id: row.class_id,
      guardian_name: row.guardian_name,
      guardian_phone: row.guardian_phone,
      joined_on: row.joined_on,
    }));
    let inserted = 0;
    for (let index = 0; index < payload.length; index += 100) {
      const chunk = payload.slice(index, index + 100);
      const { error: insertError } = await supabase.from("students").insert(chunk);
      if (insertError) {
        setError(arabicError(insertError.message));
        setBusy(false);
        await reload();
        return;
      }
      inserted += chunk.length;
    }
    setBusy(false);
    setPreview(null);
    setPasteText("");
    setImportResult(
      skipped > 0 ? `اتضاف ${studentsCount(inserted)}. اتخطى ${studentsCount(skipped)}.` : `اتضاف ${studentsCount(inserted)}.`,
    );
    await reload();
  }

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
  if (!canUse(school, "students")) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <Notice tone="warn">
          <span className="font-bold">مش عندك صلاحية الطلبة.</span> الحساب ده مسموح له يسجل الحضور بس. لو محتاج تضيف طلبة أو تعدل بياناتهم، المالك أو الأدمن يقدر يفعّلها من شاشة الفريق.
        </Notice>
      </AppShell>
    );
  }

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <div className="flex items-center justify-between">
        <SectionTitle hint={studentsCount(students.length)}>الطلبة</SectionTitle>
        <div className="flex items-center gap-3">
          <a href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/guardians/"} className="text-xs font-bold text-link">
            أولياء الأمور
          </a>
          <button
            type="button"
            className={`${primaryButton} lg:hidden`}
            onClick={() => {
              setShowAdd(true);
              window.setTimeout(() => {
                document.getElementById("add-student-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }, 60);
            }}
          >
            + أضف طالب
          </button>
        </div>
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
          placeholder="بحث بالاسم أو الكود أو الرقم"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          className={`${inputClass} max-w-xs`}
          value={classFilter}
          onChange={(event) => setClassFilter(event.target.value)}
        >
          <option value="">كل {t.unitPluralDef}</option>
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
          school.role === "teacher" ? (
            <EmptyState
              title="مفيش فصول مسندة لك"
              hint="إدارة المدرسة لسه ما حددتش فصولك، فمفيش طلبة بتظهر لك. كلّم مكتب المدرسة وهو يسندلك فصولك."
              illustration="people"
            />
          ) : (
            <EmptyState title="مفيش طلبة" hint="اضغط + أضف طالب فوق، أو استورد ملف CSV." />
          )
        ) : (
          <div className="space-y-2">
            {visible.slice(0, drawn).map((student) => {
              const editing = editingId === student.id;
              if (editing) {
                return (
                  <div key={student.id} className="rounded-2xl border border-accent/50 bg-surface p-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        className={inputClass}
                        value={editDraft.full_name}
                        onChange={(event) => setEditDraft({ ...editDraft, full_name: event.target.value })}
                      />
                      <div className="flex items-center gap-2">
                        <input
                          className={inputClass}
                          dir="ltr"
                          value={editDraft.student_code}
                          onChange={(event) => setEditDraft({ ...editDraft, student_code: event.target.value })}
                        />
                        <button
                          type="button"
                          className="shrink-0 rounded-lg border border-line px-2 py-1 text-[10px] font-bold text-muted"
                          onClick={() =>
                            setEditDraft({
                              ...editDraft,
                              student_code: String(Math.floor(100000 + Math.random() * 900000)),
                            })
                          }
                        >
                          ولّد كود جديد
                        </button>
                      </div>
                      <select
                        className={inputClass}
                        value={editDraft.class_id}
                        onChange={(event) => setEditDraft({ ...editDraft, class_id: event.target.value })}
                      >
                        <option value="">بدون {t.unit}</option>
                        {classes.map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.name}
                          </option>
                        ))}
                      </select>
                      <input
                        className={inputClass}
                        value={editDraft.guardian_name}
                        onChange={(event) => setEditDraft({ ...editDraft, guardian_name: event.target.value })}
                      />
                      <div>
                        <input
                          className={inputClass}
                          dir="ltr"
                          value={editDraft.guardian_phone}
                          onChange={(event) => setEditDraft({ ...editDraft, guardian_phone: event.target.value })}
                        />
                        {phoneNote(editDraft.guardian_phone) ? (
                          <div className="mt-1 text-[10px] leading-4 text-muted">{phoneNote(editDraft.guardian_phone)}</div>
                        ) : null}
                      </div>
                      <input
                        type="date"
                        className={inputClass}
                        dir="ltr"
                        title="تاريخ الانضمام"
                        value={editDraft.joined_on}
                        onChange={(event) => setEditDraft({ ...editDraft, joined_on: event.target.value })}
                      />
                    </div>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        className="rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-white"
                        onClick={() => saveEdit(student.id)}
                        disabled={busy}
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-muted"
                        onClick={() => setEditingId(null)}
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={student.id}
                  className={`flex flex-wrap items-start gap-3 rounded-2xl border px-3 py-3 ${
                    student.active ? "border-line bg-surface" : "border-line/40 bg-surface/50 opacity-70"
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-2/25 text-sm font-extrabold text-fg">
                    {student.full_name.trim().charAt(0)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-fg">{student.full_name}</div>
                    <div className="truncate text-[11px] text-muted">{className(student.class_id)}</div>
                    {student.guardian_name ? (
                      <div className="truncate text-[11px] text-muted">ولي الأمر: {student.guardian_name}</div>
                    ) : null}
                    {student.guardian_phone ? (
                      <div className="text-[11px] text-muted" dir="ltr">
                        {student.guardian_phone}
                      </div>
                    ) : null}
                    <div className="text-[11px] text-muted">
                      كود الطالب: <span dir="ltr">{student.student_code}</span>
                    </div>
                    <div className={`break-words text-[10px] font-bold leading-tight ${linkedStudents.has(student.id) ? "text-success" : "text-muted/70"}`}>
                      {linkedStudents.has(student.id)
                        ? "ولي الأمر مربوط بالتطبيق"
                        : student.guardian_phone
                          ? "مفيش حساب لولي الأمر على التطبيق"
                          : "مفيش بيانات ولي أمر"}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <button
                      type="button"
                      className="rounded-xl bg-accent px-2.5 py-1.5 text-[11px] font-bold text-white"
                      onClick={() => openDetail(student)}
                    >
                      الحضور
                    </button>
                    <button
                      type="button"
                      className="rounded-xl border border-line px-2.5 py-1.5 text-[11px] font-bold text-muted"
                      onClick={() => setMoreMenu(moreMenu === student.id ? null : student.id)}
                    >
                      المزيد
                    </button>
                  </div>
                  {moreMenu === student.id ? createPortal(
                    <div
                      className="fixed inset-0 z-50 flex items-end bg-black/60 p-3 pb-24"
                      onClick={() => setMoreMenu(null)}
                    >
                      <div
                        className="w-full rounded-2xl border border-line bg-surface p-3"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="mb-2 flex items-center justify-between px-1">
                          <div className="text-sm font-bold text-fg">{student.full_name}</div>
                          <button type="button" className="text-xs font-bold text-muted" onClick={() => setMoreMenu(null)}>
                            إغلاق
                          </button>
                        </div>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm font-bold text-fg"
                          onClick={() => {
                            setMoreMenu(null);
                            startEdit(student);
                          }}
                        >
                          <span>تعديل بيانات الطالب</span>
                          <span className="text-[11px] font-bold text-muted">الاسم والكود</span>
                        </button>
                        <button
                          type="button"
                          className="mt-2 flex w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm font-bold text-fg"
                          onClick={() => {
                            setMoreMenu(null);
                            makeReport(student);
                          }}
                        >
                          <span>تقرير لولي الأمر</span>
                          <span className="text-[11px] font-bold text-muted">لينك يتبعت</span>
                        </button>
                        <button
                          type="button"
                          className="mt-2 flex w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm font-bold text-fg"
                          onClick={() => {
                            setMoreMenu(null);
                            setCodesMenu(codesMenu === student.id ? null : student.id);
                          }}
                        >
                          <span>أكواد ولي الأمر</span>
                          <span className="text-[11px] font-bold text-muted">دخول ولي الأمر</span>
                        </button>
                        <button
                          type="button"
                          className={`mt-2 flex w-full items-center justify-between rounded-xl border px-3 py-3 text-sm font-bold ${
                            student.active ? "border-danger/40 text-danger" : "border-success/40 text-success"
                          }`}
                          onClick={() => {
                            setMoreMenu(null);
                            toggleActive(student);
                          }}
                        >
                          <span>{student.active ? "إيقاف الطالب" : "تفعيل الطالب"}</span>
                          <span className="text-[11px] font-bold text-muted">مش بيتشال</span>
                        </button>
                      </div>
                    </div>,
                    document.body
                  ) : null}
                  {codesMenu === student.id ? (() => {
                    const hasPhone = Boolean(student.guardian_phone);
                    const hasAccount = linkedStudents.has(student.id);
                    const state = !hasPhone
                      ? "من غير رقم ولي أمر"
                      : hasAccount
                        ? "ولي الأمر عنده حساب على التطبيق"
                        : "عنده رقم ولسه من غير حساب";
                    return (
                      <div className="mt-2 w-full basis-full rounded-xl border border-line/70 bg-surface-2 px-3 py-2">
                        <div className="text-[11px] font-bold text-fg">{state}</div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {!hasPhone ? (
                            <button
                              type="button"
                              className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                              onClick={() => {
                                setCodesMenu(null);
                                setAskPhone({ studentId: student.id, name: student.full_name, phone: "" });
                              }}
                            >
                              أضف رقم ولي الأمر
                            </button>
                          ) : !hasAccount ? (
                            <button
                              type="button"
                              className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                              disabled={busy}
                              onClick={() => {
                                setCodesMenu(null);
                                makeInvite(student);
                              }}
                            >
                              اعمل كود دعوة
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                              disabled={busy}
                              onClick={() => {
                                setCodesMenu(null);
                                makeRecoveryCode(student);
                              }}
                            >
                              كود استرجاع
                            </button>
                          )}
                        </div>
                        {hasPhone && !hasAccount ? (
                          <button
                            type="button"
                            className="mt-2 text-[11px] font-bold text-link underline decoration-accent/40 underline-offset-4"
                            disabled={busy}
                            onClick={() => {
                              setCodesMenu(null);
                              makeGuardianPin(student);
                            }}
                          >
                            أو رقم سري للدخول من غير حساب
                          </button>
                        ) : null}
                        {hasPhone && !hasAccount ? (
                          <div className="mt-2 text-[10px] leading-5 text-muted">
                            كود الاسترجاع يشتغل بعد ما ولي الأمر يعمل حساب. دلوقتي ابعتهوله كود الدعوة أو الرقم السري.
                          </div>
                        ) : null}
                        {!hasPhone ? (
                          <div className="mt-2 text-[10px] leading-5 text-muted">
                            من غير رقم مفيش كود ينفع. أضف الرقم الأول، وبعدها الأكواد تظهر.
                          </div>
                        ) : null}
                      </div>
                    );
                  })() : null}
                  {report && report.studentId === student.id ? (
                    <div className="mt-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2">
                      <div className="text-[11px] text-muted">لينك تقرير الطالب (صالح 30 يوم)</div>
                      <div className="mt-1 break-all text-[11px] text-fg" dir="ltr">
                        {report.url}
                      </div>
                      <div className="mt-2 text-[11px] text-muted" dir="ltr">
                        {waNumber(student.guardian_phone) ? `wa.me/${waNumber(student.guardian_phone)}` : "مفيش رقم ولي أمر مسجل"}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <a
                          href={`https://wa.me/${waNumber(student.guardian_phone)}?text=${encodeURIComponent(`تقرير ${student.full_name}: ${report.url}`)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          ابعت على واتساب
                        </a>
                        <button
                          type="button"
                          className="rounded-xl border border-danger/50 px-3 py-1.5 text-[11px] font-bold text-danger"
                          onClick={async () => {
                            const supabase = getSupabase();
                            if (!supabase) return;
                            const { error: rpcError } = await supabase.rpc("revoke_report_link", {
                              p_student_id: student.id,
                            });
                            if (rpcError) {
                              setError(rpcError.message);
                              return;
                            }
                            setReport(null);
                            setMessage("اتلغى لينك التقرير.");
                          }}
                        >
                          إلغاء اللينك
                        </button>
                        <button
                          type="button"
                          className="rounded-xl border border-line px-3 py-1.5 text-[11px] font-bold text-muted"
                          onClick={() => setReport(null)}
                        >
                          إغلاق
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {guardianPin && guardianPin.studentId === student.id ? (
                    <div className="mt-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2">
                      <div className="text-[11px] text-muted">الرقم السري لولي الأمر (6 أرقام، بيتغير لو عملت واحد جديد)</div>
                      <div className="mt-1 text-lg font-extrabold tracking-[0.3em] text-fg" dir="ltr">
                        {guardianPin.pin}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <a
                          href={`https://wa.me/${waNumber(student.guardian_phone)}?text=${encodeURIComponent(
                            `السلام عليكم، ده كود متابعة ${student.full_name} على فيكس لاب: كود الطالب ${student.student_code} والرقم السري ${guardianPin.pin}
افتح اللينك: ${appLink("/family/")}`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          ابعت على واتساب
                        </a>
                        <button
                          type="button"
                          className="rounded-xl border border-line px-3 py-1.5 text-[11px] font-bold text-muted"
                          onClick={() => setGuardianPin(null)}
                        >
                          إغلاق
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {askPhone && askPhone.studentId === student.id ? (
                    <div className="mt-2 w-full basis-full rounded-xl border border-warn/50 bg-warn/10 px-3 py-2">
                      <div className="text-[11px] font-bold text-fg">
                        مفيش رقم ولي أمر ل{askPhone.name}. اكتبه هنا وهنعمله كود على طول.
                      </div>
                      <div className="mt-2 flex gap-2">
                        <input
                          className={`${inputClass} flex-1`}
                          dir="ltr"
                          inputMode="tel"
                          value={askPhone.phone}
                          onChange={(event) => setAskPhone({ ...askPhone, phone: event.target.value })}
                        />
                        <button
                          type="button"
                          className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                          disabled={busy}
                          onClick={savePhoneAndInvite}
                        >
                          احفظ واعمل الكود
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {recovery && recovery.studentId === student.id ? (
                    <div className="mt-2 w-full basis-full rounded-xl border border-warn/50 bg-warn/10 px-3 py-2">
                      <div className="text-[11px] text-muted">كود استرجاع حساب ولي الأمر (مرة واحدة، 7 أيام)</div>
                      <div className="mt-1 text-lg font-extrabold tracking-widest text-fg" dir="ltr">
                        {recovery.code}
                      </div>
                      <div className="mt-1 text-[11px] leading-6 text-danger">
                        ابعته لولي أمر {student.full_name} بس. اللي معاه يغيّر كلمة السر ويشوف الطالب.
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <a
                          href={`https://wa.me/${waNumber(student.guardian_phone)}?text=${encodeURIComponent(
                            `السلام عليكم، كود استرجاع حساب ${student.full_name} على فيكس لاب: ${recovery.code}
افتح اللينك: ${appLink(`/recover-guardian/?code=${recovery.code}`)}`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          ابعت على واتساب
                        </a>
                        <button
                          type="button"
                          className="rounded-xl border border-line px-3 py-1.5 text-[11px] font-bold text-muted"
                          onClick={() => setRecovery(null)}
                        >
                          إغلاق
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {invite && invite.studentId === student.id ? (
                    <div className="mt-2 w-full basis-full rounded-xl border border-accent/40 bg-accent/10 px-3 py-2">
                      <div className="text-[11px] text-muted">كود دعوة ولي الأمر (صالح 7 أيام، مرة واحدة)</div>
                      <div className="mt-1 text-lg font-extrabold tracking-widest text-fg" dir="ltr">
                        {invite.code}
                      </div>
                      <div className="mt-1 text-[11px] leading-6 text-danger">
                        الكود ده هو المفتاح: اللي معاه بيفتح حضور {student.full_name} ودرجاته. ابعته لولي الأمر بس، ولو بعته بالغلط الغيه من هنا.
                      </div>
                      <div className="mt-2 text-[11px] text-muted" dir="ltr">
                        {waNumber(student.guardian_phone) ? `wa.me/${waNumber(student.guardian_phone)}` : "مفيش رقم ولي أمر مسجل"}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <a
                          href={`https://wa.me/${waNumber(student.guardian_phone)}?text=${encodeURIComponent(
                            `السلام عليكم، ده كود متابعة ${student.full_name} على فيكس لاب: ${invite.code}
افتح اللينك وسجّل بالكود: ${appLink(`/join/?code=${invite.code}`)}`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          ابعت على واتساب
                        </a>
                        <button
                          type="button"
                          className="rounded-xl border border-danger/50 px-3 py-1.5 text-[11px] font-bold text-danger"
                          disabled={busy}
                          onClick={async () => {
                            const supabase = getSupabase();
                            if (!supabase) return;
                            setBusy(true);
                            const { error: rpcError } = await supabase.rpc("revoke_guardian_invite_by_code", {
                              p_code: invite.code,
                            });
                            setBusy(false);
                            if (rpcError) {
                              setError(rpcError.message);
                              return;
                            }
                            setInvite(null);
                            setMessage("اتلغى الكود. مبقاش شغال.");
                          }}
                        >
                          الغي الكود
                        </button>
                        <button
                          type="button"
                          className="rounded-xl border border-line px-3 py-1.5 text-[11px] font-bold text-muted"
                          onClick={() => setInvite(null)}
                        >
                          إغلاق
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
            {visible.length > drawn ? (
              <button type="button" className={`${ghostButton} w-full`} onClick={() => setDrawn((value) => value + 100)}>
                شوف {visible.length - drawn} كمان · من {visible.length} طالب
              </button>
            ) : null}
          </div>
        )}
      </div>
      {detail ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3">
          <div className="max-h-[80vh] w-full overflow-y-auto rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-fg">حضور {detail.student.full_name}</div>
              <button type="button" className="text-xs font-bold text-muted" onClick={() => setDetail(null)}>
                إغلاق
              </button>
            </div>
            {detailRows.length === 0 ? (
              <div className="mt-3 text-xs text-muted">مفيش حصص متسجلة للطالب ده.</div>
            ) : (
              <ul className="mt-3 space-y-2">
                {detailRows.map((row) => (
                  <li key={row.id} className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-2">
                    <div className="text-[11px] text-muted" dir="ltr">
                      {formatArabicDate(row.session_date ?? row.marked_at.slice(0, 10))}
                    </div>
                    <select
                      className={`${inputClass} max-w-[9rem] text-xs`}
                      value={row.status}
                      disabled={busy}
                      onChange={(event) => setStatus(row.session_id, detail.student.id, event.target.value)}
                    >
                      <option value="present">حاضر</option>
                      <option value="absent">غايب</option>
                      <option value="late">متأخر</option>
                      <option value="excused">بإذن</option>
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div id="add-student-card" className="scroll-mt-20">
        <Card>
          <h3 className="mb-3 text-sm font-bold text-fg">أضف طالب</h3>
          <form
            id="add-student-form"
            onSubmit={addStudent}
            className={`${showAdd ? "grid" : "hidden lg:grid"} gap-3 sm:grid-cols-2`}
          >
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
            <Field label={t.unitName} hint={classes.length === 0 ? `اعمل ${t.unit} الأول من شاشة ${t.screen}.` : undefined}>
              <select
                className={inputClass}
                required
                value={draft.class_id}
                onChange={(event) => setDraft({ ...draft, class_id: event.target.value })}
              >
                <option value="">اختار {t.unit}</option>
                {classes.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="رقم الطالب" hint="لو الطالب معاه موبايل.">
              <input
                className={inputClass}
                dir="ltr"
                inputMode="tel"
                value={draft.student_phone}
                onChange={(event) => setDraft({ ...draft, student_phone: event.target.value })}
              />
            </Field>
            <Field label="رقم الأب">
              <input
                className={inputClass}
                dir="ltr"
                inputMode="tel"
                value={draft.father_phone}
                onChange={(event) => setDraft({ ...draft, father_phone: event.target.value })}
              />
            </Field>
            <Field label="رقم الأم">
              <input
                className={inputClass}
                dir="ltr"
                inputMode="tel"
                value={draft.mother_phone}
                onChange={(event) => setDraft({ ...draft, mother_phone: event.target.value })}
              />
            </Field>
            <Field label="اسم ولي الأمر">
              <input
                className={inputClass}
                value={draft.guardian_name}
                onChange={(event) => setDraft({ ...draft, guardian_name: event.target.value })}
              />
            </Field>
            <Field label="رقم ولي الأمر" hint={phoneNote(draft.guardian_phone)}>
              <input
                className={inputClass}
                dir="ltr"
                value={draft.guardian_phone}
                onChange={(event) => setDraft({ ...draft, guardian_phone: event.target.value })}
              />
            </Field>
            <Field label="تاريخ الانضمام" hint="اختياري. سيبه فاضي لو بياخد الشهر كامل من أوله.">
              <input
                type="date"
                className={inputClass}
                dir="ltr"
                value={draft.joined_on}
                onChange={(event) => setDraft({ ...draft, joined_on: event.target.value })}
              />
            </Field>
            <div className="flex items-end">
              <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
                {busy ? "..." : "أضف الطالب"}
              </button>
            </div>
            {dupWarning ? (
              <div className="sm:col-span-2">
                <Notice tone="info">{dupWarning}</Notice>
                <button
                  type="button"
                  className={`${ghostButton} mt-2 w-full`}
                  disabled={busy}
                  onClick={() => {
                    dupConfirmed.current = true;
                    setDupWarning(null);
                    (document.getElementById("add-student-form") as HTMLFormElement | null)?.requestSubmit();
                  }}
                >
                  أيوه، ضيفه
                </button>
              </div>
            ) : null}
          </form>
        </Card>
        </div>

        <Card>
          <h3 className="mb-3 text-sm font-bold text-fg">تصدير الطلبة</h3>
          <p className="text-xs leading-6 text-muted">
            ملف CSV بنفس أعمدة الاستيراد، يفتح في إكسل بالعربي.
          </p>
          <button type="button" className={`${ghostButton} mt-3 w-full`} onClick={exportCsv} disabled={students.length === 0}>
            نزّل ملف الطلبة
          </button>
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-bold text-fg">استيراد من CSV</h3>
          <p className="text-xs leading-6 text-muted">
            الأعمدة: الاسم، الكود، {t.unitColumn}، اسم ولي الأمر، رقم ولي الأمر. لو مفيش صف عناوين، الترتيب
            ده هو اللي بيتقرأ.
          </p>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                setCsvName(file.name);
                importCsv(file);
              }
            }}
          />
          <button
            type="button"
            className={`${ghostButton} mt-3 w-full`}
            onClick={() => fileInput.current?.click()}
            disabled={busy}
          >
            اختار ملف CSV
          </button>
          {csvName ? <div className="mt-2 text-[11px] text-muted">الملف: {csvName}</div> : null}

          <div className="mt-3 border-t border-line/60 pt-3">
            <Field label="أو الصق قائمة الطلبة">
              <textarea
                className={`${inputClass} min-h-24`}
                placeholder={"الاسم، الكود، الفصل، اسم ولي الأمر، رقم ولي الأمر"}
                value={pasteText}
                onChange={(event) => setPasteText(event.target.value)}
              />
            </Field>
            <p className="mt-1 text-[10px] leading-5 text-muted">
              كل سطر طالب. {t.unitDef} مطلوب، والكود لو مش موجود بيتعمل من الاسم.
            </p>
            <button
              type="button"
              className={`${ghostButton} mt-2 w-full`}
              disabled={busy || pasteText.trim() === ""}
              onClick={() => reviewImport(pasteText)}
            >
              راجع القائمة قبل الحفظ
            </button>
            {importResult ? (
              <div className="mt-2">
                <Notice tone="success">{importResult}</Notice>
              </div>
            ) : null}
          </div>
          <p className="mt-2 text-[11px] text-muted/70">
            {t.unitDef} لازم يكون موجود بنفس الاسم عشان الطالب يتربط بيه.
          </p>
        </Card>
      </div>

      {preview ? (
        <Card className="mt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-fg">مراجعة قبل الحفظ</h3>
            <button type="button" className="text-xs font-bold text-muted" onClick={() => setPreview(null)}>
              إلغاء
            </button>
          </div>
          <p className="mt-1 text-[11px] text-muted">
            هيتضاف {studentsCount(preview.filter((row) => row.ok).length)} · هيتخطى{' '}
            {studentsCount(preview.filter((row) => !row.ok).length)}
            {preview.some((row) => row.phone_bad) ? (
              <span className="text-warn">
                {' '}
                · {preview.filter((row) => row.phone_bad).length} رقم ولي أمر مش مقروء
              </span>
            ) : null}
          </p>
          <button
            type="button"
            className={`${primaryButton} mt-3 w-full`}
            disabled={busy || preview.every((row) => !row.ok)}
            onClick={commitPreview}
          >
            أضف {preview.filter((row) => row.ok).length} طالب
          </button>
          <ul className="mt-2 space-y-1">
            {preview.slice(0, 40).map((row, index) => (
              <li key={`${row.student_code}-${index}`} className="flex items-start justify-between gap-2 rounded-xl border border-line/60 px-2 py-1.5">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-bold text-fg">{row.full_name}</div>
                  <div className="truncate text-[10px] text-muted" dir="ltr">
                    {row.student_code}
                  </div>
                  <div className="truncate text-[10px] text-muted">{row.class_name ?? "—"}</div>
                  {row.phone_bad ? (
                    <div className="text-[10px] font-bold text-warn">رقم ولي الأمر مش مقروء، هيتسجل من غير رقم</div>
                  ) : null}
                </div>
                <span className={`shrink-0 text-[10px] font-bold ${row.ok ? "text-success" : "text-danger"}`}>
                  {row.ok ? "هيتضاف" : row.reason}
                </span>
              </li>
            ))}
          </ul>
          {preview.length > 40 ? (
            <p className="mt-2 text-[11px] text-muted">
              شايف أول 40 صف من {preview.length}. الباقي بيتحفظ زي ما هو.
            </p>
          ) : null}
        </Card>
      ) : null}
    </AppShell>
  );
}
