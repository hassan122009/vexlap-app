import type { AttendanceStatus } from "./types";

export const STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: "حاضر",
  absent: "غايب",
  late: "متأخر",
  excused: "بإذن",
};

export const STATUS_ORDER: AttendanceStatus[] = ["present", "absent", "late", "excused"];

export const STATUS_STYLES: Record<AttendanceStatus, string> = {
  present: "bg-emerald-100 text-emerald-800 border-emerald-200",
  absent: "bg-rose-100 text-rose-800 border-rose-200",
  late: "bg-amber-100 text-amber-800 border-amber-200",
  excused: "bg-slate-100 text-slate-700 border-slate-200",
};

export const STATUS_ACTIVE: Record<AttendanceStatus, string> = {
  present: "bg-emerald-600 text-white border-emerald-600",
  absent: "bg-rose-600 text-white border-rose-600",
  late: "bg-amber-500 text-white border-amber-500",
  excused: "bg-slate-600 text-white border-slate-600",
};

/** YYYY-MM-DD in the browser's local timezone. */
export function todayISO(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60 * 1000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

const AR_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const AR_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

/** "الأحد ١٤ ديسمبر ٢٠٢٦" style label from a YYYY-MM-DD string. */
export function formatArabicDate(iso: string): string {
  const [y, m, d] = iso.split("-").map((part) => Number(part));
  if (!y || !m || !d) return iso;
  const date = new Date(y, m - 1, d);
  return `${AR_DAYS[date.getDay()]} ${d} ${AR_MONTHS[m - 1]} ${y}`;
}

export function academicYearNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  // Egyptian school year starts in September.
  return now.getMonth() >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

export function slugify(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0621-\u064A\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 6);
  return base ? `${base}-${suffix}` : `school-${suffix}`;
}
