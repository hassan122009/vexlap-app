"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";

const KEY = "vexlap.impersonation";

interface Saved {
  token: string;
  adminAccess: string;
  adminRefresh: string;
  targetName: string;
  expiresAt: string;
}

/**
 * The operator's own way out of a session. It renders only in the browser that
 * opened the session, so the school never sees anything about it.
 */
export default function ImpersonationPill() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) setSaved(JSON.parse(raw) as Saved);
    } catch {
      // storage blocked: nothing to show
    }
  }, []);

  if (!saved) return null;

  async function exit() {
    const supabase = getSupabase();
    if (!supabase || !saved) return;
    setBusy(true);
    setError(null);
    try {
      const closed = await supabase.rpc("impersonation_close", { p_token: saved.token, p_outcome: "closed by operator" });
      const body = closed.data as { ok?: boolean; error?: string } | null;
      if (closed.error || body?.ok === false) {
        setError(closed.error?.message ?? body?.error ?? "مش قادر أقفل الجلسة");
        setBusy(false);
        return;
      }
      await supabase.auth.setSession({ access_token: saved.adminAccess, refresh_token: saved.adminRefresh });
    } catch (error) {
      setError(error instanceof Error ? error.message : "مش قادر أقفل الجلسة");
      setBusy(false);
      return;
    }
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      // ignore
    }
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    window.location.replace(`${basePath}/platform/`);
  }

  return (
    <>
      <div aria-hidden className="h-32" />
      <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
      <div className="flex items-center gap-2 rounded-full border border-danger/50 bg-surface px-3 py-1.5 shadow-lg">
        <span className="h-2 w-2 rounded-full bg-danger" />
        <span className="text-[11px] font-bold text-fg">جلسة متابعة: {saved.targetName}</span>
        {error ? <span className="text-[10px] font-bold text-danger">{error}</span> : null}
        <button
          type="button"
          onClick={exit}
          disabled={busy}
          className="rounded-full bg-danger/15 px-2.5 py-1 text-[11px] font-extrabold text-danger"
        >
          {busy ? "..." : "إنهاء"}
        </button>
      </div>
      </div>
    </>
  );
}
