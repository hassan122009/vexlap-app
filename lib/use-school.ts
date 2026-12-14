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
  switchOrg: (id: string) => void;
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
  switchOrg: () => {},
  permissions: { attendance: true, students: true, finance: false },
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

      const { data: rows, error } = await supabase
        .from("memberships")
        .select("role, school_id, permissions, schools(name, org_type, currency)")
        .eq("user_id", user.id);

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

      const list = (rows ?? []) as {
        role?: Role;
        school_id: string;
        permissions?: { attendance?: boolean; students?: boolean; finance?: boolean };
        schools?: { name?: string; org_type?: string; currency?: string } | { name?: string; org_type?: string; currency?: string }[];
      }[];
      const orgs = list.map((row) => {
        const joined = Array.isArray(row.schools) ? row.schools[0] : row.schools;
        return {
          id: row.school_id,
          name: joined?.name ?? "بدون اسم",
          orgType: joined?.org_type ?? "school",
          role: (row.role ?? "teacher") as string,
        };
      });
      const saved = typeof window !== "undefined" ? window.localStorage.getItem("vexlap.org") : null;
      const data = list.find((row) => row.school_id === saved) ?? list[0];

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

      const joined = (data as { schools?: { name?: string; org_type?: string; currency?: string } | { name?: string; org_type?: string; currency?: string }[] }).schools;
      const row = Array.isArray(joined) ? joined[0] : joined;
      const schoolName = row?.name ?? null;
      const orgType = row?.org_type ?? "school";
      setActiveCurrency(row?.currency ?? "EGP");

      setState({
        loading: false,
        userId: user.id,
        userEmail: user.email ?? null,
        schoolId: (data as { school_id: string }).school_id,
        schoolName,
        role: ((data as { role?: Role }).role ?? null) as Role | null,
        orgType,
        orgs,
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
      });
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
