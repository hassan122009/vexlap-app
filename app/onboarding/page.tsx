"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import SetupNotice from "@/components/SetupNotice";
import { Card, Field, Notice, inputClass, primaryButton } from "@/components/ui";
import { academicYearNow, slugify } from "@/lib/format";

type Step = "loading" | "account" | "school";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [schoolName, setSchoolName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [academicYear, setAcademicYear] = useState("");

  useEffect(() => {
    setAcademicYear(academicYearNow());
    const supabase = getSupabase();
    if (!supabase) {
      setProblem("not-configured");
      setStep("loading");
      return;
    }
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        setFullName((current) => current || (data.user.user_metadata?.full_name as string) || "");
        setStep("school");
      } else {
        setStep("account");
      }
    });
  }, []);

  async function createAccount(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (signUpError) {
      setBusy(false);
      setError(signUpError.message);
      return;
    }
    if (data.session) {
      setBusy(false);
      setStep("school");
      return;
    }
    // Email confirmation is on: try a direct sign-in, otherwise ask for confirm.
    const { data: signInData } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (signInData?.session) {
      setStep("school");
      return;
    }
    setError("بعتنالك إيميل تأكيد. أكده وبعدها سجل دخول وكمّل تسجيل المدرسة.");
  }

  async function createSchool(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("create_school_with_owner", {
      p_name: schoolName.trim(),
      p_slug: slugify(schoolName),
      p_phone: phone.trim() || null,
      p_address: address.trim() || null,
      p_full_name: fullName.trim() || null,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    router.push("/dashboard");
  }

  if (problem) {
    return (
      <main className="mx-auto w-full max-w-md px-5 py-12">
        <SetupNotice problem={problem} />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 py-12">
      <div className="mb-5 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-black text-white">
          V
        </span>
        <span className="font-extrabold text-slate-900">فيكس لاب</span>
      </div>

      {step === "loading" ? (
        <Card>جاري التحميل...</Card>
      ) : step === "account" ? (
        <Card>
          <h1 className="text-xl font-extrabold text-slate-900">اعمل حساب المدرسة</h1>
          <p className="mt-1 text-sm text-slate-600">
            الإيميل ده هو اللي هتدخل بيه، وهيبقى مالك المدرسة.
          </p>
          <form onSubmit={createAccount} className="mt-5 space-y-3">
            <Field label="اسمك">
              <input
                className={inputClass}
                required
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="مثال: حسن حجازي"
              />
            </Field>
            <Field label="الإيميل">
              <input
                className={inputClass}
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field label="كلمة السر" hint="٨ حروف على الأقل.">
              <input
                className={inputClass}
                type="password"
                required
                minLength={8}
                dir="ltr"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "بيتسجل..." : "التالي"}
            </button>
          </form>
          {error ? (
            <div className="mt-4">
              <Notice tone={error.includes("تأكيد") ? "info" : "error"}>{error}</Notice>
            </div>
          ) : null}
          <p className="mt-4 text-sm text-slate-600">
            عندك حساب؟{" "}
            <Link href="/login" className="font-semibold text-indigo-600">
              دخول
            </Link>
          </p>
        </Card>
      ) : (
        <Card>
          <h1 className="text-xl font-extrabold text-slate-900">بيانات المدرسة</h1>
          <p className="mt-1 text-sm text-slate-600">
            خطوة واحدة كمان، وبعدها تضيف الفصول والطلبة.
          </p>
          <form onSubmit={createSchool} className="mt-5 space-y-3">
            <Field label="اسم المدرسة">
              <input
                className={inputClass}
                required
                value={schoolName}
                onChange={(event) => setSchoolName(event.target.value)}
                placeholder="مثال: مدرسة النور الثانوية"
              />
            </Field>
            <Field label="رقم التواصل">
              <input
                className={inputClass}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                dir="ltr"
                placeholder="01xxxxxxxxx"
              />
            </Field>
            <Field label="العنوان">
              <input
                className={inputClass}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="المدينة / الحي"
              />
            </Field>
            <Field label="السنة الدراسية">
              <input
                className={inputClass}
                value={academicYear}
                onChange={(event) => setAcademicYear(event.target.value)}
                dir="ltr"
              />
            </Field>
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "بيتحفظ..." : "افتح لوحة المدرسة"}
            </button>
          </form>
          {error ? (
            <div className="mt-4">
              <Notice tone="error">{error}</Notice>
            </div>
          ) : null}
        </Card>
      )}
    </main>
  );
}
