"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { Card, Field, Notice, Spinner, ghostButton, inputClass, primaryButton } from "@/components/ui";
import { priceText } from "@/lib/format";

const ROLES = [
  { key: "owner", label: "مالك" },
  { key: "admin", label: "أدمن" },
  { key: "assistant", label: "مساعد" },
  { key: "teacher", label: "مدرس" },
  { key: "supervisor", label: "مشرف" },
];

const PERMS = [
  { key: "", label: "مفيش شرط" },
  { key: "attendance", label: "الحضور" },
  { key: "students_read", label: "قراءة الطلاب" },
  { key: "students_write", label: "تعديل الطلاب" },
  { key: "guardians_read", label: "أولياء الأمور" },
  { key: "classes_read", label: "الحصص" },
  { key: "marks_write", label: "الدرجات" },
  { key: "finance", label: "الفلوس" },
  { key: "staff_manage", label: "الفريق" },
];

const STATUS: Record<string, string> = { new: "جديد", contacted: "اتكلمنا معاهم", done: "خلص" };

interface Item {
  id: string;
  title: string;
  body: string | null;
  price_amount: number | null;
  price_currency: string | null;
  roles: string[] | null;
  permission_key: string | null;
  sort: number;
  active: boolean;
  requests: number;
  new_requests: number;
}

interface RequestRow {
  id: string;
  item: string;
  school: string;
  status: string;
  note: string | null;
  at: string;
  by: string | null;
}

const blank = {
  id: null as string | null,
  title: "",
  body: "",
  price_amount: "",
  price_currency: "EGP",
  roles: [] as string[],
  permission_key: "",
  sort: "100",
  active: true,
};

export default function StoreAdmin() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ ...blank });
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data, error: rpcError } = await supabase.rpc("store_admin_list");
    if (rpcError) {
      setError(rpcError.message);
      setItems([]);
      return;
    }
    const payload = data as { ok: boolean; items?: Item[]; requests?: RequestRow[]; error?: string };
    if (!payload?.ok) {
      setError(payload?.error ?? "مش قادر أقرأ المتجر");
      setItems([]);
      return;
    }
    setError(null);
    setItems(payload.items ?? []);
    setRequests(payload.requests ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function edit(item: Item) {
    setForm({
      id: item.id,
      title: item.title,
      body: item.body ?? "",
      price_amount: item.price_amount == null ? "" : String(item.price_amount),
      price_currency: item.price_currency ?? "EGP",
      roles: item.roles ?? [],
      permission_key: item.permission_key ?? "",
      sort: String(item.sort ?? 100),
      active: item.active,
    });
    setOpen(true);
    setNote(null);
  }

  function toggleRole(key: string) {
    setForm((current) => ({
      ...current,
      roles: current.roles.includes(key)
        ? current.roles.filter((role) => role !== key)
        : [...current.roles, key],
    }));
  }

  async function save() {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setNote(null);
    const { data, error: rpcError } = await supabase.rpc("store_admin_save", {
      p_id: form.id,
      p_title: form.title,
      p_body: form.body,
      p_price_amount: form.price_amount.trim() === "" ? null : Number(form.price_amount),
      p_price_currency: form.price_currency,
      p_roles: form.roles.length ? form.roles : null,
      p_permission_key: form.permission_key || null,
      p_sort: Number(form.sort) || 100,
      p_active: form.active,
    });
    setBusy(false);
    if (rpcError) {
      setNote(rpcError.message);
      return;
    }
    const payload = data as { ok: boolean; error?: string };
    if (!payload?.ok) {
      setNote(payload?.error ?? "مش اتحفظ");
      return;
    }
    setOpen(false);
    setForm({ ...blank });
    setNote("اتحفظ");
    await load();
  }

  async function setStatus(id: string, status: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc("store_request_set_status", {
      p_id: id,
      p_status: status,
    });
    setBusy(false);
    if (rpcError) {
      setNote(rpcError.message);
      return;
    }
    const payload = data as { ok: boolean; error?: string };
    if (!payload?.ok) {
      setNote(payload?.error ?? "مش اتحفظ");
      return;
    }
    await load();
  }

  if (items === null) return <Spinner />;

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-fg">المتجر</h2>
        <button
          type="button"
          className={`${primaryButton} text-[11px]`}
          onClick={() => {
            setForm({ ...blank });
            setOpen(true);
            setNote(null);
          }}
        >
          + عنصر جديد
        </button>
      </div>

      {error ? (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {note ? (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-accent">
          <span aria-hidden>✓</span>
          {note}
        </div>
      ) : null}

      {open ? (
        <Card className="mt-3 space-y-2">
          <Field label="العنوان">
            <input
              className={inputClass}
              placeholder="مثال: تقارير متقدمة"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          </Field>
          <Field label="الوصف" hint="سطرين يكفي.">
            <textarea
              className={`${inputClass} min-h-20`}
              placeholder="بتعمل إيه بالظبط"
              value={form.body}
              onChange={(event) => setForm({ ...form, body: event.target.value })}
            />
          </Field>
          <div className="flex gap-2">
            <input
              className={inputClass}
              inputMode="decimal"
              placeholder="السعر (رقم)"
              value={form.price_amount}
              onChange={(event) => setForm({ ...form, price_amount: event.target.value })}
            />
            <select
              className={`${inputClass} w-24`}
              value={form.price_currency}
              onChange={(event) => setForm({ ...form, price_currency: event.target.value })}
            >
              <option value="EGP">ج.م</option>
              <option value="SAR">ر.س</option>
              <option value="USD">$</option>
            </select>
          </div>
          <div>
            <div className="text-[11px] font-bold text-fg">مين يشوفه؟</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {ROLES.map((role) => {
                const on = form.roles.includes(role.key);
                return (
                  <button
                    key={role.key}
                    type="button"
                    onClick={() => toggleRole(role.key)}
                    className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                      on ? "border-accent bg-accent/15 text-accent" : "border-line text-muted"
                    }`}
                  >
                    {role.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-1 text-[10px] text-muted">
              لو مفيش ولا دور مختار، العنصر يبان لكل الأدوار.
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold text-fg">وشرط الصلاحية (اختياري)</div>
            <select
              className={`${inputClass} mt-1`}
              value={form.permission_key}
              onChange={(event) => setForm({ ...form, permission_key: event.target.value })}
            >
              {PERMS.map((perm) => (
                <option key={perm.key} value={perm.key}>
                  {perm.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-[11px] text-fg">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(event) => setForm({ ...form, active: event.target.checked })}
            />
            ظاهر في المتجر
          </label>
          <div className="flex gap-2">
            <button type="button" className={`${primaryButton} flex-1 text-[11px]`} disabled={busy} onClick={save}>
              {busy ? "..." : "حفظ"}
            </button>
            <button
              type="button"
              className={`${ghostButton} text-[11px]`}
              onClick={() => {
                setOpen(false);
                setForm({ ...blank });
              }}
            >
              إلغاء
            </button>
          </div>
        </Card>
      ) : null}

      <ul className="mt-3 space-y-2">
        {items.length === 0 ? (
          <li className="rounded-2xl border border-line/60 bg-surface px-3 py-4 text-center text-[11px] text-muted">
            المتجر فاضي. ضيف أول عنصر.
          </li>
        ) : (
          items.map((item) => (
            <li key={item.id} className="rounded-2xl border border-line/60 bg-surface px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-fg">{item.title}</div>
                  <div className="text-[10px] text-muted">
                    {item.roles && item.roles.length
                      ? item.roles.map((role) => ROLES.find((r) => r.key === role)?.label ?? role).join(" · ")
                      : "كل الأدوار"}
                    {item.permission_key
                      ? ` · شرط: ${PERMS.find((p) => p.key === item.permission_key)?.label ?? item.permission_key}`
                      : ""}
                  </div>
                  <div className="text-[10px] text-muted">
                    {priceText(item.price_amount, item.price_currency) ?? "من غير سعر"}
                    {item.requests ? ` · ${item.requests} طلب` : ""}
                    {item.new_requests ? ` (${item.new_requests} جديد)` : ""}
                    {item.active ? "" : " · مخفي"}
                  </div>
                </div>
                <button
                  type="button"
                  className={`${ghostButton} shrink-0 text-[10px]`}
                  onClick={() => edit(item)}
                >
                  تعديل
                </button>
              </div>
            </li>
          ))
        )}
      </ul>

      <h3 className="mt-5 text-sm font-extrabold text-fg">الطلبات</h3>
      <ul className="mt-2 space-y-2">
        {requests.length === 0 ? (
          <li className="rounded-2xl border border-line/60 bg-surface px-3 py-4 text-center text-[11px] text-muted">
            مفيش طلبات لسه.
          </li>
        ) : (
          requests.map((row) => (
            <li key={row.id} className="rounded-2xl border border-line/60 bg-surface px-3 py-2.5">
              <div className="text-[11px] font-bold text-fg">
                {row.item} · {row.school}
              </div>
              <div className="text-[10px] text-muted">
                {row.by ?? "—"} · {STATUS[row.status] ?? row.status}
                {row.note ? ` · ${row.note}` : ""}
              </div>
              <div className="mt-1.5 flex gap-1.5">
                {["new", "contacted", "done"].map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={busy || row.status === status}
                    onClick={() => setStatus(row.id, status)}
                    className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                      row.status === status ? "border-accent bg-accent/15 text-accent" : "border-line text-muted"
                    }`}
                  >
                    {STATUS[status]}
                  </button>
                ))}
              </div>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
