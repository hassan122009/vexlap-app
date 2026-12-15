"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Field, Notice, inputClass, primaryButton, ghostButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

export default function JoinPage() {
  const [code, setCode] = useState("");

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
            <form onSubmit={redeem} className="mt-4 space-y-3">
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
                <Notice tone="info">
                  الكود ده بيربط حساب موجود بالطالب. لو المدرسة بعتتلك كود الطالب والرقم السري، ادخل من{" "}
                  <Link href="/family" className="font-bold text-accent">
                    صفحة ولي الأمر
                  </Link>{" "}
                  من غير حساب. وعندك حساب؟{" "}
                  <Link href="/login" className="font-bold text-accent">
                    دخول
                  </Link>
                </Notice>
              ) : null}
              <button
                type="submit"
                className={`${primaryButton} w-full`}
                disabled={busy || signedIn === false}
              >
                {busy ? "..." : "اربط حسابي"}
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
