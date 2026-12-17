"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import StoreSection from "@/components/StoreSection";
import { EmptyState, SkeletonList, Spinner, primaryButton } from "@/components/ui";
import { Icon } from "@/components/icons";
import CountUp from "@/components/CountUp";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { ar, termsFor } from "@/lib/org";
import { egp, listGroups, listSessionsForDay, type DaySession, type GroupSummary } from "@/lib/groups";
import { arabicCount, formatArabicDate, studentsCount, todayISO, waNumber } from "@/lib/format";
import { canManage, canUse } from "@/lib/permissions";

const QUICK: { label: string; icon: string; href: string; needs?: "attendance" | "students" | "finance" | "classes" }[] = [
  { label: "تسجيل الحضور", icon: "check", href: "/attendance", needs: "attendance" },
  { label: "إضافة طالب", icon: "userPlus", href: "/students", needs: "students" },
  { label: "حصة جديدة", icon: "calendarPlus", href: "/schedule", needs: "classes" },
  { label: "التقارير", icon: "chart", href: "/attendance/today", needs: "attendance" },
  { label: "تقارير أولياء الأمور", icon: "guardians", href: "/students", needs: "students" },
  { label: "طلاب عليهم متأخرات", icon: "wallet", href: "/finance/?chip=due", needs: "finance" },
];

/** owner and admins do everything; everyone else follows the role's grants */
function may(school: { role?: string | null; grants?: Record<string, boolean> }, key: string): boolean {
  if (school.role === "owner" || school.role === "admin") return true;
  return Boolean(school.grants?.[key]);
}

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
  const [moreActions, setMoreActions] = useState(false);
  const [today, setToday] = useState("");
  const [sessions, setSessions] = useState<DaySession[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [staffCount, setStaffCount] = useState(0);
  const [stats, setStats] = useState<{
    students: number;
    classes: number;
    due: number;
    present: number;
    expected: number;
    openSessions: number;
    sessionsToday: number;
  } | null>(null);
  const [staffDismissed, setStaffDismissed] = useState(false);
  const [flags, setFlags] = useState<
    { student_id: string; full_name: string; guardian_phone: string | null; group_name: string | null; streak: number }[]
  >([]);

  const [createdName, setCreatedName] = useState("");

  useEffect(() => {
    setToday(todayISO());
    try {
      const params = new URLSearchParams(window.location.search);
      const created = params.get("new");
      if (created) setCreatedName(created);
    } catch {
      // no query string: nothing to announce
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !today) return;
    const schoolId = school.schoolId;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [sessionRows, groupRows, flagRows, memberRows, flagRow, studentRows, balanceRows] = await Promise.all([
          listSessionsForDay(supabase, schoolId, today),
          listGroups(supabase, schoolId),
          supabase.rpc("absence_flags", { p_school_id: schoolId, p_threshold: 3 }),
          supabase.from("memberships").select("user_id").eq("school_id", schoolId),
          supabase.from("schools").select("setup_staff_dismissed").eq("id", schoolId).maybeSingle(),
          supabase
            .from("students")
            .select("id", { count: "exact", head: true })
            .eq("school_id", schoolId)
            .eq("active", true),
          canUse(school, "finance")
            ? supabase.rpc("school_balances", { p_school_id: schoolId })
            : Promise.resolve({ data: [] as { balance: number }[], error: null }),
        ]);
        if (cancelled) return;

        const daySessions = sessionRows as DaySession[];
        const activeGroups = (groupRows as GroupSummary[]).filter((row) => row.active);
        const due = ((balanceRows.data ?? []) as { balance: number }[]).reduce(
          (sum, row) => sum + Math.max(Number(row.balance) || 0, 0),
          0,
        );

        // Today's attendance, from the same records the register writes.
        let present = 0;
        let openSessions = 0;
        const sessionIds = daySessions.map((row) => row.id);
        if (sessionIds.length > 0) {
          const { data: recordRows } = await supabase
            .from("attendance_records")
            .select("session_id, status")
            .in("session_id", sessionIds);
          if (cancelled) return;
          const records = (recordRows ?? []) as { session_id: string; status: string }[];
          present = records.filter((row) => row.status === "present" || row.status === "late").length;
          const marked = new Set(records.map((row) => row.session_id));
          openSessions = sessionIds.filter((id) => !marked.has(id)).length;
        }

        setStats({
          students: studentRows.count ?? 0,
          classes: activeGroups.length,
          due,
          present,
          expected: daySessions.reduce((sum, row) => sum + row.student_count, 0),
          openSessions,
          sessionsToday: daySessions.length,
        });
        setStaffCount(((memberRows.data ?? []) as { user_id: string }[]).length);
        setStaffDismissed(Boolean((flagRow.data as { setup_staff_dismissed?: boolean } | null)?.setup_staff_dismissed));
        setSessions(daySessions);
        setGroups(activeGroups);
        setFlags((flagRows.data ?? []) as typeof flags);
        setError(null);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [school.schoolId, today, school.role, school.permissions]);

  if (school.loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <div className="space-y-2">
          <div className="skeleton h-40 rounded-[26px]" />
          <div className="skeleton h-14 rounded-[20px]" />
          <div className="grid grid-cols-2 gap-2">
            <div className="skeleton h-20 rounded-[20px]" />
            <div className="skeleton h-20 rounded-[20px]" />
          </div>
          <div className="skeleton h-5 w-32 rounded-lg" />
          <SkeletonList rows={2} />
        </div>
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

  const students = groups.reduce((sum, group) => sum + group.student_count, 0);
  const hasClass = groups.length > 0;
  const hasStudents = students > 0;
  const showsStaffStep = school.orgType !== "private";
  const staffRequired = school.orgType === "school";
  const hasStaff = staffCount > 1;
  const staffStepOpen = staffRequired && !hasStaff && !staffDismissed;
  const hasBasics = hasClass && hasStudents;
  const setupDone = hasBasics && !staffStepOpen;
  const currentStep = !hasClass ? 1 : !hasStudents ? 2 : staffStepOpen ? 3 : 0;
  const setupSteps: { n: number; title: string; hint: string; href: string; action: string; done: boolean; optional?: boolean }[] = [
    {
      n: 1,
      title: `اعمل أول ${t.unit}`,
      hint: `من غير ${t.unit} مفيش طلبة ولا حضور.`,
      href: "/groups",
      action: `اعمل ${t.unit}`,
      done: hasClass,
    },
    {
      n: 2,
      title: `أضف ${t.unitDef === "الفصل" ? "طلبة الفصل" : "طلبة المجموعة"}`,
      hint: hasClass ? `افتح ${t.unitDef} وأضف الأسماء والأكواد.` : `بعد ما تعمل ${t.unitDef}.`,
      href: "/students",
      action: "أضف طلبة",
      done: hasStudents,
    },
  ];
  if (showsStaffStep) {
    setupSteps.push({
      n: 3,
      title: "اعمل دعوة للمدرسين",
      hint: staffRequired ? "لينك لكل مدرس، بيدخل بيه بصلاحيات محددة." : "اختياري. لو شغال لوحدك، سيبها.",
      href: "/staff",
      action: "دعوة مدرس",
      done: hasStaff,
      optional: !staffRequired,
    });
  }

  const listedSteps = setupSteps.length;
  const listedDone = setupSteps.filter((step) => step.done).length;

  const setupBlock =
    !loading && canManage(school) && !hasBasics ? (
      <section>
        <div className="rounded-[22px] border border-accent/40 bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-fg">
              جهّز {t.orgDef} في {arabicCount(listedSteps, "خطوة", "خطوتين", "خطوات", "خطوة")}
            </h2>
            <span className="rounded-lg bg-accent/15 px-2 py-0.5 text-[11px] font-bold text-link">
              {listedDone} من {listedSteps}
            </span>
          </div>
          <ol className="mt-3 space-y-2">
            {setupSteps.map((step) => {
              const isCurrent = step.n === currentStep;
              const locked = step.n > currentStep && !step.done;
              return (
                <li
                  key={step.n}
                  className={`rounded-2xl border px-3 py-3 ${
                    step.done
                      ? "border-success/40 bg-success/5"
                      : isCurrent
                        ? "border-accent bg-accent/10"
                        : "border-line/60 bg-surface-2 opacity-70"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                        step.done ? "bg-success/20 text-success" : isCurrent ? "bg-accent text-white" : "bg-surface text-muted"
                      }`}
                    >
                      {step.done ? <Icon name="check" className="h-4 w-4" /> : step.n}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-xs font-bold ${step.done ? "text-muted" : "text-fg"}`}>{step.title}</span>
                        {step.optional ? (
                          <span className="rounded-md bg-surface px-1.5 py-0.5 text-[9px] font-bold text-muted">اختياري</span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-[11px] leading-5 text-muted">{step.done ? "تم" : step.hint}</div>
                    </div>
                  </div>
                  {isCurrent ? (
                    <div className="mt-2 flex flex-col items-stretch gap-2 ps-11">
                      <Link href={step.href} className={`${primaryButton} w-full px-3 py-2 text-[11px]`}>
                        {step.action}
                      </Link>
                      {step.n === 3 ? (
                        <button
                          type="button"
                          className="text-[10px] font-bold text-muted underline decoration-line underline-offset-4"
                          onClick={async () => {
                            const supabase = getSupabase();
                            if (!supabase || !school.schoolId) return;
                            const { error: dismissError } = await supabase
                              .from("schools")
                              .update({ setup_staff_dismissed: true })
                              .eq("id", school.schoolId);
                            if (!dismissError) setStaffDismissed(true);
                          }}
                        >
                          مش محتاج مدرسين دلوقتي
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-[11px] leading-5 text-muted">
            الأرقام والإجراءات السريعة بتظهر أول ما يبقى عندك {t.unit} وطالب. اللي هنا خطوات التجهيز بس، وأي خطوة
            فاضلة بتفضل سطر واحد فوق اللوحة.
          </p>
        </div>
      </section>
    ) : null;

  const ownerLike = school.role === "owner" || school.role === "admin";
  const allowedActions = QUICK.filter((action) => {
    if (!action.needs) return true;
    if (ownerLike) return action.needs === "classes" ? true : canUse(school, action.needs);
    const key =
      action.needs === "attendance"
        ? "attendance"
        : action.needs === "finance"
          ? "finance"
          : action.needs === "classes"
            ? "classes_write"
            : "students_write";
    return Boolean(school.grants?.[key]);
  }).sort((a, b) => {
    // the thing that expires today comes first, and only when there is such a thing
    const weight = (action: { needs?: string }) =>
      action.needs === "attendance" && (stats?.openSessions ?? 0) > 0 ? 0 : action.needs === "attendance" ? 9 : 1;
    return weight(a) - weight(b);
  });

  const canSeeMoney = may(school, "finance");
  const heroShowsStudents = !canSeeMoney && stats !== null && stats.expected === 0;
  const heroLabel =
    stats === null
      ? ""
      : stats.expected > 0
        ? "حضور النهاردة"
        : canSeeMoney
          ? "المتأخرات"
          : "طالب في فصولك";
  const heroValue =
    stats === null
      ? "—"
      : stats.expected > 0
        ? `${stats.present} من ${stats.expected}`
        : canSeeMoney
          ? stats.due > 0
            ? egp(stats.due)
            : "مفيش"
          : stats.students;
  const heroTone =
    stats !== null && stats.expected === 0 && canSeeMoney
      ? stats.due > 0
        ? "text-danger"
        : "text-success"
      : "text-fg";
  const heroNote =
    stats === null
      ? ""
      : stats.expected > 0
        ? stats.openSessions > 0
          ? `لسه فاضل ${arabicCount(stats.openSessions, "حصة واحدة", "حصتين", "حصص", "حصة")} النهاردة`
          : "كل حصص النهاردة اتسجل حضورها"
        : canSeeMoney
          ? "مستحقة على طلبة المدرسة"
          : `في ${arabicCount(stats.classes, "فصل واحد", "فصلين", "فصول", "فصل")}`;

  // Tiles are laid out from how many there actually are, so a two-column grid
  // never leaves a hole when the row holds one or three.
  const tiles: { href: string; label: string; value: number; wide?: boolean }[] = [];
  if (stats !== null) {
    if (!heroShowsStudents && may(school, "students_read"))
      tiles.push({ href: "/students", label: "الطلاب", value: stats.students, wide: true });
    if (may(school, "classes_read"))
      tiles.push({ href: "/groups", label: t.unitPluralDef, value: stats.classes });
    if (heroLabel !== "حضور النهاردة" && may(school, "attendance"))
      tiles.push({ href: "/attendance/today", label: "حصص النهاردة", value: stats.sessionsToday });
  }
  const tileCols =
    tiles.length === 1 ? "grid-cols-1" : tiles.length === 2 ? "grid-cols-2" : "grid-cols-2";

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      {school.platformAdmin ? (
        <section className="mb-4">
          <a
            href="/platform/"
            className="flex items-center justify-between rounded-[18px] border border-accent/40 bg-accent/10 px-3 py-2 text-[11px] font-bold text-link"
          >
            إدارة المنصة
            <span className="text-[10px] text-muted">كل المؤسسات</span>
          </a>
        </section>
      ) : null}
      {createdName ? (
        <section className="mb-4">
          <div className="rounded-[18px] border border-success/40 bg-success/10 px-3 py-2 text-[11px] font-bold leading-5 text-success">
            {`اتعملت ${createdName}، وهي اللي مفتوحة دلوقتي.`}
          </div>
        </section>
      ) : null}
      {setupBlock}
      {canManage(school) && hasBasics && staffStepOpen ? (
        <section className="mb-4">
          <div className="flex items-center gap-2 rounded-[18px] border border-accent/40 bg-accent/10 px-3 py-2">
            <span className="min-w-0 flex-1 text-[11px] font-bold leading-5 text-fg">
              فاضل خطوة واحدة: اعمل دعوة للمدرسين
            </span>
            <Link href="/staff" className="shrink-0 rounded-xl bg-accent px-3 py-1.5 text-[11px] font-bold text-white">
              دعوة مدرس
            </Link>
            <button
              type="button"
              className="shrink-0 text-[10px] font-bold text-muted underline decoration-line underline-offset-4"
              onClick={async () => {
                const supabase = getSupabase();
                if (!supabase || !school.schoolId) return;
                const { error: dismissError } = await supabase
                  .from("schools")
                  .update({ setup_staff_dismissed: true })
                  .eq("id", school.schoolId);
                if (!dismissError) setStaffDismissed(true);
              }}
            >
              مش محتاج
            </button>
          </div>
        </section>
      ) : null}
      <>
      {stats ? (
        <section className="mb-4">
          <div className="rounded-[26px] bg-raised p-5 shadow-[var(--shadow-raised)]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="t-eyebrow text-muted">{heroLabel}</div>
                <div className={`t-display mt-0.5 ${heroTone}`}>{heroValue}</div>
                <div className="t-second mt-1 text-muted">{heroNote}</div>
              </div>
              {may(school, "finance") && stats.expected > 0 ? (
                <Link href="/finance/?chip=due" className="shrink-0 text-end">
                  <div className="eyebrow text-muted">المتأخرات</div>
                  <div className={`figure mt-1 ${stats.due > 0 ? "text-danger" : "text-success"}`}>
                    {stats.due > 0 ? egp(stats.due) : "مفيش"}
                  </div>
                </Link>
              ) : null}
            </div>
            {may(school, "attendance") && stats.openSessions > 0 ? (
              <Link href="/attendance/today" className={`${primaryButton} mt-4 flex min-h-[48px] w-full items-center justify-center text-[15px]`}>
                سجّل الحضور
              </Link>
            ) : null}
          </div>

          {tiles.length > 0 ? (
            <div className={`mt-2 grid gap-2 ${tileCols}`}>
              {tiles.map((tile) => (
                <Link
                  key={tile.href}
                  href={tile.href}
                  className={`flex items-baseline justify-between rounded-[20px] bg-surface px-4 py-3 shadow-[var(--shadow-card)] transition hover:brightness-[1.02] ${
                    tile.wide && tiles.length > 1 ? "col-span-2" : ""
                  }`}
                >
                  <span className="t-eyebrow text-muted">{tile.label}</span>
                  <CountUp value={tile.value} className="t-figure text-fg" />
                </Link>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {allowedActions.length > 0 ? (
      <section>
        <h2 className="mb-2 text-[13px] font-bold text-muted">إجراءات سريعة</h2>
        <div className="grid grid-cols-4 gap-2">
          {allowedActions.slice(0, moreActions ? 99 : 3).map((action) => (
            <Link
              key={action.label}
              href={action.href}
              className="flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-[20px] border border-line/60 bg-surface px-1 py-3 text-center transition hover:brightness-110"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/12 text-link">
                <Icon name={action.icon} className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-bold leading-4 text-fg">{action.label}</span>
            </Link>
          ))}
          {allowedActions.length > 3 ? (
            <button
              type="button"
              onClick={() => setMoreActions((open) => !open)}
              className="flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-[20px] border border-line/60 bg-surface px-1 py-3 text-center text-muted"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-surface-2 text-muted">
                <Icon name={moreActions ? "close" : "plus"} className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-bold leading-4">{moreActions ? "أقل" : "المزيد"}</span>
            </button>
          ) : null}
        </div>
      </section>
      ) : null}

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

      {may(school, "classes_read") || may(school, "attendance") ? (
      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="t-title text-fg">حصص اليوم</h2>
            <p className="t-second mt-0.5 text-muted">
              {today ? formatArabicDate(today) : ""} · {t.count(groups.length)} · {studentsCount(students)}
            </p>
          </div>
          {may(school, "classes_read") ? (
            <Link href="/schedule" className="flex min-h-[44px] items-center gap-1 text-[13px] font-semibold text-link">
              الكل
              <Icon name="chevronLeft" className="h-4 w-4" />
            </Link>
          ) : null}
        </div>
        <div className="mb-3 flex items-center gap-4">
          {may(school, "attendance") ? (
            <Link href="/register" className="flex min-h-[44px] items-center text-[13px] font-semibold text-link">
              سجل الحضور
            </Link>
          ) : null}
          {canManage(school) ? (
            <Link href="/settings" className="flex min-h-[44px] items-center text-[13px] font-semibold text-muted">
              الإعدادات
            </Link>
          ) : null}
        </div>

        {error ? <p className="mb-3 rounded-2xl bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p> : null}

        {loading ? (
          <SkeletonList rows={2} />
        ) : sessions.length === 0 ? (
          <p className="t-second text-muted">مفيش حصص النهاردة</p>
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
                <Link href="/attendance" className="rounded-xl bg-accent/15 px-3 py-1.5 text-[11px] font-bold text-link">
                  حضور
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      ) : null}
      <StoreSection schoolId={school.schoolId} />
      </>
    </AppShell>
  );
}
