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

/** "3 طلاب" style count: Latin digits with the right Arabic plural, so ٥ never reads as 0. */
export function arabicCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

/** Student count in Arabic with Latin digits. */
export function studentsCount(n: number): string {
  return arabicCount(n, "طالب واحد", "طالبين", "طلاب", "طالب");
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

/** "16:00" or "16:00:00" to Arabic 12-hour text: "4:00 م". */
export function arabicTime(value: string): string {
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  if (Number.isNaN(hours)) return value;
  const minutes = (minutesText ?? "00").slice(0, 2);
  const suffix = hours < 12 ? "ص" : "م";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes} ${suffix}`;
}

/** Split "16:30" into picker parts, so a form never shows an English clock. */
export function splitTime(value: string): { hour: number; minute: number; meridiem: "ص" | "م" } {
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText) || 0;
  return {
    hour: hours % 12 === 0 ? 12 : hours % 12,
    minute: Number((minutesText ?? "00").slice(0, 2)) || 0,
    meridiem: hours < 12 ? "ص" : "م",
  };
}

/** Picker parts back to "HH:MM" for the database. */
export function joinTime(hour: number, minute: number, meridiem: "ص" | "م"): string {
  let hours = hour % 12;
  if (meridiem === "م") hours += 12;
  return `${hours.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
}

/** Arabic-Indic and Persian digits typed on an Arabic keyboard -> Latin digits. */
export function toLatinDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, "");
}

/** A phone the way WhatsApp expects it: country code, no leading zero. Egypt (20) by default. */
export function waNumber(raw: string | null | undefined): string {
  let digits = (raw ?? "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("20")) return digits;
  if (digits.startsWith("0")) return "20" + digits.replace(/^0+/, "");
  if (digits.length === 10 && digits.startsWith("1")) return "20" + digits;
  return digits;
}

/**
 * One phone, one shape: an Egyptian mobile stored as 01xxxxxxxxx. Accepts
 * +20, 0020, a missing leading zero or spaces, and returns null for anything
 * that is not a mobile, so a typo never becomes a broken WhatsApp link.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  let digits = (raw ?? "").replace(/[^0-9]/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("20")) digits = digits.slice(2);
  digits = digits.replace(/^0+/, "");
  if (digits.length === 10 && digits.startsWith("1")) return `0${digits}`;
  return null;
}

/** "2026-12" -> "ديسمبر 2026", for month rows on the guardian screen. */
export function monthName(period: string): string {
  const [year, month] = (period ?? "").split("-");
  const index = Number(month) - 1;
  if (!year || Number.isNaN(index) || index < 0 || index > 11) return period ?? "";
  const current = new Date().getFullYear();
  return Number(year) === current ? AR_MONTHS[index] : `${AR_MONTHS[index]} ${year}`;
}

/** One price, one shape: the number first, then the currency in Arabic. */
export const CURRENCY_LABEL: Record<string, string> = { EGP: "ج.م", SAR: "ر.س", USD: "$" };

export function priceText(amount: number | string | null | undefined, currency: string | null | undefined): string | null {
  if (amount === null || amount === undefined || amount === "") return null;
  const value = typeof amount === "number" ? amount : Number(amount);
  if (Number.isNaN(value)) return null;
  const rounded = Math.round(value * 100) / 100;
  return `${rounded.toLocaleString("en-EG", { maximumFractionDigits: 2 })} ${CURRENCY_LABEL[currency ?? "EGP"] ?? currency ?? "ج.م"}`;
}
