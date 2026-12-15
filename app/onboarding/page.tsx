"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import SetupNotice from "@/components/SetupNotice";
import { Card, Field, Notice, ghostButton, inputClass, primaryButton } from "@/components/ui";
import { academicYearNow, slugify } from "@/lib/format";
import { arabicAuthError } from "@/lib/auth-errors";
import { ORG_LABELS, termsFor, type OrgType } from "@/lib/org";

type Step = "loading" | "account" | "recovery" | "type" | "school";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [savedCode, setSavedCode] = useState(false);
  const [downloadedCode, setDownloadedCode] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [orgType, setOrgType] = useState<OrgType>("school");
  const t = termsFor(orgType);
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
    supabase.auth.getUser().then(async ({ data }) => {
      if (data?.user) {
        setFullName((current) => current || (data.user.user_metadata?.full_name as string) || "");
        setStep("type");
        // a second org defaults to the kind this account already runs
        const { data: rows } = await supabase
          .from("memberships")
          .select("schools(org_type, created_at)")
          .eq("user_id", data.user.id);
        const existing = ((rows ?? []) as { schools?: { org_type?: string } | { org_type?: string }[] | null }[])
          .map((row) => (Array.isArray(row.schools) ? row.schools[0] : row.schools))
          .find((row) => row?.org_type);
        if (existing?.org_type) setOrgType(existing.org_type as OrgType);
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
    // The account is created and confirmed on the server, so no confirmation mail is involved.
    const { data: created, error: signUpError } = await supabase.rpc("public_signup", {
      p_email: email.trim(),
      p_password: password,
      p_full_name: fullName.trim(),
    });
    if (signUpError) {
      setBusy(false);
      setError(arabicAuthError(signUpError.message));
      return;
    }
    const result = created as { ok?: boolean; message?: string; recovery_code?: string } | null;
    if (!result?.ok) {
      setBusy(false);
      setError(result?.message ?? "مش عارفين نعمل الحساب دلوقتي. جرّب تاني.");
      return;
    }
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (signInError) {
      setError(arabicAuthError(signInError.message));
      return;
    }
    if (result.recovery_code) {
      setRecoveryCode(result.recovery_code);
      setStep("recovery");
      return;
    }
    setStep("type");
  }

  async function createSchool(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { data: createdOrg, error: rpcError } = await supabase.rpc("create_school_with_owner", {
      p_name: schoolName.trim(),
      p_slug: slugify(schoolName),
      p_phone: phone.trim() || null,
      p_address: address.trim() || null,
      p_full_name: fullName.trim() || null,
      p_org_type: orgType,
    });
    setBusy(false);
    if (rpcError) {
      setError(arabicAuthError(rpcError.message));
      return;
    }
    const newId = typeof createdOrg === "string" ? createdOrg : (createdOrg as { id?: string } | null)?.id;
    try {
      if (newId) window.localStorage.setItem("vexlap.org", newId);
    } catch {
      // storage blocked: the dashboard still says which org was created
    }
    router.push(`/dashboard?new=${encodeURIComponent(schoolName.trim())}`);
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
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-sm font-black text-white">
          V
        </span>
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>

      {step === "loading" ? (
        <Card>جاري التحميل...</Card>
      ) : step === "account" ? (
        <Card>
          <h1 className="text-xl font-extrabold text-fg">اعمل حسابك</h1>
          <p className="mt-1 text-sm text-muted">
            الإيميل ده هو اللي هتدخل بيه، وأنت هتبقى صاحب الحساب. نوع الحساب هتختاره في الخطوة الجاية.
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
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "بيتسجل..." : "التالي"}
            </button>
          </form>
          {error ? (
            <div className="mt-4">
              <Notice tone={error.includes("تأكيد") ? "info" : "error"}>{error}</Notice>
            </div>
          ) : null}
          <p className="mt-4 text-sm text-muted">
            عندك حساب؟{" "}
            <Link href="/login" className="font-semibold text-accent">
              دخول
            </Link>
          </p>
        </Card>
      ) : step === "recovery" ? (
        <Card>
          <h1 className="text-xl font-extrabold text-fg">كود الاستعادة بتاعك</h1>
          <p className="mt-1 text-sm leading-6 text-muted">
            احفظ الكود ده في مكان آمن. لو نسيت كلمة السر، هو الطريقة الوحيدة ترجع بيها من غير إيميل.
          </p>
          <div className="mt-4 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-4 text-center text-2xl font-extrabold tracking-[0.2em] text-fg" dir="ltr">
            {recoveryCode}
          </div>
          <button
            type="button"
            className={`${ghostButton} mt-2 w-full`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(recoveryCode);
                setError(null);
              } catch {
                /* clipboard can be blocked; the code is on screen anyway */
              }
            }}
          >
            انسخ الكود
          </button>
          <div className="mt-2">
            <Notice tone="warn">
              لو ضاع الكود، اعمل واحد جديد من الإعدادات وانت لسه داخل.
            </Notice>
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
              ctx.fillStyle = "#0b1020";
              ctx.fillStyle = "#ffffff";
              ctx.font = "bold 86px Arial";
              ctx.textAlign = "center";
              ctx.fillText(recoveryCode, 500, 330);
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
          <button
            type="button"
            className={`${primaryButton} mt-4 w-full`}
            disabled={!savedCode}
            onClick={() => setStep("type")}
          >
            كمّل
          </button>
          {!savedCode ? (
            <p className="mt-2 text-center text-[11px] text-muted">
              {downloadedCode ? "نزّلت الصورة. علّم على إنك حفظتها عشان تكمل." : "لازم تحفظ الكود الأول قبل ما تكمل."}
            </p>
          ) : null}
        </Card>
      ) : step === "type" ? (
        <Card>
          <h1 className="text-xl font-extrabold text-fg">إيه نوع حسابك؟</h1>
          <p className="mt-1 text-sm text-muted">
            ده اللي بيحدد المصطلحات في البرنامج: المدرسة بتشوف فصول، والسنتر أو المدرس الخصوصي بيشوف مجموعات.
          </p>
          <div className="mt-4 space-y-2">
            {(Object.keys(ORG_LABELS) as OrgType[]).map((key) => {
              const active = orgType === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setOrgType(key)}
                  className={`w-full rounded-2xl border p-4 text-start transition ${
                    active ? "border-accent bg-accent/10" : "border-line bg-surface-2"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-extrabold ${active ? "text-accent" : "text-fg"}`}>
                      {ORG_LABELS[key].title}
                    </span>
                    {active ? <span className="text-xs text-accent">مختار</span> : null}
                  </div>
                  <div className="mt-1 text-xs leading-5 text-muted">{ORG_LABELS[key].body}</div>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={`${primaryButton} mt-4 w-full`}
            onClick={() => setStep("school")}
          >
            التالي
          </button>
        </Card>
      ) : (
        <Card>
          <h1 className="text-xl font-extrabold text-fg">بيانات {t.orgDef}</h1>
          <p className="mt-1 text-sm text-muted">
            خطوة واحدة كمان، وبعدها تضيف {t.unitPlural} والطلبة.
          </p>
          <form onSubmit={createSchool} className="mt-5 space-y-3">
            <Field label={t.orgName}>
              <input
                className={inputClass}
                required
                value={schoolName}
                onChange={(event) => setSchoolName(event.target.value)}
                placeholder={t.orgNamePlaceholder}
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
              {busy ? "بيتحفظ..." : t.openBoard}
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
