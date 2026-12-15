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
                      <li key={`${member.email}-${member.role}`} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="min-w-0 truncate text-fg">{member.name}</span>
                        <span className="shrink-0 text-[10px] text-muted">
                          {ROLE_LABEL[member.role] ?? member.role} · {member.email ?? "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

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
