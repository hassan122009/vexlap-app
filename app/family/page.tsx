"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, Field, Notice, SkeletonList, Spinner, inputClass, primaryButton } from "@/components/ui";
import BrandMark from "@/components/BrandMark";
import PushSetup from "@/components/PushSetup";
import { Icon } from "@/components/icons";
import { getSupabase } from "@/lib/supabase/client";
import { egp } from "@/lib/groups";
import { arabicCount, formatArabicDate, monthName, toLatinDigits, waNumber } from "@/lib/format";

interface Child {
  student_id: string;
  student_name: string;
  student_code: string;
  group_name: string | null;
}

interface ChildData {
  ok: boolean;
  student: string;
  code: string;
  group: string | null;
  school: string;
  attendance: { present: number; absent: number; excused: number; sessions: { date: string; status: string }[] };
  school_phone?: string | null;
  exams: { title: string; score: number; max: number; date: string }[];
  money: { charged: number; paid: number; months?: { period: string; charged: number; paid: number }[] };
}

const STATUS: Record<string, string> = { present: "حاضر", absent: "غايب", late: "متأخر", excused: "بإذن" };
const KEY = "vexlap.guardian";

export default function FamilyPage() {
  const [token, setToken] = useState<string | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [data, setData] = useState<ChildData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<{ id: string; title: string; body: string | null; at: string; opened: boolean; class: string | null }[]>([]);
  const [openNotice, setOpenNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);

  const loadChild = useCallback(async (activeToken: string, studentId?: string | null) => {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const [childRows, payload] = await Promise.all([
      supabase.rpc("guardian_children", { p_token: activeToken }),
      supabase.rpc("guardian_child", { p_token: activeToken, p_student_id: studentId ?? null }),
    ]);
    setBusy(false);
    if (childRows.error || payload.error) {
      const message = (childRows.error ?? payload.error)?.message ?? "";
      setError(message);
      if (message.includes("الجلسة")) {
        window.localStorage.removeItem(KEY);
        setToken(null);
      }
      return;
    }
    const noticeResult = await supabase.rpc("guardian_notifications", { p_token: activeToken });
    const noticePayload = noticeResult.data as { ok?: boolean; items?: typeof notices } | null;
    setNotices(noticePayload?.ok ? noticePayload.items ?? [] : []);

    const rows = (childRows.data ?? []) as Child[];
    setChildren(rows);
    setSelected((current) => studentId ?? current ?? rows[0]?.student_id ?? null);
    setData(payload.data as ChildData);
  }, []);

  useEffect(() => {
    const stored = window.localStorage.getItem(KEY);
    if (!stored) {
      setLoading(false);
      return;
    }
    setToken(stored);
    loadChild(stored).finally(() => setLoading(false));
  }, [loadChild]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data: rows, error: loginError } = await supabase.rpc("guardian_login", {
      p_student_code: code.trim(),
      p_pin: toLatinDigits(pin).trim(),
    });
    if (loginError) {
      setBusy(false);
      setError(loginError.message);
      return;
    }
    const row = ((rows ?? []) as { token: string | null; message: string | null }[])[0];
    if (!row?.token) {
      setBusy(false);
      setError(row?.message ?? "الكود أو الرقم السري مش صح");
      return;
    }
    window.localStorage.setItem(KEY, row.token);
    setToken(row.token);
    setPin("");
    await loadChild(row.token);
    setBusy(false);
  }

  async function logout() {
    const supabase = getSupabase();
    if (supabase && token) await supabase.rpc("guardian_logout", { p_token: token });
    window.localStorage.removeItem(KEY);
    setToken(null);
    setData(null);
    setChildren([]);
    setSelected(null);
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-md px-5 py-10">
        <Spinner />
      </main>
    );
  }

  if (!token) {
    return (
      <main className="mx-auto w-full max-w-md px-5 py-10">
        <div className="mb-5 flex items-center gap-2">
          <BrandMark size={36} />
          <span className="font-extrabold text-fg">فيكس لاب</span>
        </div>
        <Card>
          <h1 className="text-lg font-extrabold text-fg">دخول ولي الأمر</h1>
          <p className="mt-1 text-xs leading-6 text-muted">
            اكتب كود الطالب اللي على الكارت، والرقم السري اللي المؤسسة بتبعته لك. مش محتاج إيميل.
          </p>
          <form onSubmit={login} className="mt-4 grid gap-3">
            <Field label="كود الطالب">
              <input
                className={inputClass}
                dir="ltr"
                inputMode="text"
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </Field>
            <Field label="الرقم السري (6 أرقام)">
              <input
                className={inputClass}
                dir="ltr"
                inputMode="numeric"
                maxLength={6}
                required
                value={pin}
                onChange={(event) => setPin(toLatinDigits(event.target.value).slice(0, 6))}
              />
            </Field>
            <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
              {busy ? "..." : "دخول"}
            </button>
          </form>
          {error ? <div className="mt-3"><Notice tone="error">{error}</Notice></div> : null}
          <p className="mt-3 text-[11px] leading-5 text-muted">
            لو الرقم السري ضاع، كلّم المؤسسة وهي تعملك واحد جديد. الكود هو اللي على كارت الطالب.
          </p>
        </Card>
      </main>
    );
  }

  const remaining = data ? data.money.charged - data.money.paid : 0;
  const owed = remaining > 0;

  return (
    <div className="min-h-screen bg-ink">
      <header className="sticky top-0 z-30 border-b border-line/40 bg-ink/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-4 py-2.5">
          <BrandMark size={36} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-extrabold leading-tight text-fg">
              {data?.student ?? children[0]?.student_name ?? "فيكس لاب"}
            </div>
            <div className="mt-0.5 truncate text-[11px] leading-none text-muted">
              ولي أمر · {data?.school ?? ""}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            aria-label="حسابك"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-[13px] font-extrabold text-fg"
          >
            و
          </button>
        </div>
      </header>


      {accountOpen ? (
        <div className="fixed inset-0 z-50" onClick={() => setAccountOpen(false)}>
          <div className="absolute inset-0 bg-black/25" />
          <div
            className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-md rounded-t-[26px] bg-surface p-4 pb-6 shadow-[var(--shadow-card)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-ink text-[15px] font-extrabold text-fg">
                و
              </span>
              <div className="min-w-0">
                <div className="truncate text-[14px] font-extrabold text-fg">ولي أمر</div>
                <div className="truncate text-[11px] text-muted">{data?.student ?? ""} · {data?.school ?? ""}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="flex h-11 w-full items-center justify-center rounded-xl border border-line text-[13px] font-bold text-danger"
            >
              خروج
            </button>
            <button
              type="button"
              onClick={() => setAccountOpen(false)}
              className="mt-2 flex h-11 w-full items-center justify-center rounded-xl text-[13px] font-bold text-muted"
            >
              إغلاق
            </button>
          </div>
        </div>
      ) : null}
      <main className="mx-auto w-full max-w-md px-4 pb-28 pt-3">
        {token ? <PushSetup token={token} studentName={data?.student ?? children[0]?.student_name ?? ""} /> : null}
        {children.length > 1 ? (
          <div className="mb-3 flex flex-wrap gap-2">
            {children.map((child) => (
              <button
                key={child.student_id}
                type="button"
                onClick={() => {
                  setSelected(child.student_id);
                  if (token) loadChild(token, child.student_id);
                }}
                className={`h-11 rounded-xl border px-3 text-[13px] font-bold ${
                  selected === child.student_id ? "border-accent/50 bg-accent/15 text-link" : "border-line text-muted"
                }`}
              >
                {child.student_name}
              </button>
            ))}
          </div>
        ) : null}

        {error ? <div className="mb-3"><Notice tone="error">{error}</Notice></div> : null}

        {notices.length > 0 ? (
          <div className="mb-3">
            {notices.slice(0, 1).map((notice) => (
              <button
                key={notice.id}
                type="button"
                className="flex w-full items-center gap-2 rounded-2xl border border-line/60 bg-surface px-3 py-2.5 text-start"
                onClick={async () => {
                  setOpenNotice(openNotice === notice.id ? null : notice.id);
                  if (notice.opened || !token) return;
                  const supabase = getSupabase();
                  if (!supabase) return;
                  await supabase.rpc("guardian_notification_open", { p_token: token, p_id: notice.id });
                  setNotices((current) => current.map((row) => (row.id === notice.id ? { ...row, opened: true } : row)));
                }}
              >
                {!notice.opened ? <span className="h-2 w-2 shrink-0 rounded-full bg-link" /> : null}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-fg">{notice.title}</span>
                  {openNotice === notice.id && notice.body ? (
                    <span className="mt-1 block whitespace-pre-line text-[12px] leading-relaxed text-muted">{notice.body}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[11px] text-muted">
                  {openNotice === notice.id ? "إغلاق" : "افتح"}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {busy || !data ? (
          <div className="space-y-3">
            <div className="skeleton h-40 rounded-[26px]" />
            <SkeletonList rows={2} />
          </div>
        ) : (
          <div className="grid gap-3">
            <section className="rounded-[26px] bg-raised p-5 shadow-[var(--shadow-raised)]">
              <div className="t-eyebrow text-muted">{owed ? "عليه" : remaining < 0 ? "رصيد ليه" : "الحساب"}</div>
              <div className={`t-display mt-0.5 ${owed ? "text-danger" : "text-success"}`}>
                {remaining === 0 ? "مسدد" : egp(Math.abs(remaining))}
              </div>
              <div className="t-second mt-1 text-muted">
                المستحق {egp(data.money.charged)} · المدفوع {egp(data.money.paid)}
                {owed ? " · الباقي عليه" : remaining < 0 ? " · الباقي ليه" : " · مفيش باقي"}
              </div>
              <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 text-center">
                <div>
                  <div className="t-figure text-success">{data.attendance.present}</div>
                  <div className="t-eyebrow mt-1 text-muted">حضر</div>
                </div>
                <div>
                  <div className="t-figure text-danger">{data.attendance.absent}</div>
                  <div className="t-eyebrow mt-1 text-muted">غاب</div>
                </div>
                <div>
                  <div className="t-figure text-warn">{data.attendance.excused}</div>
                  <div className="t-eyebrow mt-1 text-muted">بإذن</div>
                </div>
              </div>
            </section>

            <section id="money" className="scroll-mt-20">
              <Card>
                <div className="flex items-baseline justify-between">
                  <div className="t-figure text-fg">الحساب</div>
                  <div className="t-eyebrow text-muted">كل الفترات</div>
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="t-second text-muted">{owed ? "الباقي عليه" : remaining < 0 ? "رصيد ليه" : "مسدد"}</span>
                  <span className={`t-figure ${owed ? "text-danger" : "text-success"}`}>
                    {remaining === 0 ? "مسدد" : egp(Math.abs(remaining))}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2">
                  <span className="t-second text-muted">المستحق عن الفترات</span>
                  <span className="t-second text-fg">{egp(data.money.charged)}</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="t-second text-muted">المدفوع</span>
                  <span className="t-second text-success">{egp(data.money.paid)}</span>
                </div>
                {(data.money.months ?? []).length > 0 ? (
                  <ul className="mt-3 space-y-1.5 border-t border-line/60 pt-2">
                    {(data.money.months ?? []).slice(0, 12).map((month) => {
                      const left = month.charged - month.paid;
                      return (
                        <li key={month.period} className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-bold text-fg">{monthName(month.period)}</span>
                          <span className="text-muted">
                            {egp(month.charged)} مستحق · {egp(month.paid)} مدفوع
                          </span>
                          <span className={left > 0 ? "font-bold text-danger" : "font-bold text-success"}>
                            {left > 0 ? `${egp(left)} الباقي` : left < 0 ? `${egp(Math.abs(left))} زيادة` : "خلص"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {waNumber(data.school_phone) ? (
                  <a
                    href={`https://wa.me/${waNumber(data.school_phone)}?text=${encodeURIComponent(
                      `السلام عليكم، مع حضرتك ولي أمر ${data.student}. ${
                        remaining > 0
                          ? `متبقي ${egp(remaining)} على ${data.group ?? ""}. عايز أسأل عن الحساب أو أحوّل المبلغ.`
                          : remaining < 0
                            ? `الحساب مسدد وفيه رصيد دائن ${egp(Math.abs(remaining))} على ${data.group ?? ""}. عايز أسأل عن الرصيد.`
                            : `الحساب مسدد على ${data.group ?? ""}. عايز أسأل عن الحساب.`
                      }`,
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`${primaryButton} mt-3 flex min-h-[44px] w-full items-center justify-center text-center`}
                  >
                    كلّم المؤسسة
                  </a>
                ) : null}
              </Card>
            </section>

            <section id="marks" className="scroll-mt-20">
              <Card>
                <div className="t-figure text-fg">الدرجات</div>
                {data.exams.length === 0 ? (
                  <div className="mt-2 text-[12px] text-muted">مفيش امتحانات مسجلة.</div>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {data.exams.map((exam, index) => (
                      <li
                        key={`${exam.title}-${index}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line/60 bg-surface-2 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-bold text-fg">{exam.title}</div>
                          <div className="text-[11px] text-muted">{formatArabicDate(exam.date)}</div>
                        </div>
                        <div className="t-figure shrink-0 text-fg" dir="ltr">
                          {exam.score} / {exam.max}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>

            <section id="attendance" className="scroll-mt-20">
              <Card>
                <div className="t-figure text-fg">
                  آخر {arabicCount(Math.min(data.attendance.sessions.length, 5), "حصة", "حصتين", "حصص", "حصة")}
                </div>
                {data.attendance.sessions.length === 0 ? (
                  <div className="mt-2 text-[12px] leading-6 text-muted">
                    لسه مفيش حضور مسجل. أول ما المدرس يسجل حصة، هتلاقيها هنا.
                  </div>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {data.attendance.sessions.slice(0, 5).map((session, index) => (
                      <li key={`${session.date}-${index}`} className="flex items-center justify-between text-[13px]">
                        <span className="text-muted">{formatArabicDate(session.date)}</span>
                        <span className={session.status === "absent" ? "font-bold text-danger" : session.status === "late" ? "font-bold text-warn" : "font-bold text-success"}>
                          {STATUS[session.status] ?? session.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
          </div>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 pb-3">
        <div className="mx-auto w-full max-w-md px-3">
          <div className="flex items-stretch justify-between gap-1 rounded-[24px] border border-line/60 bg-surface/95 px-2 py-2 shadow-[0_-10px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur">
            {[
              { label: "الحساب", id: "money", icon: "wallet" },
              { label: "الدرجات", id: "marks", icon: "chart" },
              { label: "الحضور", id: "attendance", icon: "check" },
              { label: "الرئيسية", id: "top", icon: "home" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === "top") {
                    window.scrollTo({ top: 0, behavior: "smooth" });
                    return;
                  }
                  document.getElementById(tab.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 text-[10px] font-bold text-muted transition hover:bg-surface-2"
              >
                <Icon name={tab.icon} className="h-5 w-5" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </nav>
    </div>
  );
}
