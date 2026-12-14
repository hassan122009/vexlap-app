"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { getSupabase } from "@/lib/supabase/client";

const LINKS = [
  { href: "/dashboard", label: "الرئيسية" },
  { href: "/classes", label: "الفصول" },
  { href: "/students", label: "الطلبة" },
  { href: "/attendance", label: "تسجيل الحضور" },
  { href: "/attendance/today", label: "حضور اليوم" },
];

export default function AppShell({
  children,
  schoolName,
  role,
}: {
  children: ReactNode;
  schoolName?: string | null;
  role?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    const supabase = getSupabase();
    if (supabase) await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link href="/dashboard" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-sm font-black text-white">
              V
            </span>
            <span className="text-sm font-extrabold text-slate-900">فيكس لاب</span>
          </Link>

          {schoolName ? (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              {schoolName}
              {role === "owner" ? " · مالك" : role === "admin" ? " · أدمن" : role === "teacher" ? " · مدرس" : ""}
            </span>
          ) : null}

          <nav className="order-3 -mx-1 flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap px-1 text-[13px] md:order-none md:w-auto md:overflow-visible md:text-sm">
            {LINKS.map((link) => {
              const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`shrink-0 rounded-lg px-3 py-1.5 font-semibold transition ${
                    active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={signOut}
            className="ms-auto rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100"
          >
            خروج
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
