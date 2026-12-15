"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, Field, Notice, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

export default function ResetPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("كلمتين السر مش زي بعض.");
      return;
    }
    if (password.length < 8) {
      setError("كلمة السر لازم ٨ حروف على الأقل.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc("redeem_reset_code", {
      p_email: email.trim(),
      p_code: code.trim(),
      p_password: password,
    });
    setBusy(false);
    const result = data as { ok?: boolean; message?: string; email?: string } | null;
    if (rpcError || !result?.ok) {
      setError(rpcError?.message ?? result?.message ?? "مش عارفين نغيّر كلمة السر دلوقتي.");
      return;
    }
    setDone(result.email ?? "");
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 py-10">
      <div className="mb-5 flex items-center gap-2">
        <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>
      <Card>
        {done ? (
          <>
            <h1 className="text-lg font-extrabold text-fg">اتغيرت كلمة السر</h1>
            <p className="mt-1 text-sm leading-6 text-muted">
              ادخل بإيميلك <span dir="ltr">{done}</span> وكلمة السر الجديدة اللي كتبتها.
            </p>
            <Link href="/login" className={`${primaryButton} mt-4 block w-full text-center`}>
              تسجيل الدخول
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-lg font-extrabold text-fg">كود إعادة تعيين كلمة السر</h1>
            <p className="mt-1 text-xs leading-6 text-muted">
              اكتب إيميلك والكود اللي المؤسسة بعتتهولك، واختار كلمة سر جديدة بنفسك. محدش هيعرفها غيرك.
            </p>
            <form onSubmit={submit} className="mt-4 space-y-3">
              <Field label="الإيميل" hint="نفس الإيميل اللي بتدخل بيه.">
                <input
                  className={inputClass}
                  type="email"
                  dir="ltr"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                />
              </Field>
              <Field label="الكود">
                <input
                  className={inputClass}
                  dir="ltr"
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="A1B2C3D4E5F6"
                />
              </Field>
              <Field label="كلمة السر الجديدة" hint="٨ حروف على الأقل.">
                <input
                  className={inputClass}
                  type="password"
                  dir="ltr"
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <Field label="تأكيد كلمة السر">
                <input
                  className={inputClass}
                  type="password"
                  dir="ltr"
                  required
                  minLength={8}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </Field>
              <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
                {busy ? "..." : "غيّر كلمة السر"}
              </button>
            </form>
            {error ? (
              <div className="mt-3">
                <Notice tone="error">{error}</Notice>
              </div>
            ) : null}
            <p className="mt-4 text-xs text-muted">
              <Link href="/login" className="font-bold text-accent">
                رجوع لتسجيل الدخول
              </Link>
            </p>
          </>
        )}
      </Card>
    </main>
  );
}
