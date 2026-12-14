/** Supabase auth errors arrive in English; the product speaks Arabic. */
export function arabicAuthError(message: string): string {
  const text = (message ?? "").toLowerCase();
  if (text.includes("rate limit") || text.includes("too many")) {
    return "الحد المسموح من إيميلات التأكيد خلص دلوقتي. استنى شوية وجرب تاني، أو كلم الدعم.";
  }
  if (text.includes("invalid email") || text.includes("unable to validate email")) {
    return "الإيميل مش صحيح. راجع الكتابة وجرب تاني.";
  }
  if (text.includes("invalid login credentials")) {
    return "الإيميل أو كلمة السر غلط.";
  }
  if (text.includes("email not confirmed")) {
    return "الإيميل لسه مش متأكد. افتح رسالة التأكيد الأول، أو اطلب من الإدارة تقفل التأكيد.";
  }
  if (text.includes("user already registered") || text.includes("already been registered")) {
    return "الإيميل ده معمول بيه حساب قبل كده. جرّب تسجيل الدخول.";
  }
  if (text.includes("password should be at least")) {
    return "كلمة السر قصيرة. لازم ٨ حروف على الأقل.";
  }
  if (text.includes("database error")) {
    return "في مشكلة في السيرفر. جرب تاني بعد شوية.";
  }
  if (text.includes("network") || text.includes("failed to fetch")) {
    return "النت قطع. راجع الاتصال وجرب تاني.";
  }
  if (text.includes("signups not allowed")) {
    return "التسجيل مقفول على المشروع ده دلوقتي.";
  }
  return "حصلت مشكلة ومقدرناش نكمل. جرب تاني، ولو استمرت كلم الدعم.";
}
