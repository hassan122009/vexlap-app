"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "./supabase/client";
import type { Role } from "./types";

export interface SchoolContextState {
  loading: boolean;
  userId: string | null;
  userEmail: string | null;
  schoolId: string | null;
  schoolName: string | null;
  role: Role | null;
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
  problem: null,
};

/**
 * Resolves the signed-in user and the school they belong to. Every screen that
 * needs a school uses this so the app has one answer to "who am I and where".
 */
export function useSchool(): SchoolContextState {
  const [state, setState] = useState<SchoolContextState>(INITIAL);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const supabase = getSupabase();
      if (!supabase) {
        if (!cancelled) setState({ ...INITIAL, loading: false, problem: "not-configured" });
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      const user = userData?.user;
      if (!user) {
        if (!cancelled) setState({ ...INITIAL, loading: false, problem: "signed-out" });
        return;
      }

      const { data, error } = await supabase
        .from("memberships")
        .select("role, school_id, schools(name)")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        setState({
          ...INITIAL,
          loading: false,
          userId: user.id,
          userEmail: user.email ?? null,
          problem: error.message,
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

      const joined = (data as { schools?: { name?: string } | { name?: string }[] }).schools;
      const schoolName = Array.isArray(joined) ? joined[0]?.name ?? null : joined?.name ?? null;

      setState({
        loading: false,
        userId: user.id,
        userEmail: user.email ?? null,
        schoolId: (data as { school_id: string }).school_id,
        schoolName,
        role: ((data as { role?: Role }).role ?? null) as Role | null,
        problem: null,
      });
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
