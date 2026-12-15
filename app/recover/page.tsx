"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, Field, Notice, ghostButton, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { toLatinDigits } from "@/lib/format";

export default function RecoverPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [savedCode, setSavedCode] = useState(false);
  const [downloadedCode, setDownloadedCode] = useState(false);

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
            ده كود الاستعادة الجديد، والكود القديم مبقاش شغال. احفظه قبل ما تدخل.
          </p>
          <div className="mt-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-4 text-center text-2xl font-extrabold tracking-[0.2em] text-fg" dir="ltr">
            {newCode}
          </div>
          <button
            type="button"
            className={`${ghostButton} mt-2 w-full`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(newCode);
                setError(null);
              } catch {
                /* clipboard can be blocked; the code is on screen anyway */
              }
            }}
          >
            انسخ الكود
          </button>
          <div className="mt-2">
            <Notice tone="warn">لو ضاع الكود، اعمل واحد جديد من الإعدادات وانت لسه داخل.</Notice>
          </div>
          <button
            type="button"
            className={`${ghostButton} mt-2 w-full`}
            onClick={() => {
              const canvas = document.createElement("canvas");
              canvas.width = 1000;
              canvas.height = 620;
              const ctx = canvas.getContext("2d");
              if (!ctx) return;
              ctx.fillStyle = "#0b1020";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.fillStyle = "#5b8cff";
              ctx.fillRect(0, 0, canvas.width, 10);
              ctx.direction = "rtl";
              ctx.textAlign = "right";
              ctx.fillStyle = "#ffffff";
              ctx.font = "bold 44px Arial";
              ctx.fillText("فيكس لاب — كود الاستعادة", 940, 120);
              ctx.fillStyle = "#9aa4bf";
              ctx.font = "28px Arial";
              ctx.fillText(email || "", 940, 180);
              ctx.fillStyle = "#ffffff";
              ctx.font = "bold 86px Arial";
              ctx.textAlign = "center";
              ctx.fillText(newCode, 500, 330);
              ctx.textAlign = "right";
              ctx.fillStyle = "#ffb4b4";
              ctx.font = "26px Arial";
              ctx.fillText("لو ضاع الكود ومش قادر تدخل، مفيش طريقة تانية ترجع بيها لوحدك.", 940, 440);
              ctx.fillStyle = "#9aa4bf";
              ctx.font = "22px Arial";
              ctx.fillText("احفظ الصورة دي في مكان آمن. الكود هو طريقك الوحيد لو نسيت كلمة السر.", 940, 500);
              const link = document.createElement("a");
              link.download = "vexlap-recovery-code.png";
              link.href = canvas.toDataURL("image/png");
              link.click();
              setDownloadedCode(true);
            }}
          >
            نزّل الكود صورة
          </button>
          <button
            type="button"
            className={`mt-3 w-full rounded-xl border px-3 py-3 text-sm font-bold ${
              savedCode ? "border-success/60 bg-success/10 text-success" : "border-line text-fg"
            }`}
            onClick={() => setSavedCode((value) => !value)}
          >
            {savedCode ? "✓ حفظت الكود في مكان آمن" : "أنا حفظت الكود في مكان آمن"}
          </button>
          <Link
            href="/login"
            aria-disabled={!savedCode}
            className={`${primaryButton} mt-3 block w-full text-center ${savedCode ? "" : "pointer-events-none opacity-50"}`}
          >
            دخول بكلمة السر الجديدة
          </Link>
          {!savedCode ? (
            <p className="mt-2 text-center text-[11px] text-muted">
              {downloadedCode ? "نزّلت الصورة. علّم على إنك حفظتها عشان تكمل." : "لازم تحفظ الكود الأول قبل ما تكمل."}
            </p>
          ) : null}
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
          <p className="mt-3 border-t border-line/60 pt-3 text-xs leading-6 text-muted">
            ولي أمر؟ حسابك بيتعمل من كود المدرسة، ومفيش إيميل عليه.{" "}
            <Link href="/recover-guardian" className="font-bold text-accent">
              استرجاع حساب ولي الأمر بكود المدرسة
            </Link>
          </p>
        </Card>
      )}
    </main>
  );
}
