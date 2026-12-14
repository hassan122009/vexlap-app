"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { EmptyState, Field, Notice, Spinner, inputClass, primaryButton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { listGroups, listSessionsForDay, type DaySession, type GroupSummary } from "@/lib/groups";
import { todayISO } from "@/lib/format";
import { termsFor } from "@/lib/org";
import SlotEditor from "@/components/SlotEditor";
import TimePicker from "@/components/TimePicker";
import { joinTime, splitTime } from "@/lib/format";

const STATUS_LABELS: Record<string, string> = {
  upcoming: "قادمة",
  done: "تمت",
  cancelled: "ملغاة",
  postponed: "مؤجلة",
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

const AR_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function dayStrip(base: string): { iso: string; day: string; date: number }[] {
  const start = new Date(`${base}T00:00:00`);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const offset = date.getTimezoneOffset() * 60 * 1000;
    return {
      iso: new Date(date.getTime() - offset).toISOString().slice(0, 10),
      day: AR_DAYS[date.getDay()],
      date: date.getDate(),
    };
  });
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const suffix = hours < 12 ? "ص" : "م";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes} ${suffix}`;
}

export default function SchedulePage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [today, setToday] = useState("");
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState<"agenda" | "fixed">("agenda");
  const [sessions, setSessions] = useState<DaySession[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [time, setTime] = useState("17:00");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const iso = todayISO();
    setToday(iso);
    setSelected(iso);
  }, []);

  const days = useMemo(() => (today ? dayStrip(today) : []), [today]);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !selected) return;
    setLoading(true);
    try {
      const [sessionRows, groupRows] = await Promise.all([
        listSessionsForDay(supabase, school.schoolId, selected),
        listGroups(supabase, school.schoolId),
      ]);
      setSessions(sessionRows);
      setGroups(groupRows.filter((row) => row.active));
      setGroupId((current) => current || groupRows.filter((row) => row.active)[0]?.group_id || "");
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [school.schoolId, selected]);

  useEffect(() => {
    if (school.schoolId && selected) load();
  }, [school.schoolId, selected, load]);

  async function addSession(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !groupId) return;
    setBusy(true);
    try {
      const startsAt = new Date(`${selected}T${time}:00`);
      const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
      const { data: clash } = await supabase
        .from("sessions")
        .select("id, classes(name)")
        .eq("school_id", school.schoolId)
        .eq("group_id", groupId)
        .eq("starts_at", startsAt.toISOString())
        .limit(1);
      if (clash && clash.length > 0) {
        const joined = (clash[0] as { classes?: { name?: string } | { name?: string }[] | null }).classes;
        const className = (Array.isArray(joined) ? joined[0]?.name : joined?.name) ?? groups.find((g) => g.group_id === groupId)?.group_name ?? "";
        setError(`فيه حصة للفصل ده في نفس الوقت: ${className} — ${formatTime(startsAt.toISOString())}. غيّر الوقت أو اختار ${t.unit} تاني.`);
        setBusy(false);
        return;
      }
      const { error: insertError } = await supabase.from("sessions").insert({
        school_id: school.schoolId,
        group_id: groupId,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        status: "upcoming",
        from_timetable: false,
      });
      if (insertError) throw new Error(insertError.message);
      setFormOpen(false);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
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
      <div className="flex gap-1 rounded-2xl border border-line/60 bg-surface p-1">
        <button
          type="button"
          onClick={() => setTab("agenda")}
          className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold transition ${tab === "agenda" ? "bg-accent text-white" : "text-muted"}`}
        >
          أجندة الحصص
        </button>
        <button
          type="button"
          onClick={() => setTab("fixed")}
          className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold transition ${tab === "fixed" ? "bg-accent text-white" : "text-muted"}`}
        >
          الجدول الثابت
        </button>
      </div>

      {tab === "agenda" ? (
        <>
          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {days.map((day) => {
              const active = day.iso === selected;
              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setSelected(day.iso)}
                  className={`flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border text-[10px] font-bold transition ${
                    active ? "border-accent bg-accent/15 text-accent" : "border-line/60 bg-surface text-muted"
                  }`}
                >
                  <span>{day.day}</span>
                  <span className="mt-0.5 text-base font-extrabold">{day.date}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-fg">حصص اليوم</h2>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted">{selected === today ? "النهاردة" : selected}</span>
              {!formOpen ? (
                <button
                  type="button"
                  onClick={() => setFormOpen(true)}
                  className="rounded-xl border border-accent/40 px-2.5 py-1.5 text-[11px] font-bold text-accent"
                >
                  + حصة
                </button>
              ) : null}
            </div>
          </div>

          {error ? (
            <div className="mt-3">
              <Notice tone="error">{error}</Notice>
            </div>
          ) : null}

          {formOpen ? (
            <form onSubmit={addSession} className="mt-3 space-y-3 rounded-[22px] border border-line/70 bg-surface p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="المجموعة">
                  <select className={inputClass} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                    {groups.length === 0 ? <option value="">مفيش مجموعات</option> : null}
                    {groups.map((group) => (
                      <option key={group.group_id} value={group.group_id}>
                        {group.group_name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="الوقت">
                  <TimePicker value={splitTime(time)} onChange={(next) => setTime(joinTime(next.hour, next.minute, next.meridiem))} />
                </Field>
              </div>
              <button type="submit" className={`${primaryButton} w-full`} disabled={busy || !groupId}>
                {busy ? "بيتحفظ..." : "أضف الحصة"}
              </button>
            </form>
          ) : null}

          <div className="mt-3">
            {loading ? (
              <Spinner />
            ) : sessions.length === 0 ? (
              <EmptyState
                title="لا توجد حصص مجدولة لهذا اليوم"
                hint="أضف حصة بوقتها، وهتظهر هنا وفي لوحة التحكم."
                illustration="calendar"
                action={
                  <button type="button" className={primaryButton} onClick={() => setFormOpen(true)}>
                    <Icon name="plus" className="h-4 w-4" />
                    إضافة حصة الآن
                  </button>
                }
              />
            ) : (
              <ul className="space-y-2">
                {sessions.map((session) => (
                  <li key={session.id} className="flex items-center gap-3 rounded-[20px] border border-line/60 bg-surface px-3 py-3">
                    <span className="rounded-xl bg-accent-2/20 px-2 py-1 text-[11px] font-extrabold text-fg">
                      {formatTime(session.starts_at)}
                    </span>
                    <div className="min-w-0 flex-1 truncate text-sm font-bold text-fg">{session.group_name}</div>
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">{statusLabel(session.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        <div className="mt-4">
          <EmptyState
            title="الجدول الثابت لسه فاضي"
            hint="ضيف مواعيد الأسبوع وولّد منها الحصص."
            illustration="calendar"
          />
        </div>
      )}

      <div className="mt-4">
        <SlotEditor />
      </div>
    </AppShell>
  );
}
