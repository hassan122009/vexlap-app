"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { EmptyState, Notice, SectionTitle, Spinner, ghostButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";

interface LinkRow {
  id: string;
  relation: string;
  guardian_name: string;
  guardian_email: string;
  student_name: string;
  group_name: string | null;
}

const RELATIONS: Record<string, string> = {
  father: "الأب",
  mother: "الأم",
  guardian: "ولي أمر",
  self: "الطالب نفسه",
};

export default function GuardiansPage() {
  const school = useSchool();
  const [rows, setRows] = useState<LinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    const { data, error: readError } = await supabase
      .from("guardian_links")
      .select("id, relation, profiles(full_name, email), students(full_name, classes(name))")
      .eq("school_id", school.schoolId)
      .order("created_at", { ascending: false });

    if (readError) {
      setError(readError.message);
      setLoading(false);
      return;
    }

    const mapped = ((data ?? []) as Record<string, unknown>[]).map((row) => {
      const profile = (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles) as
        | { full_name?: string; email?: string }
        | null;
      const student = (Array.isArray(row.students) ? row.students[0] : row.students) as
        | { full_name?: string; classes?: { name?: string } | { name?: string }[] | null }
        | null;
      const group = Array.isArray(student?.classes) ? student?.classes[0] : student?.classes;
      return {
        id: String(row.id),
        relation: String(row.relation ?? "guardian"),
        guardian_name: profile?.full_name ?? "بدون اسم",
        guardian_email: profile?.email ?? "—",
        student_name: student?.full_name ?? "—",
        group_name: group?.name ?? null,
      };
    });
    setRows(mapped);
    setError(null);
    setLoading(false);
  }, [school.schoolId]);

  useEffect(() => {
    if (school.schoolId) load();
  }, [school.schoolId, load]);

  async function removeLink(id: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { error: deleteError } = await supabase.from("guardian_links").delete().eq("id", id);
    setBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    await load();
  }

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

  return (
    <AppShell schoolName={school.schoolName} role={school.role}>
      <SectionTitle hint="كل حساب ولي أمر مربوط بالطلبة اللي بيشوفهم، وتقدر تشيل أي ربط.">
        أولياء الأمور
      </SectionTitle>

      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          title="مفيش حسابات أولياء أمور مربوطة"
          hint="لما ولي أمر يستخدم كود الدعوة اللي المدرس بيبعتهوله على واتساب، هيظهر هنا مع اسم الطالب."
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-2xl border border-line bg-surface px-3 py-3">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-fg">{row.guardian_name}</div>
                  <div className="truncate text-[11px] text-muted" dir="ltr">
                    {row.guardian_email}
                  </div>
                  <div className="mt-1 text-[11px] text-muted">
                    {RELATIONS[row.relation] ?? row.relation} · {row.student_name}
                    {row.group_name ? ` · ${row.group_name}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  className={`${ghostButton} shrink-0 text-danger`}
                  disabled={busy}
                  onClick={() => removeLink(row.id)}
                >
                  شيل الربط
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
