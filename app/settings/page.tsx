"use client";

import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Card, Field, Notice, SectionTitle, Spinner, ghostButton, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { ORG_LABELS, termsFor, type OrgType } from "@/lib/org";

export default function SettingsPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [timezone, setTimezone] = useState("Africa/Cairo");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    supabase
      .from("schools")
      .select("name, phone, address, timezone")
      .eq("id", school.schoolId)
      .single()
      .then(({ data, error: readError }) => {
        if (readError) {
          setError(readError.message);
        } else if (data) {
          const row = data as { name: string; phone: string | null; address: string | null; timezone: string | null };
          setName(row.name ?? "");
          setPhone(row.phone ?? "");
          setAddress(row.address ?? "");
          setTimezone(row.timezone ?? "Africa/Cairo");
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
      })
      .eq("id", school.schoolId);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setMessage("اتحفظت بيانات المؤسسة.");
  }

  if (school.loading || loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <Spinner />
      </AppShell>
    );
  }
  if (school.problem) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <SetupNotice problem={school.problem} />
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
        <div className="text-sm font-bold text-fg">نظرة سريعة</div>
        <ul className="mt-2 space-y-1 text-xs text-muted">
          <li>الوحدات: {t.unitPlural}</li>
          <li>المستخدم الحالي: {school.role === "owner" ? "مالك" : school.role === "teacher" ? "مدرس" : "مساعد"}</li>
          <li>الرابط المختصر: {(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/dashboard/"}</li>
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
