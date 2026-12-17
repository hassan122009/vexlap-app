"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Notice, Spinner, ghostButton, PageSkeleton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { canManage } from "@/lib/permissions";

const ROLE_LABEL: Record<string, string> = { supervisor: "مشرف", teacher: "مدرس", assistant: "مساعد" };

const GRANTS: { key: string; label: string; hint: string }[] = [
  { key: "classes_read", label: "يشوف الفصول", hint: "قائمة الفصول في الشاشة." },
  { key: "students_read", label: "يشوف الطلبة", hint: "أسماء الطلبة وبياناتهم." },
  { key: "students_write", label: "يعدّل الطلبة", hint: "إضافة وتعديل بيانات الطالب." },
  { key: "attendance", label: "يسجل الحضور", hint: "يفتح حصة ويسجل حاضر وغايب." },
  { key: "marks_write", label: "يدخل الدرجات", hint: "يسجل درجات الامتحانات." },
  { key: "finance", label: "يشوف الفلوس", hint: "المالية والمدفوعات." },
  { key: "guardians_read", label: "يشوف أولياء الأمور", hint: "أرقام وأكواد أولياء الأمور." },
  { key: "staff_manage", label: "يدير الفريق", hint: "دعوة أعضاء ومراجعة الطلبات." },
  { key: "data_scope_school", label: "كل المدرسة", hint: "من غيرها بيشوف الفصول المسندة له بس." },
];

export default function RolesPage() {
  const school = useSchool();
  const [roles, setRoles] = useState<{ role: string; grants: Record<string, boolean> }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    const { data, error: readError } = await supabase.rpc("role_grants_list", { p_school_id: school.schoolId });
    if (readError) {
      setError(readError.message);
      setRoles([]);
      return;
    }
    setRoles(
      ((data ?? []) as { role: string; grants: Record<string, boolean> | null }[]).map((row) => ({
        role: row.role,
        grants: row.grants ?? {},
      })),
    );
    setError(null);
  }, [school.schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle(role: string, key: string) {
    if (!roles) return;
    const next = roles.map((row) =>
      row.role === role ? { ...row, grants: { ...row.grants, [key]: !row.grants[key] } } : row,
    );
    setRoles(next);
    const target = next.find((row) => row.role === role);
    if (!target) return;
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc("role_grants_set", {
      p_school_id: school.schoolId,
      p_role: role,
      p_grants: target.grants,
    });
    setBusy(false);
    const result = data as { ok?: boolean; message?: string } | null;
    if (rpcError || !result?.ok) {
      setError(rpcError?.message ?? result?.message ?? "مش عارف أحفظ التغيير.");
      await load();
      return;
    }
    setSaved(`${ROLE_LABEL[role] ?? role} · ${GRANTS.find((grant) => grant.key === key)?.label ?? key}`);
    setError(null);
  }

  if (school.loading) {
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
        <Notice tone="error">الشاشة دي للمالك والأدمن بس.</Notice>
      </AppShell>
    );
  }

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <p className="mb-3 text-xs leading-6 text-muted">
        الصلاحيات بتتفتح للمالك بس. كل دور بيبدأ مقفول، واللي مش مفتوح مش بيشوفه ولا بيوصله.
      </p>

      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {saved ? (
        <div className="mb-3">
          <Notice tone="success">اتحفظ: {saved}</Notice>
        </div>
      ) : null}

      {roles === null ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          {roles.map((row) => (
            <section key={row.role} className="rounded-[22px] border border-line/70 bg-surface p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-extrabold text-fg">{ROLE_LABEL[row.role] ?? row.role}</div>
                <div className="text-[10px] text-muted">
                  {Object.values(row.grants).filter(Boolean).length} من {GRANTS.length} مفتوح
                </div>
              </div>
              <ul className="mt-3 space-y-1.5">
                {GRANTS.map((grant) => {
                  const on = Boolean(row.grants[grant.key]);
                  return (
                    <li key={grant.key}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggle(row.role, grant.key)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start ${
                          on ? "border-success/40 bg-success/10" : "border-line/60 bg-surface-2"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className={`block text-[11px] font-bold ${on ? "text-success" : "text-fg"}`}>{grant.label}</span>
                          <span className="block text-[10px] text-muted">{grant.hint}</span>
                        </span>
                        <span className={`shrink-0 text-[10px] font-bold ${on ? "text-success" : "text-muted"}`}>
                          {on ? "مفتوح" : "مقفول"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <Link href="/staff" className={`${ghostButton} block w-full text-center text-[11px]`}>
            الفريق وطلبات الانضمام
          </Link>
        </div>
      )}
    </AppShell>
  );
}
