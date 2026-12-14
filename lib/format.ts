import type { AttendanceStatus } from "./types";

export const STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: "حاضر",
  absent: "غايب",
  late: "متأخر",
  excused: "بإذن",
};

export const STATUS_ORDER: AttendanceStatus[] = ["present", "absent", "late", "excused"];

export const STATUS_STYLES: Record<AttendanceStatus, string> = {
  present: "border-success/35 bg-success/15 text-success",
  absent: "border-danger/35 bg-danger/15 text-danger",
  late: "border-warn/35 bg-warn/15 text-warn",
  excused: "border-line bg-surface-2 text-muted",
};

export const STATUS_ACTIVE: Record<AttendanceStatus, string> = {
  present: "border-success bg-success text-white",
  absent: "border-danger bg-danger text-white",
  late: "border-warn bg-warn text-white",
  excused: "border-muted bg-muted text-white",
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
