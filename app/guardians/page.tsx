"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { EmptyState, Notice, Spinner, ghostButton, primaryButton, PageSkeleton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { arabicCount, waNumber } from "@/lib/format";

interface LinkRow {
  id: string;
  relation: string;
  guardian_name: string;
  student_name: string;
  group_name: string | null;
}

const RELATIONS: Record<string, string> = {
  father: "الأب",
  mother: "الأم",
  guardian: "ولي أمر",
  self: "الطالب نفسه",
};

export default function GuardiansPage() {
  const school = useSchool();
  const [rows, setRows] = useState<LinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<
    {
      phone: string;
      guardian_name: string;
      children: string;
      student_codes: string;
      student_id: string;
      has_pin: boolean;
      last_seen: string | null;
      sessions: number;
    }[]
  >([]);
  const [accessFilter, setAccessFilter] = useState<"all" | "phone" | "in" | "out">("all");
  const [issued, setIssued] = useState<
    { phone: string; guardian_name: string; children: string; student_codes: string; pin: string }[] | null
  >(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [counts, setCounts] = useState<{ phones: number; signed_in: number } | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    const { data, error: readError } = await supabase
      .from("guardian_links")
      .select("id, relation, profiles(full_name), students(full_name, classes(name))")
      .eq("school_id", school.schoolId)
      .order("created_at", { ascending: false });

    if (readError) {
      setError(readError.message);
      setLoading(false);
      return;
    }

    const mapped = ((data ?? []) as Record<string, unknown>[]).map((row) => {
      const profile = (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles) as
        | { full_name?: string }
        | null;
      const student = (Array.isArray(row.students) ? row.students[0] : row.students) as
        | { full_name?: string; classes?: { name?: string } | { name?: string }[] | null }
        | null;
      const group = Array.isArray(student?.classes) ? student?.classes[0] : student?.classes;
      return {
        id: String(row.id),
        relation: String(row.relation ?? "guardian"),
        guardian_name: profile?.full_name ?? "بدون اسم",
        student_name: student?.full_name ?? "—",
        group_name: group?.name ?? null,
      };
    });
    setRows(mapped);
    const { data: overviewRows } = await supabase.rpc("guardian_access_overview", {
      p_school_id: school.schoolId,
    });
    setOverview((overviewRows ?? []) as typeof overview);
    const { data: countRows } = await supabase.rpc("guardian_access_counts", { p_school_id: school.schoolId });
    const first = (countRows ?? [])[0] as { phones?: number; signed_in?: number } | undefined;
    setCounts(first ? { phones: Number(first.phones ?? 0), signed_in: Number(first.signed_in ?? 0) } : null);
    setError(null);
    setLoading(false);
  }, [school.schoolId]);

  useEffect(() => {
    setFamilyUrl(`${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/family`);
  }, []);

  useEffect(() => {
    if (school.schoolId) load();
  }, [school.schoolId, load]);

  const [familyUrl, setFamilyUrl] = useState("");

  function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
    );
  }

  function downloadSheet(
    rows: { phone: string; guardian_name: string; children: string; student_codes: string; pin: string }[],
  ) {
    const schoolName = school.schoolName ?? "";
    const cards = rows
      .map(
        (row) =>
          `<div class="card"><div class="name">${escapeHtml(row.guardian_name)}</div>` +
          `<div class="code">الطلبة: ${escapeHtml(row.children)}</div>` +
          `<div class="code">كود الطالب: ${escapeHtml(row.student_codes)}</div>` +
          `<div class="pin">${escapeHtml(row.pin)}</div>` +
          `<div class="hint">افتح ${escapeHtml(familyUrl)} ← دخول ولي الأمر</div></div>`,
      )
      .join("");
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">` +
      `<title>أكواد أولياء الأمور — ${escapeHtml(schoolName)}</title><style>` +
      `@page{size:A4;margin:14mm}` +
      `body{font-family:Arial,sans-serif;margin:0;padding:0;color:#111;background:#fff}` +
      `h1{font-size:15pt;margin:0 0 7mm;border-bottom:2px solid #111;padding:0 0 3mm}` +
      `.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm;align-items:start}` +
      `.card{border:1.5px dashed #666;border-radius:4mm;padding:5mm;min-height:42mm;break-inside:avoid;page-break-inside:avoid}` +
      `.name{font-size:11pt;font-weight:700;margin-bottom:2mm}` +
      `.code{font-size:9pt;color:#444;margin-bottom:1mm}` +
      `.pin{font-size:30pt;font-weight:800;letter-spacing:.12em;direction:ltr;text-align:left;margin:2mm 0}` +
      `.hint{font-size:8pt;color:#666}` +
      `</style></head><body><h1>${escapeHtml(schoolName)} — أكواد دخول أولياء الأمور</h1>` +
      `<div class="grid">${cards}</div></body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vexlap-guardian-codes.html";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function issueAll() {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    const missing = overview.filter((row) => row.phone && !row.has_pin).length;
    const ok = window.confirm(
      `هيتعمل كود جديد لعدد ${missing} من أولياء الأمور لسه من غير كود، والأكواد القديمة بتاعتهم هتبطل. نكمل؟`,
    );
    if (!ok) return;
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc("issue_guardian_pins_bulk", {
      p_school_id: school.schoolId,
      p_only_missing: true,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setIssued((data ?? []) as { phone: string; guardian_name: string; children: string; student_codes: string; pin: string }[]);
    await load();
  }

  async function issueEveryone() {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    const ok = window.confirm(
      `ده هيلغي كل الأكواد الموجودة (${counts?.phones ?? withPhoneCount()}) ويعمل كود جديد للكل، وكل ولي أمر داخل هيتقفل ويدخل تاني بالكود الجديد. الكشف اللي هيتنزّل هو اللي لازم تحتفظ بيه. نكمل؟`,
    );
    if (!ok) return;
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc("issue_guardian_pins_bulk", {
      p_school_id: school.schoolId,
      p_only_missing: false,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const rows = (data ?? []) as { phone: string; guardian_name: string; children: string; student_codes: string; pin: string }[];
    setIssued(rows);
    if (rows.length > 0) downloadSheet(rows);
    await load();
  }

  function withPhoneCount() {
    return overview.filter((row) => row.phone).length;
  }

  async function removeLink(id: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { error: deleteError } = await supabase.from("guardian_links").delete().eq("id", id);
    setBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    await load();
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

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <p className="mb-3 text-xs leading-6 text-muted">
        كل حساب ولي أمر مربوط بالطلبة اللي بيشوفهم، وتقدر تشيل أي ربط.
      </p>


      {(() => {
        const withPhone = overview.filter((row) => row.phone);
        const signedIn = withPhone.filter((row) => row.sessions > 0);
        const shown = withPhone.filter((row) => {
          if (accessFilter === "in") return row.sessions > 0;
          if (accessFilter === "out") return row.sessions === 0;
          return true;
        });
        const missing = withPhone.filter((row) => !row.has_pin).length;
        return (
          <div className="mb-4 rounded-[22px] border border-line/70 bg-gradient-to-br from-surface-2 to-surface p-4">
            <div className="text-sm font-bold text-fg">دخول أولياء الأمور</div>
            <div className="mt-1 text-[11px] text-muted">
              من {arabicCount(counts?.phones ?? withPhone.length, "ولي أمر واحد", "ولي أمرين", "أولياء أمور", "ولي أمر")}:{" "}
              {arabicCount(counts?.signed_in ?? signedIn.length, "واحد دخل", "اتنين دخلوا", "دخلوا", "دخل")}.
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "الكل"],
                  ["out", "لسه محدخلوش"],
                  ["in", "دخلوا"],
                ] as ["all" | "out" | "in", string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAccessFilter(value)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                    accessFilter === value ? "border-accent bg-accent/15 text-link" : "border-line text-muted"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {missing > 0 ? (
              <button type="button" className={`${primaryButton} mt-3 w-full`} disabled={busy} onClick={issueAll}>
                {busy ? "..." : `اعمل أكواد لعدد ${arabicCount(missing, "ولي أمر واحد", "ولي أمرين", "أولياء أمور", "ولي أمر")}`}
              </button>
            ) : null}
            {withPhone.length > 0 ? (
              <button
                type="button"
                className={`${ghostButton} mt-2 w-full`}
                disabled={busy}
                onClick={issueEveryone}
              >
                أعِد أكواد الكل من جديد
              </button>
            ) : null}
            {issued && issued.length > 0 ? (
              <div className="mt-3 rounded-xl border border-success/40 bg-success/10 px-3 py-2">
                <div className="text-[11px] font-bold text-success">
                  اتعمل {arabicCount(issued.length, "كود واحد", "كودين", "أكواد", "كود")} لـ{" "}
                  {arabicCount(issued.length, "ولي أمر واحد", "ولي أمرين", "أولياء أمور", "ولي أمر")}. الكود بيغطي كل
                  أولاده، ودي المرة الوحيدة اللي هتشوفه فيها.
                </div>
                <button type="button" className={`${ghostButton} mt-2 w-full`} onClick={() => window.print()}>
                  اطبع الكشف
                </button>
              </div>
            ) : null}
            <ul className="mt-3 space-y-1.5">
              {shown.slice(0, 40).map((row) => (
                <li key={row.phone} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="min-w-0">
                    <span className="block truncate text-fg">{row.guardian_name}</span>
                    <span className="block truncate text-[10px] text-muted">
                      {row.children}
                    </span>
                    <span className="block text-[10px] text-muted" dir="ltr">
                      {row.phone} · {row.student_codes}
                    </span>
                  </span>
                  <span className={`shrink-0 font-bold ${row.sessions > 0 ? "text-success" : row.has_pin ? "text-warn" : "text-muted"}`}>
                    {row.sessions > 0 ? "دخل" : row.has_pin ? "عنده كود" : "من غير كود"}
                  </span>
                </li>
              ))}
              {shown.length > 40 ? (
                <li className="text-[10px] text-muted">وفيه {shown.length - 40} كمان في الكشف.</li>
              ) : null}
              {shown.length === 0 ? <li className="text-[11px] text-muted">مفيش حد في الفلتر ده.</li> : null}
            </ul>
          </div>
        );
      })()}

      {issued && issued.length > 0 ? (
        <div className="mb-4 rounded-[22px] border border-success/40 bg-surface p-4 print:hidden">
          <div className="text-sm font-bold text-fg">أكواد النهاردة</div>
          <div className="mt-1 text-[11px] leading-5 text-muted">
            الكود الواحد بيفتح كل أولاد ولي الأمر. ابعت لكل واحد كوده على واتساب، أو انسخه وابعته بنفسك.
          </div>
          <ul className="mt-3 space-y-2">
            {issued.map((row) => {
              const wa = waNumber(row.phone);
              const message = `السلام عليكم، مع حضرتك ${school.schoolName ?? ""}. كود متابعة ابنك على فيكس لاب: ${row.student_codes}. افتح ${familyUrl} واكتب كود الطالب والرقم السري ${row.pin}.`;
              return (
                <li key={row.phone} className="rounded-xl border border-line/70 bg-surface-2 px-3 py-3">
                  <div className="text-[11px] font-bold text-fg">{row.guardian_name}</div>
                  <div className="mt-0.5 text-[10px] text-muted">{row.children}</div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-lg font-extrabold tracking-[0.18em] text-fg" dir="ltr">
                      {row.pin}
                    </span>
                    <span className="text-[10px] text-muted" dir="ltr">
                      {row.student_codes}
                    </span>
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      className={`${ghostButton} flex-1 px-2 py-1.5 text-[11px]`}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(row.pin);
                          setCopied(row.phone);
                          window.setTimeout(() => setCopied(null), 2000);
                        } catch {
                          setError("المتصفح مش سامح بالنسخ. اكتب الرقم من الشاشة.");
                        }
                      }}
                    >
                      {copied === row.phone ? "اتنسخ" : "انسخ الكود"}
                    </button>
                    {wa ? (
                      <a
                        href={`https://wa.me/${wa}?text=${encodeURIComponent(message)}`}
                        target="_blank"
                        rel="noreferrer"
                        className={`${ghostButton} flex-1 px-2 py-1.5 text-center text-[11px]`}
                      >
                        واتساب
                      </a>
                    ) : (
                      <span className="flex-1 text-center text-[10px] text-muted">مفيش رقم</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {issued && issued.length > 0 ? (
        <div className="print-sheet">
          <div className="print-head mb-3 border-b border-line pb-2 text-sm font-extrabold">
            {school.schoolName} — أكواد دخول أولياء الأمور
          </div>
          <div className="print-grid">
          {issued.map((row) => (
            <div key={row.phone} className="print-card mb-3 rounded-xl border border-line p-3">
              <div className="print-name text-sm font-bold">{row.guardian_name}</div>
              <div className="print-code text-[11px]">الطلبة: {row.children}</div>
              <div className="print-code text-[11px]">كود الطالب: {row.student_codes}</div>
              <div className="print-pin text-lg font-extrabold" dir="ltr">{row.pin}</div>
              <div className="print-hint text-[10px]">افتح {familyUrl} ← دخول ولي الأمر</div>
            </div>
          ))}
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          title="مفيش حسابات أولياء أمور مربوطة"
          hint="لما ولي أمر يستخدم كود الدعوة اللي المدرس بيبعتهوله على واتساب، هيظهر هنا مع اسم الطالب."
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-2xl border border-line bg-surface px-3 py-3">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-fg">{row.guardian_name}</div>
                  <div className="mt-1 text-[11px] text-muted">
                    {RELATIONS[row.relation] ?? row.relation} · {row.student_name}
                    {row.group_name ? ` · ${row.group_name}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  className={`${ghostButton} shrink-0 text-danger`}
                  disabled={busy}
                  onClick={() => removeLink(row.id)}
                >
                  شيل الربط
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
