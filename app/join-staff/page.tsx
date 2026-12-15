"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Field, Notice, Spinner, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

interface InviteInfo {
  ok?: boolean;
  school?: string;
  role?: string;
  used?: boolean;
  expired?: boolean;
}

const ROLE_LABEL: Record<string, string> = { admin: "أدمن", teacher: "مدرس", assistant: "مساعد" };

export default function JoinStaffPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    const value = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(value);
    if (!supabase || !value) {
      setLoading(false);
      return;
    }
    supabase
      .rpc("staff_invite_info", { p_token: value })
      .then(({ data, error: rpcError }) => {
        if (rpcError) setError(rpcError.message);
        else setInfo((data as InviteInfo) ?? null);
        setLoading(false);
      });
  }, []);

  async function join(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("public_accept_staff_invite", {
      p_token: token,
      p_full_name: fullName.trim(),
      p_email: email.trim(),
      p_password: password,
    });
    if (rpcError) {
      setBusy(false);
      setError(rpcError.message);
      return;
    }
    const result = data as { ok?: boolean; message?: string; email?: string } | null;
    if (!result?.ok) {
      setBusy(false);
      setError(result?.message ?? "مش عارفين نكمل الدعوة.");
      return;
    }
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: (result.email ?? email).trim(),
      password,
    });
    setBusy(false);
    if (signInError) {
      setError("اتعمل حسابك. سجل دخول من صفحة الدخول بنفس الإيميل وكلمة السر.");
      return;
    }
    router.push("/dashboard");
  }

  return (
    <main className="mx-auto w-full max-w-md px-5 py-10">
      <div className="mb-5 flex items-center gap-2">
        <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>

      {loading ? (
        <Spinner />
      ) : !info?.ok ? (
        <Card>
          <div className="text-sm font-bold text-fg">الدعوة مش شغالة</div>
          <p className="mt-1 text-xs text-muted">اطلب من المالك دعوة جديدة.</p>
          <Link href="/login" className={`${primaryButton} mt-3 block w-full text-center`}>
            دخول
          </Link>
        </Card>
      ) : info.used ? (
        <Card>
          <div className="text-sm font-bold text-fg">الدعوة دي اتستخدمت</div>
          <p className="mt-1 text-xs text-muted">لو ده حسابك، سجل دخول عادي.</p>
          <Link href="/login" className={`${primaryButton} mt-3 block w-full text-center`}>
            دخول
          </Link>
        </Card>
      ) : info.expired ? (
        <Card>
          <div className="text-sm font-bold text-fg">الدعوة انتهت</div>
          <p className="mt-1 text-xs text-muted">اطلب من المالك دعوة جديدة.</p>
        </Card>
      ) : (
        <Card>
          <h1 className="text-lg font-extrabold text-fg">انضم لمدرسة {info.school}</h1>
          <p className="mt-1 text-xs leading-6 text-muted">
            هتكون {ROLE_LABEL[info.role ?? ""] ?? info.role}. اكتب اسمك وإيميلك وكلمة سر، وهتدخل على طول.
          </p>
          <form onSubmit={join} className="mt-4 grid gap-3">
            <Field label="اسمك">
              <input className={inputClass} required value={fullName} onChange={(event) => setFullName(event.target.value)} />
            </Field>
            <Field label="الإيميل">
              <input className={inputClass} dir="ltr" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field label="كلمة السر" hint="8 حروف على الأقل.">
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
              {busy ? "..." : "انضم"}
            </button>
          </form>
          {error ? <div className="mt-3"><Notice tone="error">{error}</Notice></div> : null}
        </Card>
      )}
    </main>
  );
}
