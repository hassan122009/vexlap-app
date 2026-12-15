"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { termsFor } from "@/lib/org";
import { arabicTime, joinTime } from "@/lib/format";
import TimePicker, { type TimeParts } from "@/components/TimePicker";
import { Card, EmptyState, Field, Notice, Spinner, ghostButton, inputClass, primaryButton } from "@/components/ui";

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

interface Slot {
  id: string;
  group_id: string;
  weekday: number;
  starts_at: string;
  ends_at: string;
  room: string | null;
}

export default function SlotEditor() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [groupId, setGroupId] = useState("");
  const [weekday, setWeekday] = useState(0);
  const [startTime, setStartTime] = useState<TimeParts>({ hour: 4, minute: 0, meridiem: "م" });
  const [endTime, setEndTime] = useState<TimeParts>({ hour: 5, minute: 30, meridiem: "م" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    const [groupRows, slotRows] = await Promise.all([
      supabase.from("classes").select("id, name").eq("school_id", school.schoolId).eq("active", true).order("name"),
      supabase.from("group_slots").select("id, group_id, weekday, starts_at, ends_at, room").eq("school_id", school.schoolId).order("weekday"),
    ]);
    setGroups((groupRows.data ?? []) as { id: string; name: string }[]);
    setSlots((slotRows.data ?? []) as Slot[]);
    if (!groupId && groupRows.data?.[0]) setGroupId(groupRows.data[0].id);
    setError(groupRows.error?.message ?? slotRows.error?.message ?? null);
    setLoading(false);
  }, [school.schoolId, groupId]);

  useEffect(() => {
    if (school.schoolId) load();
  }, [school.schoolId, load]);

  async function addSlot(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !groupId) return;
    setBusy(true);
    setError(null);
    const { data: existing } = await supabase
      .from("group_slots")
      .select("id")
      .eq("school_id", school.schoolId)
      .eq("group_id", groupId)
      .eq("weekday", weekday)
      .eq("starts_at", `${joinTime(startTime.hour, startTime.minute, startTime.meridiem)}:00`)
      .limit(1);
    if (existing && existing.length > 0) {
      setBusy(false);
      setMessage(null);
      setError("الموعد ده متضاف قبل كده لنفس الفصل في نفس اليوم والوقت. عدّله من اللستة تحت أو غيّر الوقت.");
      return;
    }
    const { error: insertError } = await supabase.from("group_slots").insert({
      school_id: school.schoolId,
      group_id: groupId,
      weekday,
      starts_at: `${joinTime(startTime.hour, startTime.minute, startTime.meridiem)}:00`,
      ends_at: `${joinTime(endTime.hour, endTime.minute, endTime.meridiem)}:00`,
    });
    setBusy(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setMessage("الموعد اتضاف. اضغط «توليد الحصص» عشان تتحول لحصص.");
    await load();
  }

  async function generate() {
    const supabase = getSupabase();
    if (!supabase || !groupId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const { data, error: rpcError } = await supabase.rpc("generate_sessions", {
      p_group_id: groupId,
      p_weeks: 4,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const made = (data ?? 0) as number;
    setMessage(
      made === 0
        ? "مفيش حصص جديدة: كل المواعيد متولدة بالفعل."
        : made === 1
          ? `اتولدت حصة واحدة من مواعيد ${t.unit}.`
          : made === 2
            ? `اتولدت حصتين من مواعيد ${t.unit}.`
            : `اتولدت ${made} حصص من مواعيد ${t.unit}.`,
    );
  }

  async function removeSlot(id: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    await supabase.from("group_slots").delete().eq("id", id);
    await load();
  }

  const groupName = (id: string) => groups.find((row) => row.id === id)?.name ?? "—";
  const mine = slots.filter((slot) => !groupId || slot.group_id === groupId);

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-fg">المواعيد الأسبوعية لـ {t.unitPlural}</h3>
        <button type="button" className={ghostButton} onClick={load} disabled={loading}>
          تحديث
        </button>
      </div>

      {message ? (
        <div className="mb-3">
          <Notice tone="success">{message}</Notice>
        </div>
      ) : null}
      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {loading ? (
        <Spinner />
      ) : groups.length === 0 ? (
        <EmptyState title={`مفيش ${t.unitPlural}`} hint={`اعمل ${t.unit} الأول عشان تضيف لها مواعيد.`} />
      ) : (
        <>
          <Field label={t.unit}>
            <select className={inputClass} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
              {groups.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </Field>

          <form onSubmit={addSlot} className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="اليوم">
              <select
                className={inputClass}
                value={weekday}
                onChange={(event) => setWeekday(Number(event.target.value))}
              >
                {DAYS.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="من">
              <TimePicker value={startTime} onChange={setStartTime} />
            </Field>
            <Field label="إلى">
              <TimePicker value={endTime} onChange={setEndTime} />
            </Field>
            <div className="sm:col-span-3 flex flex-wrap gap-2">
              <button type="submit" className={primaryButton} disabled={busy || !groupId}>
                {busy ? "..." : "ضيف الموعد"}
              </button>
              <button type="button" className={ghostButton} onClick={generate} disabled={busy || !groupId}>
                توليد الحصص (4 أسابيع)
              </button>
            </div>
          </form>

          <div className="mt-4 space-y-2">
            {mine.length === 0 ? (
              <div className="text-xs text-muted">{t.orgType === "school" ? "مفيش مواعيد للفصل ده لسه." : "مفيش مواعيد للمجموعة دي لسه."}</div>
            ) : (
              mine.map((slot) => (
                <div key={slot.id} className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-2">
                  <div className="text-xs text-fg">
                    <span className="font-bold">{DAYS[slot.weekday]}</span>{" "}
                    <span dir="ltr" className="text-muted">
                      {arabicTime(slot.starts_at)} - {arabicTime(slot.ends_at)}
                    </span>
                    <span className="text-muted"> · {groupName(slot.group_id)}</span>
                  </div>
                  <button type="button" onClick={() => removeSlot(slot.id)} className="text-[11px] font-bold text-danger">
                    حذف
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}

    </Card>
  );
}
