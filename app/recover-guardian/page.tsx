"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Field, Notice, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

export default function RecoverGuardianPage() {
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("code") ?? "";
    if (fromUrl) setCode(fromUrl.toUpperCase());
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("redeem_guardian_recovery_code", {
      p_code: code.trim().toUpperCase(),
      p_new_password: password,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const result = data as { ok?: boolean; message?: string; email?: string } | null;
    if (!result?.ok) {
      setError(result?.message ?? "مش عارفين نغيّر كلمة السر دلوقتي.");
      return;
    }
    await supabase.auth.signInWithPassword({ email: String(result.email ?? ""), password });
    setDone(true);
    window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/child/`;
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 py-10">
      <div className="mb-5 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-sm font-black text-white">
          V
        </span>
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>
      <Card>
        {done ? (
          <h1 className="text-lg font-extrabold text-fg">اتغيرت كلمة السر</h1>
        ) : (
          <>
            <h1 className="text-lg font-extrabold text-fg">كود استرجاع ولي الأمر</h1>
            <p className="mt-1 text-xs leading-6 text-muted">
              اكتب الكود اللي المدرسة بعتتهولك على واتساب، وكلمة سر جديدة. مفيش إيميل هيتبعت.
            </p>
            <form onSubmit={submit} className="mt-4 space-y-3">
              <Field label="الكود">
                <input
                  className={inputClass}
                  dir="ltr"
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                />
              </Field>
              <Field label="كلمة السر الجديدة" hint="8 حروف على الأقل.">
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
                {busy ? "..." : "غيّر كلمة السر وادخل"}
              </button>
            </form>
            {error ? (
              <div className="mt-3">
                <Notice tone="error">{error}</Notice>
              </div>
            ) : null}
            <p className="mt-4 text-xs text-muted">
              بتدخل بالرقم السري؟{" "}
              <Link href="/family" className="font-semibold text-accent">
                صفحة ولي الأمر
              </Link>
            </p>
          </>
        )}
      </Card>
    </main>
  );
}
