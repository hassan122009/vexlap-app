export type Role = "owner" | "admin" | "assistant" | "supervisor" | "teacher" | "guardian";

export type AttendanceStatus = "present" | "absent" | "late" | "excused";

export interface School {
  id: string;
  name: string;
  slug: string;
  phone: string | null;
  address: string | null;
}

export interface ClassRow {
  id: string;
  school_id: string;
  name: string;
  grade: string | null;
  academic_year: string;
}

export interface Student {
  id: string;
  school_id: string;
  class_id: string | null;
  full_name: string;
  student_code: string;
  guardian_name: string | null;
  guardian_phone: string | null;
  joined_on: string | null;
  student_phone: string | null;
  father_phone: string | null;
  mother_phone: string | null;
  active: boolean;
}

export interface AttendanceSession {
  id: string;
  school_id: string;
  class_id: string;
  session_date: string;
  period: string | null;
  opened_at: string;
  closed_at: string | null;
}

export interface AttendanceRecord {
  id: string;
  session_id: string;
  student_id: string;
  status: AttendanceStatus;
  method: "card" | "manual";
  marked_at: string;
}

export interface SessionSummary {
  class_id: string;
  class_name: string;
  grade: string | null;
  total_students: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  marked: number;
  session_id: string | null;
}

export interface CardRow {
  id: string;
  uid: string;
  student_id: string;
  status: "active" | "lost" | "blocked" | "replaced";
}
