"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, Field, Notice, Spinner, ghostButton, inputClass, primaryButton } from "@/components/ui";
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
          <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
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

  return (
    <main className="mx-auto w-full max-w-md px-5 py-8">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
          <span className="font-extrabold text-fg">فيكس لاب</span>
        </div>
        <button type="button" className="text-xs font-bold text-muted" onClick={logout}>
          خروج
        </button>
      </div>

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
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                selected === child.student_id ? "border-accent/50 bg-accent/15 text-accent" : "border-line text-muted"
              }`}
            >
              {child.student_name}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <div className="mb-3"><Notice tone="error">{error}</Notice></div> : null}

      {notices.length > 0 ? (
        <Card className="mb-3">
          <div className="text-sm font-bold text-fg">إشعارات المدرسة</div>
          <ul className="mt-2 space-y-2">
            {notices.map((notice) => (
              <li key={notice.id}>
                <button
                  type="button"
                  className="w-full rounded-xl border border-line/60 bg-surface-2 px-3 py-2 text-start"
                  onClick={async () => {
                    setOpenNotice(openNotice === notice.id ? null : notice.id);
                    if (notice.opened || !token) return;
                    const supabase = getSupabase();
                    if (!supabase) return;
                    await supabase.rpc("guardian_notification_open", { p_token: token, p_id: notice.id });
                    setNotices((current) => current.map((row) => (row.id === notice.id ? { ...row, opened: true } : row)));
                  }}
                >
                  <div className="flex items-center gap-2">
                    {!notice.opened ? <span className="h-2 w-2 shrink-0 rounded-full bg-accent" /> : null}
                    <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-fg">{notice.title}</span>
                    <span className="shrink-0 text-[10px] text-muted">{formatArabicDate(notice.at.slice(0, 10))}</span>
                  </div>
                  {openNotice === notice.id && notice.body ? (
                    <p className="mt-1.5 whitespace-pre-line text-[11px] leading-relaxed text-muted">{notice.body}</p>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {busy || !data ? (
        <Spinner />
      ) : (
        <div className="grid gap-3">
          <Card>
            <div className="text-sm font-bold text-fg">{data.student}</div>
            <div className="mt-1 text-[11px] text-muted">
              {data.group ?? "—"} · <span dir="ltr">{data.code}</span> · {data.school}
            </div>
            {remaining < 0 ? (
              <div className="mt-2 rounded-xl border border-success/40 bg-success/10 px-2.5 py-2 text-[11px] font-bold text-success">
                مفيش عليك حاجة، وفيه رصيد {egp(Math.abs(remaining))} لصالحكم.
              </div>
            ) : null}
            <div className="mt-3 text-[11px] text-muted">الحضور من أول السنة الدراسية</div>
            {data.attendance.sessions.length === 0 ? (
              <div className="mt-2 rounded-xl border border-line/70 bg-surface-2 px-3 py-2 text-[11px] leading-6 text-muted">
                لسه مفيش حضور مسجل ل{data.student}. أول ما المدرس يسجل حصة، هتلاقيها هنا.
              </div>
            ) : (
            <div className="mt-2 grid grid-cols-3 divide-x divide-line/60 text-center">
              <div>
                <div className="text-sm font-extrabold text-success">{data.attendance.present}</div>
                <div className="text-[10px] text-muted">حضر</div>
              </div>
              <div>
                <div className="text-sm font-extrabold text-danger">{data.attendance.absent}</div>
                <div className="text-[10px] text-muted">غاب</div>
              </div>
              <div>
                <div className="text-sm font-extrabold text-warn">{data.attendance.excused}</div>
                <div className="text-[10px] text-muted">بإذن</div>
              </div>
            </div>
            )}
          </Card>

          <Card>
            <div className="text-sm font-bold text-fg">الدرجات</div>
            {data.exams.length === 0 ? (
              <div className="mt-2 text-xs text-muted">مفيش امتحانات مسجلة.</div>
            ) : (
              <ul className="mt-2 space-y-1">
                {data.exams.map((exam, index) => (
                  <li
                    key={`${exam.title}-${index}`}
                    className="flex items-center justify-between rounded-lg border border-line/60 bg-surface-2 px-2 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-fg">{exam.title}</div>
                      <div className="text-[10px] text-muted">{formatArabicDate(exam.date)}</div>
                    </div>
                    <div className="font-extrabold text-accent" dir="ltr">
                      {exam.score} / {exam.max}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="text-sm font-bold text-fg">الحساب</div>
            <div className="mt-1 text-[11px] text-muted">إجمالي كل الفترات، مش شهر واحد</div>
            <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 text-center">
              <div>
                <div className="text-sm font-extrabold text-fg">{egp(data.money.charged)}</div>
                <div className="text-[10px] text-muted">المستحق</div>
              </div>
              <div>
                <div className="text-sm font-extrabold text-success">{egp(data.money.paid)}</div>
                <div className="text-[10px] text-muted">المدفوع</div>
              </div>
              <div>
                <div className={`text-sm font-extrabold ${remaining > 0 ? "text-danger" : "text-success"}`}>{egp(Math.abs(remaining))}</div>
                <div className="text-[10px] text-muted">{remaining > 0 ? "متبقي عليه" : remaining < 0 ? "دفعت زيادة" : "مسدد"}</div>
              </div>
            </div>
            {(data.money.months ?? []).length > 0 ? (
              <ul className="mt-3 space-y-1 border-t border-line/60 pt-2">
                {(data.money.months ?? []).slice(0, 12).map((month) => {
                  const left = month.charged - month.paid;
                  return (
                    <li key={month.period} className="flex items-center justify-between gap-2 text-[11px]">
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
                className={`${primaryButton} mt-3 block w-full text-center`}
              >
                كلّم المؤسسة
              </a>
            ) : null}
          </Card>

          <Card>
            <div className="text-sm font-bold text-fg">
              آخر {arabicCount(Math.min(data.attendance.sessions.length, 5), "حصة", "حصتين", "حصص", "حصة")}
            </div>
            {data.attendance.sessions.length === 0 ? (
              <div className="mt-2 text-xs text-muted">مفيش حضور مسجل لسه.</div>
            ) : (
              <ul className="mt-2 space-y-1">
                {data.attendance.sessions.slice(0, 5).map((session, index) => (
                  <li key={`${session.date}-${index}`} className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">{formatArabicDate(session.date)}</span>
                    <span className={session.status === "absent" ? "font-bold text-danger" : session.status === "late" ? "font-bold text-warn" : "font-bold text-success"}>
                      {STATUS[session.status] ?? session.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <a href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/login/"} className={`${ghostButton} block w-full text-center`}>
            دخول المؤسسة
          </a>
        </div>
      )}
    </main>
  );
}
