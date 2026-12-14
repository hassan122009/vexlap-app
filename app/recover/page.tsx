"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, Field, Notice, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { toLatinDigits } from "@/lib/format";

export default function RecoverPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("public_recover", {
      p_email: email.trim(),
      p_code: toLatinDigits(code).trim().toUpperCase(),
      p_new_password: password,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const result = data as { ok?: boolean; message?: string; recovery_code?: string } | null;
    if (!result?.ok) {
      setError(result?.message ?? "مش عارفين نغيّر كلمة السر دلوقتي.");
      return;
    }
    setNewCode(result.recovery_code ?? "");
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 py-10">
      <div className="mb-5 flex items-center gap-2">
        <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>

      {newCode ? (
        <Card>
          <h1 className="text-lg font-extrabold text-fg">اتغيرت كلمة السر</h1>
          <p className="mt-1 text-xs leading-6 text-muted">
            ده كود الاستعادة الجديد. الكود القديم مبقاش شغال، فاحفظ الجديد.
          </p>
          <div className="mt-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-4 text-center text-2xl font-extrabold tracking-[0.2em] text-fg" dir="ltr">
            {newCode}
          </div>
          <Link href="/login" className={`${primaryButton} mt-4 block w-full text-center`}>
            دخول بكلمة السر الجديدة
          </Link>
        </Card>
      ) : (
        <Card>
          <h1 className="text-lg font-extrabold text-fg">نسيت كلمة السر</h1>
          <p className="mt-1 text-xs leading-6 text-muted">
            اكتب إيميلك، وكود الاستعادة اللي أخدته وقت التسجيل، وكلمة سر جديدة. مفيش إيميل هيتبعت.
          </p>
          <form onSubmit={submit} className="mt-4 grid gap-3">
            <Field label="الإيميل">
              <input className={inputClass} dir="ltr" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field label="كود الاستعادة">
              <input className={inputClass} dir="ltr" required value={code} onChange={(event) => setCode(event.target.value)} />
            </Field>
            <Field label="كلمة السر الجديدة" hint="8 حروف على الأقل.">
              <input
                className={inputClass}
                dir="ltr"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "..." : "غيّر كلمة السر"}
            </button>
          </form>
          {error ? <div className="mt-3"><Notice tone="error">{error}</Notice></div> : null}
          <p className="mt-4 text-xs text-muted">
            فاكر كلمة السر؟{" "}
            <Link href="/login" className="font-semibold text-accent">
              دخول
            </Link>
          </p>
        </Card>
      )}
    </main>
  );
}
