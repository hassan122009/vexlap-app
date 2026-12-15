"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { Card, Notice, Spinner, ghostButton, primaryButton } from "@/components/ui";
import { formatArabicDate } from "@/lib/format";
import { arabicCount } from "@/lib/format";
import StoreAdmin from "@/components/StoreAdmin";

interface OrgRow {
  school_id: string;
  name: string;
  org_type: string;
  owner_name: string | null;
  owner_email: string | null;
  owner_phone: string | null;
  students: number;
  classes: number;
  created_at: string;
  last_active: string | null;
  suspended_at: string | null;
  suspended_note: string | null;
}

interface Member {
  user_id: string;
  role: string;
  status: string;
  name: string;
  email: string | null;
}

interface ImpersonationRow {
  id: string;
  actor: string | null;
  reason: string;
  scope: string;
  target_role: string | null;
  outcome: string | null;
  started_at: string;
  ended_at: string | null;
  actions: number;
  refused: number;
}

interface OrgDetail {
  id: string;
  name: string;
  org_type: string;
  phone: string | null;
  address: string | null;
  created_at: string;
  suspended_at: string | null;
  suspended_note: string | null;
  students: number;
  students_total: number;
  classes: number;
  guardians: number;
  sessions: number;
  staff: { name: string; email: string | null; role: string }[];
  audit: { action: string; at: string; by: string | null; note: string | null }[];
}

const TYPE_LABEL: Record<string, string> = { school: "مدرسة", centre: "سنتر", private: "مدرس خصوصي" };
const ROLE_LABEL: Record<string, string> = { owner: "مالك", admin: "أدمن", assistant: "مساعد", teacher: "مدرس" };

export default function PlatformPage() {
  const [orgs, setOrgs] = useState<OrgRow[] | null>(null);
  const [detail, setDetail] = useState<OrgDetail | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [sessions, setSessions] = useState<ImpersonationRow[]>([]);
  const [picked, setPicked] = useState<Member | null>(null);
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data: userData } = await supabase.auth.getUser();
    setSignedIn(Boolean(userData?.user));
    if (!userData?.user) {
      setOrgs([]);
      return;
    }
    const { data, error: readError } = await supabase.rpc("platform_orgs");
    if (readError) {
      setError(readError.message);
      setOrgs([]);
      return;
    }
    setOrgs(
      ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        school_id: String(row.school_id),
        name: String(row.name ?? ""),
        org_type: String(row.org_type ?? "school"),
        owner_name: (row.owner_name as string | null) ?? null,
        owner_email: (row.owner_email as string | null) ?? null,
        owner_phone: (row.owner_phone as string | null) ?? null,
        students: Number(row.students ?? 0),
        classes: Number(row.classes ?? 0),
        created_at: String(row.created_at ?? ""),
        last_active: (row.last_active as string | null) ?? null,
        suspended_at: (row.suspended_at as string | null) ?? null,
        suspended_note: (row.suspended_note as string | null) ?? null,
      })),
    );
    setError(null);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function openOrg(id: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setOpenId(id);
    setDetail(null);
    setNote("");
    const { data, error: readError } = await supabase.rpc("platform_org", { p_school_id: id });
    if (readError) {
      setError(readError.message);
      return;
    }
    setDetail((data ?? null) as OrgDetail | null);

    const { data: memberData } = await supabase.rpc("platform_members", { p_school: id });
    const memberPayload = memberData as { ok: boolean; members?: Member[] };
    setMembers(memberPayload?.ok ? memberPayload.members ?? [] : []);

    const { data: sessionData } = await supabase.rpc("platform_impersonations", { p_school: id });
    const sessionPayload = sessionData as { ok: boolean; sessions?: ImpersonationRow[] };
    setSessions(sessionPayload?.ok ? sessionPayload.sessions ?? [] : []);
  }

  async function startSession(member: Member) {
    const supabase = getSupabase();
    if (!supabase || !detail) return;
    setBusy(true);
    setError(null);

    const { data: current } = await supabase.auth.getSession();
    const adminAccess = current?.session?.access_token ?? "";
    const adminRefresh = current?.session?.refresh_token ?? "";

    const opened = await supabase.rpc("impersonation_open", {
      p_school_id: detail.id,
      p_user_id: member.user_id,
      p_reason: reason.trim(),
      p_minutes: minutes,
    });
    const openedBody = opened.data as { ok?: boolean; token?: string; error?: string };
    if (!openedBody?.ok || !openedBody.token) {
      setError(openedBody?.error ?? "مش قادر أفتح الجلسة");
      setBusy(false);
      return;
    }

    const minted = await supabase.rpc("impersonation_mint", { p_token: openedBody.token });
    const mintedBody = minted.data as { ok?: boolean; refresh_token?: string; expires_at?: string; error?: string };
    if (!mintedBody?.ok || !mintedBody.refresh_token) {
      setError(mintedBody?.error ?? "مش قادر أجهز الجلسة");
      setBusy(false);
      return;
    }

    const exchanged = await supabase.auth.refreshSession({ refresh_token: mintedBody.refresh_token });
    if (exchanged.error) {
      setError(exchanged.error.message);
      setBusy(false);
      return;
    }

    try {
      window.localStorage.setItem(
        "vexlap.impersonation",
        JSON.stringify({
          token: openedBody.token,
          adminAccess,
          adminRefresh,
          targetName: member.name,
          expiresAt: mintedBody.expires_at ?? "",
        }),
      );
    } catch {
      // storage blocked: the session still works, only the way back is lost
    }

    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    window.location.replace(`${basePath}/dashboard/`);
  }

  async function setSuspended(org: OrgDetail, suspend: boolean) {
    const supabase = getSupabase();
    if (!supabase) return;
    const ok = window.confirm(
      suspend
        ? `توقف ${org.name}؟ حسابها هيتقفل ومحدش هيعرف يدخل، والبيانات بتفضل زي ما هي.`
        : `ترجّع ${org.name}؟ الحساب هيرجع يشتغل على طول.`,
    );
    if (!ok) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("platform_set_suspended", {
      p_school_id: org.id,
      p_suspend: suspend,
      p_note: note.trim() || null,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setNote("");
    await load();
    await openOrg(org.id);
  }

  const totals = useMemo(() => {
    const rows = orgs ?? [];
    return { count: rows.length, suspended: rows.filter((row) => row.suspended_at).length };
  }, [orgs]);

  const active = detail ?? (orgs ?? []).find((row) => row.school_id === openId) ?? null;

  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-8 w-8 rounded-xl" />
          <span className="text-sm font-extrabold text-fg">فيكس لاب · إدارة المنصة</span>
        </div>
      </div>

      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {orgs === null ? (
        <Spinner />
      ) : orgs.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            {signedIn === false ? "سجّل دخول الأول." : "مفيش حاجة هنا."}
          </p>
        </Card>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className="rounded-[18px] border border-line/60 bg-surface px-3 py-3">
              <div className="text-xl font-extrabold text-fg">{totals.count}</div>
              <div className="text-[10px] text-muted">مؤسسة على المنصة</div>
            </div>
            <div className="rounded-[18px] border border-line/60 bg-surface px-3 py-3">
              <div className={`text-xl font-extrabold ${totals.suspended > 0 ? "text-danger" : "text-muted"}`}>
                {totals.suspended}
              </div>
              <div className="text-[10px] text-muted">موقوفة</div>
            </div>
          </div>

          <ul className="space-y-2">
            {orgs.map((org) => (
              <li key={org.school_id}>
                <button
                  type="button"
                  onClick={() => openOrg(org.school_id)}
                  className={`w-full rounded-[20px] border px-3 py-3 text-start transition ${
                    openId === org.school_id ? "border-accent/50 bg-accent/10" : "border-line/60 bg-surface hover:brightness-110"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-fg">{org.name}</span>
                    <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                      {TYPE_LABEL[org.org_type] ?? org.org_type}
                    </span>
                    {org.suspended_at ? (
                      <span className="shrink-0 rounded-full border border-danger/50 bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">
                        موقوف
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-muted">
                    {org.owner_name ?? "بدون اسم"} · {org.owner_phone ?? org.owner_email ?? "مفيش تواصل"}
                  </div>
                  <div className="mt-1 text-[11px] text-muted">
                    {arabicCount(org.students, "طالب واحد", "طالبين", "طلاب", "طالب")} ·{" "}
                    {arabicCount(org.classes, "فصل واحد", "فصلين", "فصول", "فصل")} ·{" "}
                    {org.created_at ? `اتعملت ${formatArabicDate(org.created_at.slice(0, 10))}` : ""}
                  </div>
                  {org.last_active ? (
                    <div className="mt-0.5 text-[10px] text-muted">
                      آخر نشاط {formatArabicDate(org.last_active.slice(0, 10))}
                    </div>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {openId ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 p-3">
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-extrabold text-fg">{active && "name" in active ? active.name : ""}</div>
              <button type="button" className="text-[11px] font-bold text-muted" onClick={() => setOpenId(null)}>
                إغلاق
              </button>
            </div>

            {detail ? (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["النوع", TYPE_LABEL[detail.org_type] ?? detail.org_type],
                    ["اتعملت", formatArabicDate(detail.created_at.slice(0, 10))],
                    ["الطلبة", String(detail.students)],
                    ["الفصول", String(detail.classes)],
                    ["أولياء الأمور", String(detail.guardians)],
                    ["حصص مسجلة", String(detail.sessions)],
                    ["التواصل", detail.phone ?? "—"],
                    ["العنوان", detail.address ?? "—"],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-line/60 bg-surface-2 px-3 py-2">
                      <div className="text-[10px] text-muted">{label}</div>
                      <div className="truncate text-[11px] font-bold text-fg">{value}</div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="text-[11px] font-bold text-fg">الفريق</div>
                  <ul className="mt-1 space-y-1">
                    {detail.staff.map((member) => (
                      <li key={`${member.email}-${member.role}`} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px]">
                        <span className="min-w-0 flex-1 truncate text-fg">{member.name}</span>
                        <span className="shrink-0 text-[10px] text-muted">{ROLE_LABEL[member.role] ?? member.role}</span>
                        {member.email ? (
                          <span dir="ltr" className="w-full break-all text-[10px] text-muted">
                            {member.email}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-line/60 bg-surface-2 p-3">
                  <div className="text-[11px] font-bold text-fg">ادخل كحساب</div>
                  <div className="mt-0.5 text-[10px] leading-relaxed text-muted">
                    بتفتح جلسة مؤقتة تشوف بيها نفس اللي الشخص ده بيشوفه. الجلسة مسموح فيها ٤ حاجات بس: تسجيل حضور،
                    درجة امتحان، تصحيح بيانات ولي أمر، وتسجيل دفعة. مفيش حذف، ومفيش تعديل لبيانات المؤسسة، ومفيش
                    خروج من المؤسسة دي. كل حاجة بتتسجل في سجل الجلسات باسمك.
                  </div>

                  {picked ? (
                    <div className="mt-2 space-y-2">
                      <div className="rounded-xl border border-accent/40 bg-accent/10 px-2.5 py-2 text-[11px] font-bold text-fg">
                        هتدخل كـ {picked.name} · {ROLE_LABEL[picked.role] ?? picked.role}
                      </div>
                      <input
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-[11px] text-fg"
                        placeholder="سبب الدخول (مطلوب، بيتسجل)"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                      />
                      <div className="flex items-center gap-2">
                        <select
                          className="rounded-xl border border-line bg-surface px-2 py-2 text-[11px] text-fg"
                          value={minutes}
                          onChange={(event) => setMinutes(Number(event.target.value))}
                        >
                          <option value={5}>٥ دقايق</option>
                          <option value={10}>١٠ دقايق</option>
                          <option value={30}>٣٠ دقيقة</option>
                        </select>
                        <button
                          type="button"
                          className={`${primaryButton} flex-1 text-[11px]`}
                          disabled={busy || reason.trim().length < 3}
                          onClick={() => startSession(picked)}
                        >
                          {busy ? "..." : "افتح الجلسة"}
                        </button>
                        <button
                          type="button"
                          className={`${ghostButton} text-[11px]`}
                          onClick={() => {
                            setPicked(null);
                            setReason("");
                          }}
                        >
                          إلغاء
                        </button>
                      </div>
                      {reason.trim().length < 3 ? (
                        <div className="text-[10px] text-muted">اكتب السبب الأول، عشان يتسجل.</div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {members.map((member) => (
                        <button
                          key={member.user_id}
                          type="button"
                          className="rounded-xl border border-line px-2.5 py-1 text-[11px] font-bold text-fg"
                          onClick={() => {
                            setPicked(member);
                            setReason("");
                          }}
                        >
                          {member.name} · {ROLE_LABEL[member.role] ?? member.role}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {sessions.length > 0 ? (
                  <div>
                    <div className="text-[11px] font-bold text-fg">جلسات المتابعة</div>
                    <ul className="mt-1 space-y-1">
                      {sessions.map((row) => (
                        <li key={row.id} className="text-[10px] text-muted">
                          {row.actor ?? "—"} · {row.reason} · {row.scope === "read" ? "قراءة" : "قراءة وكتابة"}
                          {row.ended_at ? " · مقفولة" : " · مفتوحة"}
                          {row.actions ? ` · ${row.actions} حركة` : ""}
                          {row.refused ? ` (${row.refused} مرفوضة)` : ""}
                          {row.outcome ? ` · ${row.outcome}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {detail.suspended_at ? (
                  <Notice tone="error">
                    موقوف من {formatArabicDate(detail.suspended_at.slice(0, 10))}
                    {detail.suspended_note ? ` · ${detail.suspended_note}` : ""}
                  </Notice>
                ) : null}

                <div>
                  <input
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-[11px] text-fg"
                    placeholder="سبب الإيقاف (اختياري، بيتسجل في السجل)"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                  <button
                    type="button"
                    className={`${detail.suspended_at ? primaryButton : ghostButton} mt-2 w-full text-[11px] ${
                      detail.suspended_at ? "" : "border-danger/50 text-danger"
                    }`}
                    disabled={busy}
                    onClick={() => setSuspended(detail, !detail.suspended_at)}
                  >
                    {busy ? "..." : detail.suspended_at ? "رجّع الحساب" : "وقّف الحساب"}
                  </button>
                </div>

                {detail.audit.length > 0 ? (
                  <div>
                    <div className="text-[11px] font-bold text-fg">السجل</div>
                    <ul className="mt-1 space-y-1">
                      {detail.audit.map((row, index) => (
                        <li key={`${row.at}-${index}`} className="text-[10px] text-muted">
                          {row.action === "suspend" ? "إيقاف" : "رجوع"} · {formatArabicDate(row.at.slice(0, 10))} ·{" "}
                          {row.by ?? "—"}
                          {row.note ? ` · ${row.note}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="mt-4">
                <Spinner />
              </div>
            )}
          </div>
        </div>
      ) : null}
      <StoreAdmin />
    </main>
  );
}
