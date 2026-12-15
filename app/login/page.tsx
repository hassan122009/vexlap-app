"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { arabicAuthError } from "@/lib/auth-errors";
import { Notice, inputClass, primaryButton } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardianMode, setGuardianMode] = useState(false);
  const [phone, setPhone] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const supabase = getSupabase();
    if (!supabase) {
      setError("التطبيق مش مربوط بقاعدة البيانات. كلم الدعم.");
      return;
    }
    // a guardian signs in with the phone the school has, not an email he never chose
    const identifier = guardianMode
      ? `${phone.replace(/\D/g, "")}@guardians.vexlap.app`
      : email;
    if (guardianMode && phone.replace(/\D/g, "").length < 8) {
      setError("اكتب رقم الموبايل اللي المدرسة مسجلاه.");
      return;
    }
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: identifier, password });
    setBusy(false);
    if (signInError) {
      setError(arabicAuthError(signInError.message));
      return;
    }
    // a guardian has no org: send them to their child's page instead of an empty dashboard
    const { data: membership } = await supabase
      .from("memberships")
      .select("school_id")
      .eq("user_id", (await supabase.auth.getUser()).data.user?.id ?? "")
      .limit(1)
      .maybeSingle();
    router.push(membership ? "/dashboard" : "/child");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <img
          src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`}
          alt="فيكس لاب"
          className="mx-auto mb-3 block h-16 w-16 rounded-2xl"
        />
        <h1 className="text-xl font-extrabold text-fg">دخول حسابك</h1>
        <p className="mt-1 text-sm text-muted">
          {guardianMode
            ? "برقم الموبايل اللي المدرسة مسجلاه، وكلمة السر اللي عملتها."
            : "بإيميلك وكلمة السر اللي سجلت بيهم."}
        </p>

        {!isSupabaseConfigured ? (
          <div className="mt-4">
            <Notice tone="warn">
              Supabase لسه مش مربوط. ضيف <code>NEXT_PUBLIC_SUPABASE_URL</code> و
              <code> NEXT_PUBLIC_SUPABASE_ANON_KEY</code> في <code>.env.local</code>.
            </Notice>
          </div>
        ) : null}

        <form onSubmit={submit} className="mt-5 space-y-3">
          {guardianMode ? (
            <input
              className={inputClass}
              type="tel"
              required
              placeholder="رقم الموبايل"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              dir="ltr"
            />
          ) : (
            <input
              className={inputClass}
              type="email"
              required
              placeholder="الإيميل"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              dir="ltr"
            />
          )}
          <input
            className={inputClass}
            type="password"
            required
            placeholder="كلمة السر"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            dir="ltr"
          />
          <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
            {busy ? "بيدخل..." : "دخول"}
          </button>
        </form>

        {error ? (
          <div className="mt-4">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}

        <button
          type="button"
          className="mt-3 block w-full text-center text-xs font-bold text-accent"
          onClick={() => {
            setGuardianMode((value) => !value);
            setError(null);
          }}
        >
          {guardianMode ? "دخول الموظفين بالإيميل" : "ولي أمر؟ دخول برقم الموبايل"}
        </button>
        <Link href="/recover" className="mt-4 block w-full text-center text-xs font-bold text-accent">
          نسيت كلمة السر؟
        </Link>
        <Link
          href="/family"
          className="mt-4 block w-full rounded-xl border border-line px-4 py-2 text-center text-xs font-bold text-fg"
        >
          دخول ولي الأمر — كود الطالب والرقم السري
        </Link>
        <p className="mt-4 text-sm text-muted">
          مفيش حساب؟{" "}
          <Link href="/onboarding" className="font-semibold text-accent">
            سجّل مدرستك
          </Link>
        </p>
      </div>
    </main>
  );
}
