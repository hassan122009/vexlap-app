"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { Icon } from "./icons";
import { useSchool } from "@/lib/use-school";
import { termsFor } from "@/lib/org";
import { canUse } from "@/lib/permissions";
import ImpersonationPill from "./ImpersonationPill";
import BrandMark from "./BrandMark";
import { onSoundChange, playSound, setSoundEnabled, soundEnabled, unlockAudio } from "@/lib/sound";
import { showLocalNotification } from "@/lib/push";

const TABS = [
  { href: "/dashboard", label: "الرئيسية", icon: "home" },
  { href: "/groups", label: "المجموعات", icon: "groups" },
  { href: "/students", label: "الطلاب", icon: "students" },
  { href: "/schedule", label: "الجدول", icon: "calendar" },
  { href: "/finance", label: "المالية", icon: "wallet" },
];

const TITLES: { match: string; title: string }[] = [
  { match: "/dashboard", title: "لوحة التحكم" },
  { match: "/groups", title: "المجموعات" },
  { match: "/students", title: "الطلاب" },
  { match: "/schedule", title: "مخطط الوقت والجدول" },
  { match: "/finance", title: "المالية" },
  { match: "/attendance/today", title: "حضور اليوم" },
  { match: "/attendance", title: "تسجيل الحضور" },
  { match: "/classes", title: "المجموعات" },
  { match: "/guardians", title: "أولياء الأمور" },
  { match: "/staff", title: "الفريق" },
  { match: "/exams", title: "الامتحانات" },
];

export default function AppShell({
  children,
  schoolName,
  role,
  title,
  actions,
}: {
  children: ReactNode;
  schoolName?: string | null;
  role?: string | null;
  title?: string;
  actions?: ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const school = useSchool();
  const terms = termsFor(school.orgType);
  const ownerLike = school.role === "owner" || school.role === "admin";
  const may = (key: string) => (ownerLike ? true : Boolean(school.grants?.[key]));
  const tabs = TABS.filter((tab) => {
    if (tab.href === "/finance") return may("finance") && canUse(school, "finance");
    if (tab.href === "/students") return may("students_read") && canUse(school, "students");
    if (tab.href === "/attendance") return may("attendance");
    if (tab.href === "/exams") return may("marks_write") || may("attendance");
    if (tab.href === "/groups" || tab.href === "/schedule") return may("classes_read");
    return true;
  }).map((tab) =>
    tab.href === "/groups" ? { ...tab, label: terms.screen } : tab,
  );
  // While the school is still loading every gated tab filters out, which made
  // the bar look broken. Draw all of them, inert, until the role arrives.
  const barTabs = school.loading
    ? TABS.map((tab) => (tab.href === "/groups" ? { ...tab, label: terms.screen } : tab))
    : tabs;
  const resolvedTitle =
    title ??
    (pathname.startsWith("/groups") || pathname.startsWith("/classes")
      ? terms.screen
      : TITLES.find((entry) => pathname.startsWith(entry.match))?.title ?? "فيكس لاب");
  const [unread, setUnread] = useState(0);
  const [sound, setSound] = useState(true);
  const [stuck, setStuck] = useState(false);
  const [documentThemeIsDark, setDocumentThemeIsDark] = useState(false);

  useEffect(() => {
    setDocumentThemeIsDark(document.documentElement.getAttribute("data-theme") === "dark");
  }, [menuOpen]);

  // Sound is on for the three tones that carry meaning, and the switch in the
  // account sheet turns all of it off. Nothing plays before the first tap.
  useEffect(() => {
    setSound(soundEnabled());
    return onSoundChange(() => setSound(soundEnabled()));
  }, []);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // A boot that has not answered in fifteen seconds is a failure, not a wait.
  useEffect(() => {
    if (!school.loading) {
      setStuck(false);
      return;
    }
    const timer = setTimeout(() => setStuck(true), 15000);
    return () => clearTimeout(timer);
  }, [school.loading]);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabase();
    if (!supabase) return;
    Promise.resolve(supabase.rpc("notifications_inbox"))
      .then(({ data }) => {
        if (cancelled) return;
        const payload = data as { ok?: boolean; items?: { opened: boolean }[] } | null;
        if (!payload?.ok) return;
        const next = (payload.items ?? []).filter((item) => !item.opened).length;
        setUnread((previous) => {
          if (next > previous) playSound("notify");
          return next;
        });
      })
      .catch(() => {
        // the bell is not worth an error state; the badge just stays as it was
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const roleLabel =
    role === "owner"
      ? "مالك"
      : role === "admin"
        ? "أدمن"
        : role === "teacher"
          ? "مدرس"
          : role === "assistant"
            ? "مساعد"
            : role === "supervisor"
              ? "مشرف"
              : "";

  async function signOut() {
    const supabase = getSupabase();
    try {
      if (supabase) await supabase.auth.signOut();
    } catch {
      // network failure: still clear the client side below
    }
    try {
      Object.keys(window.localStorage)
        .filter((key) => key.startsWith("sb-") && key.includes("auth-token"))
        .forEach((key) => window.localStorage.removeItem(key));
      Object.keys(window.sessionStorage)
        .filter((key) => key.startsWith("sb-"))
        .forEach((key) => window.sessionStorage.removeItem(key));
    } catch {
      // storage can be blocked; the reload below still lands on the login page
    }
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    window.location.replace(`${basePath}/login/`);
  }

  return (
    <div className="min-h-screen bg-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-2.5">
          <BrandMark size={36} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-extrabold leading-tight text-fg">{schoolName ?? "فيكس لاب"}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-none text-muted">
              <span className="truncate">{roleLabel || (schoolName ?? "")}</span>
              {resolvedTitle ? <span className="truncate opacity-70">· {resolvedTitle}</span> : null}
            </div>
          </div>
          <div className="ms-auto flex items-center gap-1">
            {actions}
            <Link
              href="/notifications"
              aria-label="الإشعارات"
              className="relative flex h-11 w-11 items-center justify-center rounded-xl text-muted transition hover:bg-surface"
            >
              <Icon name="bell" className="h-5 w-5" />
              {unread > 0 && !pathname.startsWith("/notifications") ? (
                <span className="absolute end-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-extrabold leading-none text-white">
                  {unread > 9 ? "٩+" : unread}
                </span>
              ) : null}
            </Link>
            <button
              type="button"
              aria-label="الحساب"
              onClick={() => setMenuOpen((open) => !open)}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-sm font-extrabold text-fg"
            >
              {(schoolName ?? "فيكس").trim().charAt(0)}
            </button>
          </div>
        </div>
        {menuOpen ? (
          <div className="mx-auto w-full max-w-3xl px-4 pb-3">
            <div className="rounded-2xl border border-line bg-surface p-3">
              <button
                type="button"
                onClick={() => {
                  const root = document.documentElement;
                  const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
                  if (next === "dark") root.setAttribute("data-theme", "dark");
                  else root.removeAttribute("data-theme");
                  try {
                    window.localStorage.setItem("vexlap.theme", next);
                  } catch {
                    // storage blocked: the switch still works for this session
                  }
                  setMenuOpen(false);
                }}
                className="mb-2 flex w-full items-center justify-between rounded-xl border border-line px-3 py-2 text-[13px] font-bold text-fg"
              >
                <span>{documentThemeIsDark ? "الوضع النهاري" : "الوضع الليلي"}</span>
                <span className="text-[11px] text-muted">
                  {documentThemeIsDark ? "نهاري" : "ليلي"}
                </span>
              </button>
              <div className="text-[11px] text-muted">
                {terms.orgDef}
              </div>
              <div className="text-sm font-bold text-fg">{schoolName ?? "—"}</div>
              {roleLabel ? <div className="mt-0.5 text-[11px] text-muted">{roleLabel}</div> : null}
              {school.orgs.length > 1 ? (
                <div className="mt-3">
                  <div className="text-[11px] text-muted">تبديل الحساب</div>
                  <div className="mt-1 space-y-1">
                    {school.orgs.map((org) => {
                      const active = org.id === school.schoolId;
                      return (
                        <button
                          key={org.id}
                          type="button"
                          onClick={() => {
                            if (!active) school.switchOrg(org.id);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition ${
                            active ? "border-accent bg-accent/10 text-link" : "border-line bg-surface-2 text-fg"
                          }`}
                        >
                          <span>{org.name}</span>
                          <span className="text-[10px] font-normal text-muted">
                            {termsFor(org.orgType).orgKind}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/staff/`}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-fg"
                >
                  الموظفون
                </a>
                <a
                  href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/guardians/`}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-fg"
                >
                  أولياء الأمور
                </a>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !sound;
                  setSoundEnabled(next);
                  setSound(next);
                  if (next) {
                    unlockAudio();
                    playSound("save");
                  }
                }}
                className="mt-3 flex w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-fg"
              >
                <span>أصوات التطبيق</span>
                <span
                  className={`flex h-6 w-11 items-center rounded-full px-0.5 transition ${
                    sound ? "justify-start bg-accent" : "justify-end bg-line"
                  }`}
                >
                  <span className="h-5 w-5 rounded-full bg-white shadow" />
                </span>
              </button>
              <p className="mt-1 text-[10px] leading-4 text-muted">
                بيصوّت مع المسح والحفظ. مفيش صوت لما الصفحة تفتح، ومفيش صوت لو العملية فشلت.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    playSound("scan");
                    window.setTimeout(() => playSound("save"), 450);
                  }}
                  className="flex flex-1 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-fg"
                >
                  اختبار الصوت
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    showLocalNotification("فيكس لاب", "ده اختبار إشعار: كده هيوصلك أول ما الكارت يتسجل.").then(
                      (ok) => {
                        if (!ok) alert("المتصفح رفض يعرض الإشعار. اسمح بالإشعارات للموقع وجرب تاني.");
                      },
                    );
                  }}
                  className="flex flex-1 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-fg"
                >
                  اختبار إشعار
                </button>
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={signOut}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-danger"
                >
                  <Icon name="logout" className="h-4 w-4" />
                  خروج
                </button>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-muted"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </header>

      <main className="rise mx-auto w-full max-w-3xl px-4 pb-32 pt-4">
        {stuck && school.loading ? (
          <div className="rounded-[22px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
            <h2 className="text-[15px] font-extrabold text-fg">مش قادر أحمّل بياناتك</h2>
            <p className="mt-1 text-[12px] leading-6 text-muted">
              الصفحة واقفة على التحميل من غير ما الشبكة ترد. البيانات محفوظة، جرّب تاني.
            </p>
            <button
              type="button"
              onClick={() => {
                setStuck(false);
                school.retry();
              }}
              className="mt-3 inline-flex h-11 items-center rounded-xl bg-accent px-4 text-[13px] font-bold text-white"
            >
              جرّب تاني
            </button>
          </div>
        ) : (
          children
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 pb-3">
        <div className="mx-auto w-full max-w-3xl px-3">
          <div className="flex items-stretch justify-between gap-1 rounded-[24px] border border-line/60 bg-surface/95 px-2 py-2 shadow-[0_-10px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur">
            {barTabs.map((tab) => {
              const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-disabled={school.loading || undefined}
                  tabIndex={school.loading ? -1 : undefined}
                  className={`flex flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-bold transition ${
                    school.loading
                      ? "pointer-events-none text-muted/50"
                      : active
                        ? "bg-accent/15 text-link"
                        : "text-muted"
                  }`}
                >
                  <Icon name={tab.icon} className="h-5 w-5" strokeWidth={active ? 2 : 1.7} />
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
      <ImpersonationPill />
    </div>
  );
}
