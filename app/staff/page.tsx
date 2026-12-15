"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { Card, EmptyState, Field, Notice, SectionTitle, Spinner, ghostButton, inputClass, primaryButton } from "@/components/ui";
import { arabicCount } from "@/lib/format";
import { canManage } from "@/lib/permissions";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { arabicError } from "@/lib/errors";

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
  supervisor: "مشرف",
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
  const [pending, setPending] = useState<
    { user_id: string; full_name: string; email: string | null; role: string }[]
  >([]);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [passwordReset, setPasswordReset] = useState<{ userId: string; name: string; role: string; password: string; done: boolean } | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [assigned, setAssigned] = useState<Record<string, string[]>>({});
  const [openClasses, setOpenClasses] = useState<string | null>(null);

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
    const [classRows, assignRows] = await Promise.all([
      supabase.from("classes").select("id, name").eq("school_id", school.schoolId).eq("active", true).order("name"),
      supabase.from("teacher_classes").select("teacher_id, class_id").eq("school_id", school.schoolId),
    ]);
    setClasses((classRows.data ?? []) as { id: string; name: string }[]);
    const map: Record<string, string[]> = {};
    for (const row of (assignRows.data ?? []) as { teacher_id: string; class_id: string }[]) {
      map[row.teacher_id] = [...(map[row.teacher_id] ?? []), row.class_id];
    }
    setAssigned(map);
    setError(null);
    setLoading(false);
  }, [school.schoolId]);

  async function toggleClass(teacherId: string, classId: string, on: boolean) {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    const result = on
      ? await supabase.from("teacher_classes").insert({ school_id: school.schoolId, teacher_id: teacherId, class_id: classId })
      : await supabase.from("teacher_classes").delete().eq("teacher_id", teacherId).eq("class_id", classId);
    setBusy(false);
    if (result.error) {
      setError(arabicError(result.error.message));
      return;
    }
    setAssigned((prev) => {
      const current = new Set(prev[teacherId] ?? []);
      if (on) current.add(classId);
      else current.delete(classId);
      return { ...prev, [teacherId]: [...current] };
    });
  }

  const loadPending = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    const { data } = await supabase.rpc("staff_pending", { p_school_id: school.schoolId });
    setPending(((data ?? []) as { user_id: string; full_name: string; email: string | null; role: string }[]).map((row) => ({ ...row })));
  }, [school.schoolId]);

  async function decide(row: { user_id: string; full_name: string }, approve: boolean) {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc("staff_decide", {
      p_school_id: school.schoolId,
      p_user_id: row.user_id,
      p_approve: approve,
    });
    setBusy(false);
    const result = data as { ok?: boolean; message?: string } | null;
    if (rpcError || !result?.ok) {
      setError(rpcError?.message ?? result?.message ?? "مش عارف أحفظ القرار.");
      return;
    }
    setMessage(approve ? `اتقبل ${row.full_name} في الفريق.` : `اترفض طلب ${row.full_name}.`);
    await loadPending();
  }

  useEffect(() => {
    if (school.schoolId) {
      load();
      loadPending();
    }
  }, [school.schoolId, load, loadPending]);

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
    if (nextRole === "owner" && row.role !== "owner") {
      const ok = window.confirm(
        `${row.full_name} هيبقى مالك معاك: يقدر يغيّر كلمة سرك، ويشيل أي حد، ويشوف كل حاجة في المؤسسة. نكمل؟`,
      );
      if (!ok) return;
    }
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
  if (!canManage(school)) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <Notice tone="warn">
          <span className="font-bold">شاشة الفريق للمالك والأدمن بس.</span> تقدر تسجل حضورك وامتحاناتك من باقي الشاشات.
        </Notice>
      </AppShell>
    );
  }

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <SectionTitle hint={loading ? "" : arabicCount(rows.length, "عضو واحد", "عضوين", "أعضاء", "عضو")}>
        الفريق والصلاحيات
      </SectionTitle>
      <p className="mb-3 text-xs leading-6 text-muted">
        أضف مدرس أو مساعد بالإيميل، وحدد إيه اللي يقدر يعمله، وتقدر تشيله في أي وقت.
      </p>

      {pending.length > 0 ? (
        <section className="mb-4 rounded-[22px] border border-warn/40 bg-warn/10 p-3">
          <div className="text-sm font-bold text-warn">
            {arabicCount(pending.length, "طلب انضمام واحد", "طلبين انضمام", "طلبات انضمام", "طلب انضمام")} مستنيين موافقتك
          </div>
          <ul className="mt-2 space-y-2">
            {pending.map((row) => (
              <li key={row.user_id} className="rounded-xl border border-line/60 bg-surface px-3 py-2">
                <div className="text-[11px] font-bold text-fg">{row.full_name}</div>
                <div className="text-[10px] text-muted" dir="ltr">
                  {row.email} · {ROLES[row.role] ?? row.role}
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className={`${primaryButton} flex-1 px-2 py-1.5 text-[11px]`}
                    disabled={busy}
                    onClick={() => decide(row, true)}
                  >
                    وافق
                  </button>
                  <button
                    type="button"
                    className={`${ghostButton} flex-1 px-2 py-1.5 text-[11px] text-danger`}
                    disabled={busy}
                    onClick={() => decide(row, false)}
                  >
                    ارفض
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
          <Field label="إيميل الحساب" hint="لو معندوش حساب، ابعتله دعوة بلينك من تحت.">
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
              <option value="supervisor">مشرف</option>
              <option value="admin">أدمن</option>
              {school.role === "owner" ? <option value="owner">مالك</option> : null}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "..." : "أضف للمؤسسة"}
            </button>
          </div>
        </form>
      </Card>

      <Card>
        <h3 className="mb-2 text-sm font-bold text-fg">دعوة بلينك</h3>
        <p className="text-xs leading-6 text-muted">
          لو المدرس معندوش حساب، اعمل دعوة بلينك وابعتهاله على واتساب. هيفتح اللينك، يكتب اسمه وإيميله وكلمة سر،
          ويدخل على طول بصلاحيات الدور اللي هتختاره، من غير أي تأكيد إيميل.
        </p>
        <button
          type="button"
          className={`${ghostButton} mt-3 w-full`}
          disabled={busy}
          onClick={async () => {
            const supabase = getSupabase();
            if (!supabase || !school.schoolId) return;
            setBusy(true);
            setError(null);
            if (role === "owner") {
              const ok = window.confirm(
                "الدعوة دي هتخلي الشخص مالك معاك: يقدر يغيّر كلمة سرك، ويشيل أي حد، ويشوف كل حاجة في المؤسسة. متبعتش اللينك لحد مش واثق فيه. نكمل؟",
              );
              if (!ok) return;
            }
            const { data, error: rpcError } = await supabase.rpc("create_staff_invite", {
              p_school_id: school.schoolId,
              p_role: role,
              p_permissions: { attendance: true, students: true, finance: false },
            });
            setBusy(false);
            if (rpcError) {
              setError(rpcError.message);
              return;
            }
            const base = `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/join-staff/`;
            setInviteLink(`${base}?token=${data}`);
          }}
        >
          اعمل دعوة بلينك
        </button>
        {inviteLink ? (
          <div className="mt-3 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2">
            <div className="text-[10px] text-muted">ابعت اللينك ده للمدرس (صالح 7 أيام، مرة واحدة)</div>
            <div className="mt-1 break-all text-[11px] font-bold text-accent" dir="ltr">
              {inviteLink}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`السلام عليكم، ده لينك الانضمام لفريق ${school.schoolName ?? ""} على فيكس لاب:\n${inviteLink}\nافتح اللينك، اكتب اسمك وإيميلك وكلمة سر، وهتدخل على طول.`)}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-accent px-3 py-1.5 text-[10px] font-bold text-white"
              >
                ابعت على واتساب
              </a>
              <button
                type="button"
                className="rounded-lg border border-line px-2 py-1 text-[10px] font-bold text-muted"
                onClick={() => setInviteLink(null)}
              >
                إغلاق
              </button>
            </div>
          </div>
        ) : null}
      </Card>

      <div className="mt-4">
        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState title="مفيش أعضاء" hint="أضف أول مدرس أو مساعد من الفورم فوق." />
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => {
              const isOwner = row.role === "owner";
              return (
                <li key={row.user_id} className="rounded-2xl border border-line bg-surface px-3 py-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-fg">{row.full_name}</div>
                      <div className="truncate text-[11px] text-muted" dir="ltr">
                        {row.email}
                      </div>
                    </div>
                    <select
                      className={`${inputClass} text-xs sm:w-28 sm:shrink-0`}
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

                  {isOwner && school.role === "owner" && row.user_id !== school.userId ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={`${ghostButton}`}
                        disabled={busy}
                        onClick={() => {
                          const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
                          let generated = "";
                          const bytes = new Uint32Array(12);
                          window.crypto.getRandomValues(bytes);
                          for (const byte of bytes) generated += alphabet[byte % alphabet.length];
                          setPasswordReset({ userId: row.user_id, name: row.full_name, role: row.role, password: `${generated}-9A`, done: false });
                        }}
                      >
                        كلمة سر جديدة
                      </button>
                    </div>
                  ) : null}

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
                          className={`${ghostButton}`}
                          disabled={busy}
                          onClick={() => {
                            const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
                            let generated = "";
                            const bytes = new Uint32Array(12);
                            window.crypto.getRandomValues(bytes);
                            for (const byte of bytes) generated += alphabet[byte % alphabet.length];
                            setPasswordReset({ userId: row.user_id, name: row.full_name, role: row.role, password: `${generated}-9A`, done: false });
                          }}
                        >
                          كلمة سر جديدة
                        </button>
                        <button
                          type="button"
                          className={`${ghostButton} ms-auto text-danger`}
                          disabled={busy}
                          onClick={() => remove(row)}
                        >
                          شيله
                        </button>
                      </div>

                      {row.role === "teacher" ? (
                        <div className="mt-2 rounded-xl border border-line/70 px-2 py-2">
                          <button
                            type="button"
                            className="text-[11px] font-bold text-accent"
                            onClick={() => setOpenClasses(openClasses === row.user_id ? null : row.user_id)}
                          >
                            الفصول المسندة {assigned[row.user_id]?.length ? `(${assigned[row.user_id].length})` : "(الكل)"}
                          </button>
                          {openClasses === row.user_id ? (
                            <div className="mt-2 space-y-1">
                              <p className="text-[10px] leading-5 text-muted">
                                لو مفيش فصول مسندة، المدرس بيشوف المؤسسة كلها. اختار فصوله عشان يشوفها هي بس.
                              </p>
                              {classes.map((klass) => {
                                const on = (assigned[row.user_id] ?? []).includes(klass.id);
                                return (
                                  <label key={klass.id} className="flex items-center gap-2 text-[11px] text-fg">
                                    <input
                                      type="checkbox"
                                      checked={on}
                                      disabled={busy}
                                      onChange={(event) => toggleClass(row.user_id, klass.id, event.target.checked)}
                                    />
                                    {klass.name}
                                  </label>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {passwordReset ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3">
          <div className="w-full rounded-2xl border border-line bg-surface p-4">
            {passwordReset.done ? (
              <>
                <div className="text-sm font-bold text-fg">كلمة السر الجديدة ل{passwordReset.name} ({ROLES[passwordReset.role] ?? passwordReset.role})</div>
                <p className="mt-1 text-xs leading-6 text-muted">
                  دي المرة الوحيدة اللي هتشوفها. ابعتها لـ{passwordReset.name} ({ROLES[passwordReset.role] ?? passwordReset.role}) وقوله يدخل بيها، والجلسات القديمة اتقفلت.
                </p>
                <div className="mt-3 rounded-xl border border-accent/40 bg-accent/10 px-3 py-3 text-center text-lg font-extrabold tracking-wider text-fg" dir="ltr">
                  {passwordReset.password}
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    className={`${primaryButton} flex-1`}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(passwordReset.password);
                        setMessage("اتنقلت كلمة السر.");
                      } catch {
                        setMessage("انسخها بإيدك من فوق.");
                      }
                    }}
                  >
                    انسخ
                  </button>
                  <button type="button" className={ghostButton} onClick={() => setPasswordReset(null)}>
                    تم
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold text-fg">تغيير كلمة سر {passwordReset.name} ({ROLES[passwordReset.role] ?? passwordReset.role})</div>
                <p className="mt-1 text-xs leading-6 text-muted">
                  هيتعمل كلمة سر جديدة: <span className="font-bold" dir="ltr">{passwordReset.password}</span>
                  <br />
                  الحساب هيتقفل من كل الأجهزة، وانت اللي هتبعتهاله.
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    className={`${primaryButton} flex-1`}
                    disabled={busy}
                    onClick={async () => {
                      const supabase = getSupabase();
                      if (!supabase || !school.schoolId || !passwordReset) return;
                      setBusy(true);
                      setError(null);
                      const { error: rpcError } = await supabase.rpc("set_member_password", {
                        p_school_id: school.schoolId,
                        p_user_id: passwordReset.userId,
                        p_new_password: passwordReset.password,
                      });
                      setBusy(false);
                      if (rpcError) {
                        setError(rpcError.message);
                        setPasswordReset(null);
                        return;
                      }
                      setPasswordReset({ ...passwordReset, done: true });
                    }}
                  >
                    {busy ? "..." : "غيّر كلمة السر"}
                  </button>
                  <button type="button" className={ghostButton} onClick={() => setPasswordReset(null)}>
                    إلغاء
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
