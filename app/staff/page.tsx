"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Card, EmptyState, Field, Notice, Spinner, ghostButton, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";

interface StaffRow {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  permissions: { attendance?: boolean; students?: boolean; finance?: boolean };
}

const ROLES: Record<string, string> = {
  owner: "مالك",
  admin: "أدمن",
  teacher: "مدرس",
  assistant: "مساعد",
};

export default function StaffPage() {
  const school = useSchool();
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("assistant");

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("staff_list", { p_school_id: school.schoolId });
    if (rpcError) {
      setError(rpcError.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as StaffRow[]);
    setError(null);
    setLoading(false);
  }, [school.schoolId]);

  useEffect(() => {
    if (school.schoolId) load();
  }, [school.schoolId, load]);

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const { error: rpcError } = await supabase.rpc("invite_staff", {
      p_school_id: school.schoolId,
      p_email: email.trim(),
      p_role: role,
      p_permissions: { attendance: true, students: true, finance: false },
    });
    setBusy(false);
    if (rpcError) {
      setError(
        rpcError.message.includes("no account with that email")
          ? "مفيش حساب بالإيميل ده. خليه يعمل حساب الأول، وبعدها ضيفه."
          : rpcError.message.includes("already a member")
            ? "الحساب ده عضو في المؤسسة بالفعل."
            : rpcError.message,
      );
      return;
    }
    setMessage("اتضاف للمؤسسة.");
    setEmail("");
    await load();
  }

  async function saveRow(row: StaffRow, nextRole: string, nextPermissions: StaffRow["permissions"]) {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("set_staff_permissions", {
      p_school_id: school.schoolId,
      p_user_id: row.user_id,
      p_role: nextRole,
      p_permissions: nextPermissions,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    await load();
  }

  async function remove(row: StaffRow) {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("remove_staff", {
      p_school_id: school.schoolId,
      p_user_id: row.user_id,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    await load();
  }

  if (school.loading) {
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

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <p className="mb-3 text-xs leading-6 text-muted">
        ضيف مدرس أو مساعد بالإيميل، وحدد إيه اللي يقدر يعمله، وتقدر تشيله في أي وقت.
      </p>

      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {message ? (
        <div className="mb-3">
          <Notice tone="success">{message}</Notice>
        </div>
      ) : null}

      <Card>
        <h3 className="mb-3 text-sm font-bold text-fg">إضافة عضو</h3>
        <form onSubmit={invite} className="grid gap-3 sm:grid-cols-2">
          <Field label="إيميل الحساب" hint="لازم يكون عامل حساب في التطبيق الأول.">
            <input
              className={inputClass}
              dir="ltr"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field label="الدور">
            <select className={inputClass} value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="assistant">مساعد</option>
              <option value="teacher">مدرس</option>
              <option value="admin">أدمن</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "..." : "ضيف للمؤسسة"}
            </button>
          </div>
        </form>
      </Card>

      <div className="mt-4">
        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState title="مفيش أعضاء" hint="ضيف أول مدرس أو مساعد من الفورم فوق." />
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => {
              const isOwner = row.role === "owner";
              return (
                <li key={row.user_id} className="rounded-2xl border border-line bg-surface px-3 py-3">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-fg">{row.full_name}</div>
                      <div className="truncate text-[11px] text-muted" dir="ltr">
                        {row.email}
                      </div>
                    </div>
                    <select
                      className={`${inputClass} w-28 shrink-0 text-xs`}
                      value={row.role}
                      disabled={busy || isOwner}
                      onChange={(event) => saveRow(row, event.target.value, row.permissions ?? {})}
                    >
                      {Object.entries(ROLES).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!isOwner ? (
                    <>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(
                          [
                            ["attendance", "الحضور"],
                            ["students", "الطلبة"],
                            ["finance", "المالية"],
                          ] as [keyof StaffRow["permissions"], string][]
                        ).map(([key, label]) => {
                          const on = Boolean(row.permissions?.[key]);
                          return (
                            <button
                              key={String(key)}
                              type="button"
                              disabled={busy}
                              onClick={() => saveRow(row, row.role, { ...row.permissions, [key]: !on })}
                              className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                                on ? "border-success/50 bg-success/10 text-success" : "border-line text-muted"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          className={`${ghostButton} ms-auto text-danger`}
                          disabled={busy}
                          onClick={() => remove(row)}
                        >
                          شيله
                        </button>
                      </div>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
