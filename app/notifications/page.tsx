"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { Card, EmptyState, Field, Notice, SkeletonList, ghostButton, inputClass, primaryButton } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { arabicCount, formatArabicDate, studentsCount } from "@/lib/format";
import { listGroups, type GroupSummary } from "@/lib/groups";

interface Item {
  id: string;
  title: string;
  body: string | null;
  at: string;
  school: string;
  opened: boolean;
}

interface Sent {
  id: string;
  title: string;
  body: string | null;
  at: string;
  audience_kind: string;
  audience_role: string | null;
  show_days: number | null;
  show_opens: number | null;
  canceled: boolean;
  opened: number;
}

const ROLES = [
  { key: "teacher", label: "المدرسين" },
  { key: "assistant", label: "المساعدين" },
  { key: "supervisor", label: "المشرفين" },
  { key: "admin", label: "الأدمن" },
];

export default function NotificationsPage() {
  const school = useSchool();
  const [items, setItems] = useState<Item[] | null>(null);
  const [sent, setSent] = useState<Sent[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", body: "", kind: "all", role: "teacher", days: "", opens: "" });
  const [classes, setClasses] = useState<GroupSummary[]>([]);
  const [classId, setClassId] = useState("");
  const [reach, setReach] = useState<{ students: number; guardians: number } | null>(null);

  const canCompose = school.role === "owner" || school.role === "admin";

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data, error: rpcError } = await supabase.rpc("notifications_inbox");
    if (rpcError) {
      setError(rpcError.message);
      setItems([]);
      return;
    }
    const payload = data as { ok: boolean; items?: Item[] };
    setItems(payload?.ok ? payload.items ?? [] : []);

    if (school.schoolId && canCompose) {
      const { data: sentData } = await supabase.rpc("notifications_sent", { p_school: school.schoolId });
      const sentPayload = sentData as { ok: boolean; items?: Sent[] };
      setSent(sentPayload?.ok ? sentPayload.items ?? [] : []);
    }
  }, [school.schoolId, canCompose]);

  useEffect(() => {
    if (!school.loading) load();
  }, [school.loading, load]);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !canCompose) return;
    listGroups(supabase, school.schoolId)
      .then((rows) => setClasses(rows))
      .catch(() => setClasses([]));
  }, [school.schoolId, canCompose]);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId || !classId) {
      setReach(null);
      return;
    }
    supabase
      .rpc("class_audience_count", { p_school: school.schoolId, p_class: classId })
      .then(({ data }) => {
        const payload = data as { students?: number; guardians?: number } | null;
        setReach(payload ? { students: payload.students ?? 0, guardians: payload.guardians ?? 0 } : null);
      });
  }, [school.schoolId, classId]);

  async function open(item: Item) {
    setOpenId(openId === item.id ? null : item.id);
    if (item.opened) return;
    const supabase = getSupabase();
    if (!supabase) return;
    await supabase.rpc("notification_open", { p_id: item.id });
    setItems((current) => current?.map((row) => (row.id === item.id ? { ...row, opened: true } : row)) ?? current);
  }

  async function send() {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    setNote(null);
    const { data, error: rpcError } = await supabase.rpc("notification_create", {
      p_school: school.schoolId,
      p_title: form.title,
      p_body: form.body,
      p_audience_kind: form.kind,
      p_audience_role: form.kind === "role" ? form.role : null,
      p_audience_user: null,
      p_audience_class: form.kind === "class" ? classId || null : null,
      p_show_days: form.days.trim() === "" ? null : Number(form.days),
      p_show_opens: form.opens.trim() === "" ? null : Number(form.opens),
    });
    setBusy(false);
    if (rpcError) {
      setNote(rpcError.message);
      return;
    }
    const payload = data as { ok: boolean; error?: string };
    if (!payload?.ok) {
      setNote(payload?.error ?? "مش اتبعت");
      return;
    }
    setComposing(false);
    setForm({ title: "", body: "", kind: "all", role: "teacher", days: "", opens: "" });
    await load();
  }

  async function cancel(id: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    await supabase.rpc("notification_cancel", { p_id: id });
    setBusy(false);
    await load();
  }

  return (
    <AppShell
      title="الإشعارات"
      actions={
        canCompose ? (
          <button type="button" className={`${primaryButton} px-2.5 py-1.5 text-[11px]`} onClick={() => setComposing((v) => !v)}>
            + إشعار
          </button>
        ) : undefined
      }
    >

      {composing ? (
        <Card className="mb-3 space-y-2">
          <Field label="العنوان">
            <input
              className={inputClass}
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          </Field>
          <Field label="النص">
            <textarea
              className={`${inputClass} min-h-20`}
              value={form.body}
              onChange={(event) => setForm({ ...form, body: event.target.value })}
            />
          </Field>
          <Field label="لمين؟">
            <select
              className={inputClass}
              value={form.kind}
              onChange={(event) => setForm({ ...form, kind: event.target.value })}
            >
              <option value="all">كل الفريق</option>
              <option value="role">دور معين من الفريق</option>
              <option value="class">فصل معين (أولياء الأمور والطلاب)</option>
            </select>
          </Field>
          {form.kind === "class" ? (
            <Field label="الفصل" hint="ده بيوصل لأولياء أمور الفصل وطلابه، ومش للمدرسين.">
              <select
                className={inputClass}
                value={classId}
                onChange={(event) => setClassId(event.target.value)}
              >
                <option value="">اختار الفصل</option>
                {classes.map((row) => (
                  <option key={row.group_id} value={row.group_id}>
                    {row.group_name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {form.kind === "class" && reach ? (
            <div className="rounded-xl border border-accent/40 bg-accent/10 px-2.5 py-2 text-[11px] font-bold text-fg">
              هيوصل {studentsCount(reach.students)} و{arabicCount(reach.guardians, "ولي أمر واحد", "ولي أمرين", "أولياء أمور", "ولي أمر")}. المدرسين مش هيشوفوه.
            </div>
          ) : null}
          {form.kind === "role" ? (
            <Field label="الدور">
              <select
                className={inputClass}
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value })}
              >
                {ROLES.map((role) => (
                  <option key={role.key} value={role.key}>
                    {role.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <div className="flex gap-2">
            <Field label="يختفي بعد كام يوم" hint="سيبه فاضي لو مش عايز حد.">
              <input
                className={inputClass}
                inputMode="numeric"
                value={form.days}
                onChange={(event) => setForm({ ...form, days: event.target.value })}
              />
            </Field>
            <Field label="بعد كام فتحة" hint="سيبه فاضي لو مش عايز حد.">
              <input
                className={inputClass}
                inputMode="numeric"
                value={form.opens}
                onChange={(event) => setForm({ ...form, opens: event.target.value })}
              />
            </Field>
          </div>
          {note ? <Notice tone="error">{note}</Notice> : null}
          <div className="flex gap-2">
            <button type="button" className={`${primaryButton} flex-1 text-[11px]`} disabled={busy} onClick={send}>
              {busy ? "..." : "ابعت"}
            </button>
            <button type="button" className={`${ghostButton} text-[11px]`} onClick={() => setComposing(false)}>
              إلغاء
            </button>
          </div>
        </Card>
      ) : null}

      {error ? (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {items === null ? (
        <SkeletonList rows={3} />
      ) : items.length === 0 ? (
        <EmptyState title="مفيش إشعارات" hint="أي إشعار يوصلك من المؤسسة هيبان هنا." />
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => open(item)}
                className="w-full rounded-2xl border border-line/60 bg-surface px-3 py-3 text-start"
              >
                <div className="flex items-center gap-2">
                  {!item.opened ? <span className="h-2 w-2 shrink-0 rounded-full bg-accent" /> : null}
                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-fg">{item.title}</span>
                  <span className="shrink-0 text-[10px] text-muted">{formatArabicDate(item.at.slice(0, 10))}</span>
                </div>
                {openId === item.id && item.body ? (
                  <p className="mt-2 whitespace-pre-line text-[12px] leading-relaxed text-muted">{item.body}</p>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}

      {canCompose && sent.length > 0 ? (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-extrabold text-fg">اللي اتبعت</h2>
          <ul className="space-y-2">
            {sent.map((row) => (
              <li key={row.id} className="rounded-2xl border border-line/60 bg-surface px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-bold text-fg">{row.title}</div>
                    <div className="text-[10px] text-muted">
                      {row.audience_kind === "all" ? "الكل" : ROLES.find((r) => r.key === row.audience_role)?.label ?? row.audience_role}
                      {row.show_days ? ` · يختفي بعد ${row.show_days} يوم` : ""}
                      {row.show_opens ? ` · بعد ${row.show_opens} فتحة` : ""}
                      {` · ${row.opened} فتحوه`}
                      {row.canceled ? " · ملغي" : ""}
                    </div>
                  </div>
                  {row.canceled ? null : (
                    <button
                      type="button"
                      className={`${ghostButton} shrink-0 text-[10px]`}
                      disabled={busy}
                      onClick={() => cancel(row.id)}
                    >
                      إلغاء
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </AppShell>
  );
}
