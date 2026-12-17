"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "./supabase/client";
import { setActiveCurrency } from "./groups";
import type { Role } from "./types";

export interface SchoolContextState {
  loading: boolean;
  userId: string | null;
  userEmail: string | null;
  schoolId: string | null;
  schoolName: string | null;
  role: Role | null;
  orgType: string | null;
  orgs: { id: string; name: string; orgType: string; role: string }[];
  /** true only for a VexLap platform admin: the database decides, not the UI */
  platformAdmin: boolean;
  /** what the signed-in role may actually do here, straight from the database */
  grants: Record<string, boolean>;
  switchOrg: (id: string) => void;
  /** re-runs the boot fetch after a timeout or a network failure */
  retry: () => void;
  permissions: { attendance?: boolean; students?: boolean; finance?: boolean };
  /** "not-configured" | "signed-out" | "no-school" | error message */
  problem: string | null;
}

const INITIAL: SchoolContextState = {
  loading: true,
  userId: null,
  userEmail: null,
  schoolId: null,
  schoolName: null,
  role: null,
  orgType: null,
  orgs: [],
  platformAdmin: false,
  grants: {},
  switchOrg: () => {},
  retry: () => {},
  permissions: { attendance: true, students: true, finance: false },
  problem: null,
};

/**
 * Resolves the signed-in user and the school they belong to. Every screen that
 * needs a school uses this so the app has one answer to "who am I and where".
 */
/** Supabase hands network failures back as an error message, not a throw. */
function looksLikeNetwork(message: string): boolean {
  return /fetch|network|failed to fetch|timed out|timeout|abort|load failed/i.test(message);
}

function problemFor(error: unknown): string {
  const name = (error as { name?: string })?.name ?? "";
  const message = (error as Error)?.message ?? "";
  if (name === "AbortError" || name === "TimeoutError" || /abort|timed out|timeout/i.test(message))
    return "timeout";
  return "network";
}

export function useSchool(): SchoolContextState {
  const [state, setState] = useState<SchoolContextState>(INITIAL);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const supabase = getSupabase();
      if (!supabase) {
        if (!cancelled) setState({ ...INITIAL, loading: false, problem: "not-configured" });
        return;
      }

      const { data: userData, error: userError } = await supabase.auth.getUser();
      const user = userData?.user;
      // A failed request is not a signed-out person: say the network failed
      // instead of sending someone to a login screen that will also fail.
      if (!user && userError && looksLikeNetwork(userError.message ?? "")) {
        if (!cancelled) setState({ ...INITIAL, loading: false, problem: "network" });
        return;
      }
      const { data: adminFlag } = await supabase.rpc("is_platform_admin");
      const platformAdmin = adminFlag === true;
      if (!user) {
        if (!cancelled) setState({ ...INITIAL, loading: false, problem: "signed-out" });
        return;
      }

      // my_orgs() answers even for a suspended org, so the app can say why it is
      // closed instead of pretending the account has no organisation.
      const { data: rows, error } = await supabase.rpc("my_orgs");

      if (cancelled) return;

      if (error) {
        setState({
          ...INITIAL,
          loading: false,
          userId: user.id,
          userEmail: user.email ?? null,
          problem: looksLikeNetwork(error.message ?? "") ? "network" : error.message,
        });
        return;
      }

      const list = (rows ?? []) as {
        role?: Role;
        school_id: string;
        permissions?: { attendance?: boolean; students?: boolean; finance?: boolean };
        name?: string;
        org_type?: string;
        currency?: string;
        suspended_at?: string | null;
      }[];
      const orgs = list.map((row) => ({
        id: row.school_id,
        name: row.name ?? "بدون اسم",
        orgType: row.org_type ?? "school",
        role: (row.role ?? "teacher") as string,
      }));
      const saved = typeof window !== "undefined" ? window.localStorage.getItem("vexlap.org") : null;
      const data = list.find((row) => row.school_id === saved) ?? list[0];

      if (data?.suspended_at) {
        setState({
          ...INITIAL,
          loading: false,
          userId: user.id,
          userEmail: user.email ?? null,
          orgs,
          problem: "suspended",
        });
        return;
      }

      if (!data) {
        setState({
          ...INITIAL,
          loading: false,
          userId: user.id,
          userEmail: user.email ?? null,
          problem: "no-school",
        });
        return;
      }

      const schoolName = data.name ?? null;
      const orgType = data.org_type ?? "school";
      setActiveCurrency(data.currency ?? "EGP");

      const { data: grantRows } = await supabase.rpc("my_grants", { p_school_id: data.school_id });
      const grants = (grantRows ?? {}) as Record<string, boolean>;

      setState({
        loading: false,
        userId: user.id,
        userEmail: user.email ?? null,
        grants,
        schoolId: data.school_id,
        schoolName,
        role: (data.role ?? null) as Role | null,
        orgType,
        orgs,
        platformAdmin,
        switchOrg: (id: string) => {
          try {
            window.localStorage.setItem("vexlap.org", id);
          } catch {
            // storage blocked: the reload below still lands on the chosen org
          }
          window.location.reload();
        },
        permissions:
          (data as { permissions?: { attendance?: boolean; students?: boolean; finance?: boolean } }).permissions ??
          { attendance: true, students: true, finance: false },
        problem: null,
        retry: () => {},
      });
    }

    // A rejected fetch used to leave loading:true for ever, which is the
    // infinite "جاري التحميل..." on a phone. Every failure now ends in a state
    // the screen can render, with a retry.
    load().catch((error) => {
      if (cancelled) return;
      setState({ ...INITIAL, loading: false, problem: problemFor(error) });
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
