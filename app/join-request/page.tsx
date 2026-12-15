"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, Field, Notice, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

export default function JoinRequestPage() {
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("request_join", { p_slug: slug.trim() });
    setBusy(false);
    const result = data as { ok?: boolean; message?: string; school?: string } | null;
    if (rpcError || !result?.ok) {
      setError(rpcError?.message ?? result?.message ?? "مش عارفين نبعت الطلب دلوقتي.");
      return;
    }
    setSent(result.school ?? "");
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 py-10">
      <div className="mb-5 flex items-center gap-2">
        <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>
      <Card>
        {sent ? (
          <>
            <h1 className="text-lg font-extrabold text-fg">طلبك وصل</h1>
            <p className="mt-1 text-sm leading-6 text-muted">
              طلب انضمامك لـ{sent} مستني موافقة المدرسة. مش هتشوف أي بيانات قبل ما يتم قبولك، ولو اترفض مش هتعرف تدخل.
            </p>
            <Link href="/dashboard" className={`${primaryButton} mt-4 block w-full text-center`}>
              تمام
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-lg font-extrabold text-fg">اطلب الانضمام لمؤسسة</h1>
            <p className="mt-1 text-xs leading-6 text-muted">
              اكتب كود المؤسسة اللي مكتبها قالك عليه. الطلب هيقعد مستني لحد ما المالك أو الأدمن يوافق، ومش هتشوف أي
              بيانات قبل كده.
            </p>
            <form onSubmit={submit} className="mt-4 space-y-3">
              <Field label="كود المؤسسة" hint="زي اسم المؤسسة بالإنجليزي، من غير مسافات.">
                <input
                  className={inputClass}
                  dir="ltr"
                  required
                  value={slug}
                  onChange={(event) => setSlug(event.target.value)}
                  placeholder="el-nour-school"
                />
              </Field>
              <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
                {busy ? "..." : "ابعت الطلب"}
              </button>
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
