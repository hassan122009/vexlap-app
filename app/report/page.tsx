"use client";

import { useEffect, useState } from "react";
import { Card, Notice, Spinner } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { egp } from "@/lib/groups";
import { formatArabicDate } from "@/lib/format";

interface ReportData {
  ok: boolean;
  reason?: string;
  student?: string;
  group?: string | null;
  school?: string;
  attendance?: {
    present: number;
    absent: number;
    excused: number;
    sessions: { date: string; status: string }[];
  };
  exams?: { title: string; score: number; max: number; date: string }[];
  money?: { charged: number; paid: number };
}

const STATUS: Record<string, string> = {
  present: "حاضر",
  absent: "غايب",
  late: "متأخر",
  excused: "بإذن",
};

export default function ReportPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getSupabase();
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    if (!supabase || !token) {
      setLoading(false);
      return;
    }
    (async () => {
      const { data: payload, error } = await supabase.rpc("public_report", { p_token: token });
      if (error) setData({ ok: false, reason: error.message });
      else setData(payload as ReportData);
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
      ) : !data?.ok ? (
        <Notice tone="error">
          {data?.reason === "expired"
            ? "اللينك ده انتهت صلاحيته. اطلب لينك جديد من المدرس."
            : "اللينك مش صحيح."}
        </Notice>
      ) : (
        <div className="space-y-3">
          <Card>
            <div className="text-[11px] text-muted">تقرير الطالب</div>
            <div className="mt-1 text-lg font-extrabold text-fg">{data.student}</div>
            <div className="text-[11px] text-muted">
              {data.group ?? "بدون مجموعة"} · {data.school}
            </div>
          </Card>

          <Card>
            <div className="text-sm font-bold text-fg">الحضور</div>
            <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 text-center">
              <div>
                <div className="text-lg font-extrabold text-success">{data.attendance?.present ?? 0}</div>
                <div className="text-[10px] text-muted">حضور</div>
              </div>
              <div>
                <div className="text-lg font-extrabold text-danger">{data.attendance?.absent ?? 0}</div>
                <div className="text-[10px] text-muted">غياب</div>
              </div>
              <div>
                <div className="text-lg font-extrabold text-warn">{data.attendance?.excused ?? 0}</div>
                <div className="text-[10px] text-muted">بإذن</div>
              </div>
            </div>
            {(data.attendance?.sessions ?? []).length > 0 ? (
              <ul className="mt-3 space-y-1">
                {(data.attendance?.sessions ?? []).slice(0, 8).map((session, index) => (
                  <li
                    key={`${session.date}-${index}`}
                    className="flex items-center justify-between rounded-lg border border-line/60 bg-surface-2 px-2 py-1 text-[11px]"
                  >
                    <span className="text-muted">{formatArabicDate(session.date)}</span>
                    <span
                      className={
                        session.status === "absent"
                          ? "font-bold text-danger"
                          : session.status === "late"
                            ? "font-bold text-warn"
                            : "font-bold text-success"
                      }
                    >
                      {STATUS[session.status] ?? session.status}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>

          <Card>
            <div className="text-sm font-bold text-fg">الدرجات</div>
            {(data.exams ?? []).length === 0 ? (
              <div className="mt-2 text-xs text-muted">مفيش امتحانات مسجلة.</div>
            ) : (
              <ul className="mt-2 space-y-1">
                {(data.exams ?? []).map((exam, index) => (
                  <li
                    key={`${exam.title}-${index}`}
                    className="flex items-center justify-between rounded-lg border border-line/60 bg-surface-2 px-2 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-fg">{exam.title}</div>
                      <div className="text-[10px] text-muted">{formatArabicDate(exam.date)}</div>
                    </div>
                    <div className="font-extrabold text-accent" dir="ltr">
                      {exam.score} / {exam.max}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="text-sm font-bold text-fg">الحساب</div>
            <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 text-center">
              <div>
                <div className="text-sm font-extrabold text-fg">{egp(data.money?.charged ?? 0)}</div>
                <div className="text-[10px] text-muted">المطلوب</div>
              </div>
              <div>
                <div className="text-sm font-extrabold text-success">{egp(data.money?.paid ?? 0)}</div>
                <div className="text-[10px] text-muted">المدفوع</div>
              </div>
              <div>
                <div className="text-sm font-extrabold text-danger">
                  {egp((data.money?.charged ?? 0) - (data.money?.paid ?? 0))}
                </div>
                <div className="text-[10px] text-muted">المتبقي</div>
              </div>
            </div>
          </Card>
        </div>
      )}
    </main>
  );
}
