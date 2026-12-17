"use client";

import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Card, Field, Notice, SectionTitle, Spinner, ghostButton, inputClass, primaryButton, PageSkeleton } from "@/components/ui";
import { canManage } from "@/lib/permissions";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { ORG_LABELS, termsFor, type OrgType } from "@/lib/org";
import { setActiveCurrency } from "@/lib/groups";

export default function SettingsPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [timezone, setTimezone] = useState("Africa/Cairo");
  const [currency, setCurrency] = useState("EGP");
  const [logo, setLogo] = useState<string | null>(null);
  const [newRecovery, setNewRecovery] = useState<string | null>(null);
  const [hasRecovery, setHasRecovery] = useState<boolean | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    supabase
      .rpc("has_recovery_code")
      .then(({ data, error: codeError }) => {
        if (!codeError) setHasRecovery(Boolean(data));
      });
    setLoading(true);
    supabase
      .from("schools")
      .select("name, phone, address, timezone, currency, logo_url")
      .eq("id", school.schoolId)
      .single()
      .then(({ data, error: readError }) => {
        if (readError) {
          setError(readError.message);
        } else if (data) {
          const row = data as {
            name: string;
            phone: string | null;
            address: string | null;
            timezone: string | null;
            currency: string | null;
            logo_url: string | null;
          };
          setName(row.name ?? "");
          setPhone(row.phone ?? "");
          setAddress(row.address ?? "");
          setTimezone(row.timezone ?? "Africa/Cairo");
          setCurrency(row.currency ?? "EGP");
          setLogo(row.logo_url ?? null);
        }
        setLoading(false);
      });
  }, [school.schoolId]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    if (!name.trim()) {
      setError("اسم المؤسسة مينفعش يفضل فاضي.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    const { error: updateError } = await supabase
      .from("schools")
      .update({
        name: name.trim(),
        phone: phone.trim() || null,
        address: address.trim() || null,
        timezone,
        currency,
        logo_url: logo,
      })
      .eq("id", school.schoolId);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setActiveCurrency(currency);
    setMessage("اتحفظت بيانات المؤسسة.");
  }

  if (school.loading || loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <PageSkeleton />
      </AppShell>
    );
  }
  if (school.problem) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <SetupNotice problem={school.problem} onRetry={school.retry} />
      </AppShell>
    );
  }
  if (!canManage(school)) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <Notice tone="warn">
          <span className="font-bold">إعدادات المؤسسة للمالك والأدمن بس.</span> لو محتاج تغيير في اسم المؤسسة أو العملة، كلّم المالك.
        </Notice>
      </AppShell>
    );
  }

  const orgLabel = ORG_LABELS[(school.orgType as OrgType) ?? "school"];

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <SectionTitle hint={school.userEmail ?? ""}>إعدادات المؤسسة</SectionTitle>

      <Card>
        <form onSubmit={save} className="grid gap-3">
          <Field label="اسم المؤسسة">
            <input className={inputClass} required value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="نوع الحساب" hint="بيتحدد وقت التسجيل ومينفعش يتغير من هنا.">
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg">{orgLabel.title}</div>
          </Field>
          <Field label="تليفون المؤسسة">
            <input className={inputClass} dir="ltr" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
          <Field label="العنوان">
            <input className={inputClass} value={address} onChange={(event) => setAddress(event.target.value)} />
          </Field>
          <Field label="العملة">
            <select className={inputClass} value={currency} onChange={(event) => setCurrency(event.target.value)}>
              <option value="EGP">جنيه مصري (ج.م)</option>
              <option value="SAR">ريال سعودي (ر.س)</option>
              <option value="AED">درهم إماراتي (د.إ)</option>
              <option value="USD">دولار ($)</option>
            </select>
          </Field>
          <Field label="لوجو المؤسسة" hint="صورة صغيرة، أقل من 150 كيلوبايت.">
            <div className="flex items-center gap-2">
              {logo ? <img src={logo} alt="" className="h-10 w-10 rounded-lg object-cover" /> : null}
              <input
                id="logo-input"
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 150 * 1024) {
                    setError("الصورة كبيرة. اختار صورة أقل من 150 كيلوبايت.");
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => setLogo(String(reader.result ?? ""));
                  reader.readAsDataURL(file);
                }}
              />
              <button
                type="button"
                className="rounded-lg border border-line px-2 py-1 text-[11px] font-bold text-muted"
                onClick={() => (document.getElementById("logo-input") as HTMLInputElement | null)?.click()}
              >
                اختار صورة
              </button>
              {logo ? (
                <button type="button" className="text-[11px] font-bold text-danger" onClick={() => setLogo(null)}>
                  شيل اللوجو
                </button>
              ) : null}
            </div>
          </Field>
          <Field label="التوقيت">
            <select className={inputClass} value={timezone} onChange={(event) => setTimezone(event.target.value)}>
              <option value="Africa/Cairo">القاهرة</option>
              <option value="Asia/Riyadh">الرياض</option>
              <option value="Asia/Dubai">دبي</option>
              <option value="Africa/Khartoum">الخرطوم</option>
            </select>
          </Field>
          <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
            {busy ? "بيتحفظ..." : "احفظ الإعدادات"}
          </button>
        </form>
        {error ? <div className="mt-3"><Notice tone="error">{error}</Notice></div> : null}
        {message ? <div className="mt-3"><Notice tone="info">{message}</Notice></div> : null}
      </Card>

      <Card>
        <div className="text-sm font-bold text-fg">كود الاستعادة</div>
        {hasRecovery === false ? (
          <div className="mt-2">
            <Notice tone="warn">
              حسابك مفيش عليه كود استعادة. لو نسيت كلمة السر، مفيش طريقة ترجع بيها لوحدك. اعمل واحد دلوقتي من تحت.
            </Notice>
          </div>
        ) : null}
        <p className="mt-1 text-xs leading-6 text-muted">
          الكود ده هو طريقك ترجع لحسابك لو نسيت كلمة السر، من غير إيميل. لو ضاع منك، اعمل واحد جديد هنا؛
          الكود القديم هيبطل.
        </p>
        {newRecovery ? (
          <div className="mt-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-center text-xl font-extrabold tracking-[0.2em] text-fg" dir="ltr">
            {newRecovery}
          </div>
        ) : (
          <div className="mt-3 grid gap-2">
            <Field label="كلمة السر الحالية">
              <input
                className={inputClass}
                dir="ltr"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </Field>
            <button
              type="button"
              className={`${ghostButton} w-full`}
              disabled={busy || currentPassword.length < 1}
              onClick={async () => {
                const supabase = getSupabase();
                if (!supabase) return;
                setBusy(true);
                setError(null);
                const { data, error: rpcError } = await supabase.rpc("regenerate_recovery_code", {
                  p_current_password: currentPassword,
                });
                setBusy(false);
                if (rpcError) {
                  setError(rpcError.message);
                  return;
                }
                setNewRecovery(String(data ?? ""));
                setCurrentPassword("");
              }}
            >
              كود استعادة جديد
            </button>
          </div>
        )}
      </Card>

      <Card>
        <div className="text-sm font-bold text-fg">نظرة سريعة</div>
        <ul className="mt-2 space-y-1 text-xs text-muted">
          <li>الوحدات: {t.unitPlural}</li>
          <li>المستخدم الحالي: {school.role === "owner" ? "مالك" : school.role === "teacher" ? "مدرس" : "مساعد"}</li>
          <li>لينك دعوة المدرسين بيتعمل من صفحة الفريق، وبيتبعت من هناك على واتساب.</li>
        </ul>
        <a
          href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/staff/"}
          className={`${ghostButton} mt-3 block w-full text-center`}
        >
          إدارة الفريق والصلاحيات
        </a>
      </Card>
    </AppShell>
  );
}
