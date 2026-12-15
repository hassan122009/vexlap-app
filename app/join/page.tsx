"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Field, Notice, inputClass, primaryButton, ghostButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { arabicAuthError } from "@/lib/auth-errors";

export default function JoinPage() {
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("code") ?? "";
    if (fromUrl) setCode(fromUrl.toUpperCase());
    const supabase = getSupabase();
    if (!supabase) {
      setSignedIn(false);
      return;
    }
    supabase.auth.getUser().then(({ data }) => setSignedIn(Boolean(data?.user)));
  }, []);

  async function redeem(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("redeem_guardian_invite", {
      p_code: code.trim().toUpperCase(),
    });
    setBusy(false);
    if (rpcError) {
      const map: Record<string, string> = {
        "code not found": "الكود غلط. راجع الكود مع المدرس.",
        "code already used": "الكود ده اتستخدم قبل كده.",
        "code expired": "الكود انتهت صلاحيته. اطلب كود جديد من المدرس.",
        "not authenticated": "سجّل دخول الأول.",
      };
      setError(map[rpcError.message] ?? rpcError.message);
      return;
    }
    setDone(true);
  }

  async function acceptInvite(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("accept_guardian_phone_invite", {
      p_code: code.trim().toUpperCase(),
      p_password: password,
      p_full_name: fullName.trim(),
    });
    if (rpcError) {
      setBusy(false);
      setError(rpcError.message);
      return;
    }
    const result = data as { ok?: boolean; message?: string; existing?: boolean; email?: string } | null;
    if (!result?.ok) {
      setBusy(false);
      setError(result?.message ?? "مش عارفين نربط الحساب دلوقتي.");
      if (result?.existing) setNeedsSignIn(true);
      return;
    }
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: String(result.email ?? ""),
      password,
    });
    setBusy(false);
    if (signInError) {
      setError(arabicAuthError(signInError.message));
      return;
    }
    window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/child/`;
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 py-12">
      <div className="mb-5 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-sm font-black text-white">
          V
        </span>
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>

      <Card>
        {done ? (
          <>
            <h1 className="text-xl font-extrabold text-fg">تم ربط حسابك</h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              بقيت شايف حضور ابنك واشتراكاته.
            </p>
            <Link href="/child" className={`${primaryButton} mt-3 block w-full text-center`}>
              افتح متابعة الطالب
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-xl font-extrabold text-fg">كود متابعة الطالب</h1>
            <p className="mt-1 text-sm leading-6 text-muted">
              اكتب الكود اللي المدرس بعتهولك على واتساب، وهنربط حسابك بالطالب.
            </p>
            <form
              onSubmit={(event) => {
                // a stranger with no session redeems by creating the account; a signed-in visitor links the code
                if (signedIn === false) acceptInvite(event);
                else redeem(event);
              }}
              className="mt-4 space-y-3"
            >
              <Field label="الكود">
                <input
                  className={inputClass}
                  dir="ltr"
                  required
                  maxLength={8}
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="ABC123"
                />
              </Field>
              {signedIn === false ? (
                <>
                  <Notice tone="info">
                    مفيش إيميل ومفيش تأكيد. اكتب اسمك وكلمة سر، والكود هيربطك بابنك على طول. عايز تدخل بالرقم
                    السري بدل حساب؟{" "}
                    <Link href="/family" className="font-bold text-accent">
                      صفحة ولي الأمر
                    </Link>
                  </Notice>
                  <Field label="اسمك">
                    <input
                      className={inputClass}
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                    />
                  </Field>
                  <Field label="كلمة السر" hint="8 حروف على الأقل.">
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
                  {needsSignIn ? (
                    <Notice tone="info">
                      الرقم ده عليه حساب قبل كده.{" "}
                      <Link href="/login" className="font-bold text-accent">
                        سجّل دخول
                      </Link>{" "}
                      وبعدها افتح الكود تاني.
                    </Notice>
                  ) : null}
                </>
              ) : null}
              <button type="submit" className={`${primaryButton} w-full`} disabled={busy || signedIn === null}>
                {busy ? "..." : signedIn === false ? "افتح متابعة ابني" : "اربط حسابي"}
              </button>
              {signedIn === true ? (
                <Link href="/dashboard" className={`${ghostButton} block w-full text-center`}>
                  رجوع
                </Link>
              ) : null}
            </form>
            {error ? (
              <div className="mt-3">
                <Notice tone="error">{error}</Notice>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </main>
  );
}
