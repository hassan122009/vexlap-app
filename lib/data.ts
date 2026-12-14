import type { SupabaseClient } from "@supabase/supabase-js";
import type { AttendanceRecord, AttendanceStatus, ClassRow, SessionSummary, Student } from "./types";

export async function listClasses(supabase: SupabaseClient, schoolId: string): Promise<ClassRow[]> {
  const { data, error } = await supabase
    .from("classes")
    .select("id, school_id, name, grade, academic_year, active")
    .eq("school_id", schoolId)
    .eq("active", true)
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ClassRow[];
}

export async function listStudents(
  supabase: SupabaseClient,
  schoolId: string,
  classId?: string | null,
  options: { activeOnly?: boolean } = {},
): Promise<Student[]> {
  let query = supabase
    .from("students")
    .select("id, school_id, class_id, full_name, student_code, guardian_name, guardian_phone, student_phone, father_phone, mother_phone, active")
    .eq("school_id", schoolId)
    .order("full_name", { ascending: true });
  if (classId) query = query.eq("class_id", classId);
  if (options.activeOnly) query = query.eq("active", true);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as Student[];
}

export async function listRecords(supabase: SupabaseClient, sessionId: string): Promise<AttendanceRecord[]> {
  const { data, error } = await supabase
    .from("attendance_records")
    .select("id, session_id, student_id, status, method, marked_at")
    .eq("session_id", sessionId);
  if (error) throw new Error(error.message);
  return (data ?? []) as AttendanceRecord[];
}

export async function getSessionSummary(
  supabase: SupabaseClient,
  schoolId: string,
  date: string,
): Promise<SessionSummary[]> {
  const { data, error } = await supabase.rpc("session_summary", {
    p_school_id: schoolId,
    p_date: date,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    class_id: String(row.class_id),
    class_name: String(row.class_name ?? ""),
    grade: (row.grade as string | null) ?? null,
    total_students: Number(row.total_students ?? 0),
    present: Number(row.present ?? 0),
    absent: Number(row.absent ?? 0),
    late: Number(row.late ?? 0),
    excused: Number(row.excused ?? 0),
    marked: Number(row.marked ?? 0),
    session_id: (row.session_id as string | null) ?? null,
  }));
}

export async function openSession(
  supabase: SupabaseClient,
  classId: string,
  date: string,
  period: string,
): Promise<string> {
  const { data, error } = await supabase.rpc("open_attendance_session", {
    p_class_id: classId,
    p_date: date,
    p_period: period,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function markBulk(
  supabase: SupabaseClient,
  sessionId: string,
  records: { student_id: string; status: AttendanceStatus; method?: "card" | "manual" }[],
): Promise<number> {
  const { data, error } = await supabase.rpc("mark_attendance_bulk", {
    p_session_id: sessionId,
    p_records: records.map((record) => ({
      student_id: record.student_id,
      status: record.status,
      method: record.method ?? "manual",
    })),
  });
  if (error) throw new Error(error.message);
  return Number(data ?? records.length);
}
