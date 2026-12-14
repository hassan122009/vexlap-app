/** Turns a backend error into Arabic the person using the app can act on. */
const PATTERNS: [RegExp, string][] = [
  [/duplicate key/i, "في حاجة بنفس الاسم أو الكود موجودة بالفعل. غيّر الاسم أو الكود وجرّب تاني."],
  [/row-level security|permission denied|not allowed/i, "مش مسموح لك تعمل العملية دي."],
  [/violates foreign key/i, "الحاجة اللي بتحاول تستخدمها مش موجودة أو اتشالت."],
  [/JWT|token|session/i, "الجلسة انتهت. سجّل دخول تاني."],
  [/failed to fetch|network/i, "النت فصل. جرّب تاني."],
];

export function arabicError(message: string | null | undefined, fallback = "حصل خطأ. جرّب تاني."): string {
  const raw = (message ?? "").trim();
  if (!raw) return fallback;
  for (const [pattern, text] of PATTERNS) {
    if (pattern.test(raw)) return text;
  }
  // Anything that already reads as Arabic is our own message, so keep it.
  return /[\u0600-\u06FF]/.test(raw) ? raw : fallback;
}
