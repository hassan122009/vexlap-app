"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { EmptyState, Spinner, primaryButton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { ar, termsFor } from "@/lib/org";
import { listGroups, listSessionsForDay, type DaySession, type GroupSummary } from "@/lib/groups";
import { formatArabicDate, studentsCount, todayISO, waNumber } from "@/lib/format";
import { canManage, canUse } from "@/lib/permissions";

const QUICK: { label: string; icon: string; href: string; needs?: "attendance" | "students" | "finance" }[] = [
  { label: "تسجيل الحضور", icon: "check", href: "/attendance", needs: "attendance" },
  { label: "إضافة طالب", icon: "userPlus", href: "/students", needs: "students" },
  { label: "حصة جديدة", icon: "calendarPlus", href: "/schedule" },
  { label: "التقارير", icon: "chart", href: "/attendance/today", needs: "attendance" },
  { label: "تقارير أولياء الأمور", icon: "guardians", href: "/students", needs: "students" },
  { label: "طلاب عليهم متأخرات", icon: "wallet", href: "/finance/?chip=due", needs: "finance" },
];

function formatTime(iso: string): string {
  const date = new Date(iso);
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const suffix = hours < 12 ? "ص" : "م";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes} ${suffix}`;
}

export default function DashboardPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [today, setToday] = useState("");
  const [sessions, setSessions] = useState<DaySession[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flags, setFlags] = useState<
    { student_id: string; full_name: string; guardian_phone: string | null; group_name: string | null; streak: number }[]
  >([]);

  useEffect(() => {
    setToday(todayISO());
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !today) return;
    setLoading(true);
    Promise.all([
      listSessionsForDay(supabase, school.schoolId, today),
      listGroups(supabase, school.schoolId),
      supabase.rpc("absence_flags", { p_school_id: school.schoolId, p_threshold: 3 }),
    ])
      .then(([sessionRows, groupRows, flagRows]) => {
        setSessions(sessionRows);
        setGroups(groupRows.filter((row) => row.active));
        setFlags((flagRows.data ?? []) as typeof flags);
        setError(null);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [school.schoolId, today]);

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

  const students = groups.reduce((sum, group) => sum + group.student_count, 0);

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <section>
        <h2 className="mb-3 text-sm font-bold text-muted">إجراءات سريعة</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {QUICK.filter((action) => !action.needs || canUse(school, action.needs)).map((action) => (
            <Link
              key={action.label}
              href={action.href}
              className="flex flex-col items-center gap-2 rounded-[20px] border border-line/60 bg-surface px-1 py-3 text-center transition hover:brightness-110"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                <Icon name={action.icon} className="h-5 w-5" />
              </span>
              <span className="text-[10px] font-bold leading-4 text-fg">{action.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {flags.length > 0 ? (
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-bold text-fg">غياب متكرر</h2>
          <ul className="space-y-2">
            {flags.map((flag) => {
              const phone = waNumber(flag.guardian_phone);
              const wa = phone
                ? `https://wa.me/${phone}?text=${encodeURIComponent(
                    `السلام عليكم، ${flag.full_name} غاب ${flag.streak} حصص ورا بعض في ${flag.group_name ?? ""}. حبيت أطمن حضرتك.`,
                  )}`
                : null;
              return (
                <li key={flag.student_id} className="flex items-center gap-3 rounded-[20px] border border-warn/40 bg-warn/10 px-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-fg">{flag.full_name}</div>
                    <div className="text-[11px] text-muted">
                      غايب {flag.streak} حصص ورا بعض · {flag.group_name ?? "—"}
                    </div>
                  </div>
                  {wa ? (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-warn/20 px-3 py-1.5 text-[11px] font-bold text-warn"
                    >
                      واتساب
                    </a>
                  ) : (
                    <span className="text-[11px] text-muted">مفيش رقم</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-fg">حصص اليوم</h2>
          <div className="flex items-center gap-3">
            {canUse(school, "attendance") ? (
              <Link href="/register" className="text-xs font-bold text-accent">
                سجل الحضور
              </Link>
            ) : null}
            {canManage(school) ? (
              <Link href="/settings" className="text-xs font-bold text-muted">
                الإعدادات
              </Link>
            ) : null}
            <Link href="/schedule" className="flex items-center gap-1 text-xs font-bold text-accent">
              الكل
              <Icon name="chevronLeft" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
        <p className="mb-3 text-[11px] text-muted">
          {today ? formatArabicDate(today) : ""} · {t.count(groups.length)} · {studentsCount(students)}
        </p>

        {error ? <p className="mb-3 rounded-2xl bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p> : null}

        {loading ? (
          <Spinner />
        ) : sessions.length === 0 ? (
          <EmptyState
            title="لا توجد حصص متبقية اليوم"
            hint={`أضف حصة من الجدول أو افتح الحضور ${t.unitTo} موجود${t.orgType === "school" ? "" : "ة"}.`}
            action={
              <Link href="/schedule" className={primaryButton}>
                <Icon name="plus" className="h-4 w-4" />
                إضافة حصة
              </Link>
            }
          />
        ) : (
          <ul className="space-y-2">
            {sessions.map((session) => (
              <li key={session.id} className="flex items-center gap-3 rounded-[20px] border border-line/60 bg-surface px-3 py-3">
                <span className="flex h-10 w-10 flex-col items-center justify-center rounded-2xl bg-accent-2/20 text-fg">
                  <span className="text-xs font-extrabold leading-none">{session.student_count}</span>
                  <span className="text-[8px] leading-tight text-muted">طالب</span>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-fg">{session.group_name}</div>
                  <div className="text-[11px] text-muted">{formatTime(session.starts_at)}</div>
                </div>
                <Link href="/attendance" className="rounded-xl bg-accent/15 px-3 py-1.5 text-[11px] font-bold text-accent">
                  حضور
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
