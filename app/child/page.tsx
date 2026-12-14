"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, EmptyState, Notice, Spinner } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { egp } from "@/lib/groups";

interface ChildRow {
  student_id: string;
  student_name: string;
  group_name: string | null;
  present: number;
  absent: number;
  balance: number;
}

export default function ChildPage() {
  const [rows, setRows] = useState<ChildRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user) {
        setSignedIn(false);
        setLoading(false);
        return;
      }

      const { data: links, error: linkError } = await supabase
        .from("guardian_links")
        .select("student_id, students(full_name, classes(name))")
        .eq("profile_id", userData.user.id);
      if (linkError) {
        setError(linkError.message);
        setLoading(false);
        return;
      }

      const built: ChildRow[] = [];
      for (const link of (links ?? []) as Record<string, unknown>[]) {
        const student = (Array.isArray(link.students) ? link.students[0] : link.students) as
          | { full_name?: string; classes?: { name?: string } | { name?: string }[] | null }
          | null;
        const group = Array.isArray(student?.classes) ? student?.classes[0] : student?.classes;
        const studentId = String(link.student_id);

        const [records, enrolments] = await Promise.all([
          supabase.from("attendance_records").select("status").eq("student_id", studentId),
          supabase.from("enrolments").select("id").eq("student_id", studentId),
        ]);

        const counts = { present: 0, absent: 0 };
        for (const row of (records.data ?? []) as { status: string }[]) {
          if (row.status === "present" || row.status === "late") counts.present += 1;
          if (row.status === "absent") counts.absent += 1;
        }

        const enrolmentIds = ((enrolments.data ?? []) as { id: string }[]).map((row) => row.id);
        let balance = 0;
        if (enrolmentIds.length > 0) {
          const [charges, payments] = await Promise.all([
            supabase.from("charges").select("amount").in("enrolment_id", enrolmentIds),
            supabase.from("payments").select("amount").in("enrolment_id", enrolmentIds),
          ]);
          const charged = ((charges.data ?? []) as { amount: number | string }[]).reduce(
            (sum, row) => sum + Number(row.amount ?? 0),
            0,
          );
          const paid = ((payments.data ?? []) as { amount: number | string }[]).reduce(
            (sum, row) => sum + Number(row.amount ?? 0),
            0,
          );
          balance = charged - paid;
        }

        built.push({
          student_id: studentId,
          student_name: student?.full_name ?? "—",
          group_name: group?.name ?? null,
          present: counts.present,
          absent: counts.absent,
          balance,
        });
      }

      setRows(built);
      setLoading(false);
    })();
  }, []);

  return (
    <main className="mx-auto w-full max-w-md px-5 py-8">
      <div className="mb-5 flex items-center gap-2">
        <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`} alt="" className="h-9 w-9 rounded-xl" />
        <span className="font-extrabold text-fg">فيكس لاب</span>
      </div>

      {loading ? (
        <Spinner />
      ) : !signedIn ? (
        <Card>
          <p className="text-sm text-muted">سجّل دخول الأول عشان تشوف بيانات ابنك.</p>
          <Link href="/login" className="mt-3 block text-sm font-bold text-accent">
            دخول
          </Link>
        </Card>
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : rows.length === 0 ? (
        <EmptyState
          title="مفيش طالب مربوط بحسابك"
          hint="لو المدرس بعتلك كود، افتحه من اللينك اللي معاه أو اكتبه في صفحة الكود."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <Card key={row.student_id}>
              <div className="text-sm font-bold text-fg">{row.student_name}</div>
              <div className="text-[11px] text-muted">{row.group_name ?? "بدون مجموعة"}</div>
              <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 text-center">
                <div>
                  <div className="text-lg font-extrabold text-success">{row.present}</div>
                  <div className="text-[10px] text-muted">حضور</div>
                </div>
                <div>
                  <div className="text-lg font-extrabold text-danger">{row.absent}</div>
                  <div className="text-[10px] text-muted">غياب</div>
                </div>
                <div>
                  <div className={`text-lg font-extrabold ${row.balance > 0 ? "text-danger" : "text-fg"}`}>
                    {egp(row.balance)}
                  </div>
                  <div className="text-[10px] text-muted">المتبقي</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
