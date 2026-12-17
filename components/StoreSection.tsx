"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { Card, Notice } from "@/components/ui";
import { priceText } from "@/lib/format";

interface Item {
  id: string;
  title: string;
  body: string | null;
  price_amount: number | null;
  price_currency: string | null;
  roles: string[] | null;
  permission_key: string | null;
  requested: boolean;
  request_status: string | null;
}

const STATUS: Record<string, string> = { new: "وصل، هنكلمك", contacted: "اتكلمنا معاك", done: "خلص" };

function priceLabel(item: Item): string | null {
  return priceText(item.price_amount, item.price_currency);
}

/**
 * The store as a role sees it: only the items this school's role and grants allow.
 * Nothing here charges anything; the one action is a request.
 */
export default function StoreSection({ schoolId }: { schoolId: string | null }) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<Item | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !schoolId) return;
    const { data, error } = await supabase.rpc("store_catalog", { p_school: schoolId });
    if (error) return;
    const payload = data as { ok: boolean; items?: Item[] };
    if (payload?.ok) setItems(payload.items ?? []);
  }, [schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  async function request(item: Item) {
    const supabase = getSupabase();
    if (!supabase || !schoolId) return;
    setBusy(true);
    setNote(null);
    const { data, error } = await supabase.rpc("store_request", {
      p_item: item.id,
      p_school: schoolId,
      p_note: null,
    });
    setBusy(false);
    if (error) {
      setNote(error.message);
      return;
    }
    const payload = data as { ok: boolean; error?: string };
    if (!payload?.ok) {
      setNote(payload?.error ?? "الطلب مروحش");
      return;
    }
    setNote("طلبك وصل، هنكلمك.");
    await load();
  }

  if (items.length === 0) return null;

  return (
    <section className="mt-5">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-fg">المتجر</h2>
        <span className="rounded-full border border-line/60 bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-muted">خدمات وإضافات</span>
      </div>
      <ul className="grid grid-cols-1 gap-2">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => {
                setOpen(item);
                setNote(null);
              }}
              className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-line/60 bg-surface px-3 py-2.5 text-start"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold text-fg">{item.title}</span>
                {item.requested ? (
                  <span className="mt-0.5 block text-[11px] text-muted">{STATUS[item.request_status ?? "new"] ?? "مطلوب"}</span>
                ) : null}
              </span>
              {priceLabel(item) ? (
                <span className="figure shrink-0 text-fg">{priceLabel(item)}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end bg-ink/70 p-3" onClick={() => setOpen(null)}>
          <div
            className="w-full rounded-3xl border border-line bg-surface p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="text-base font-extrabold text-fg">{open.title}</div>
            {priceLabel(open) ? (
              <div className="mt-1 text-sm font-extrabold text-link">{priceLabel(open)}</div>
            ) : null}
            {open.body ? <p className="mt-2 text-[12px] leading-relaxed text-muted">{open.body}</p> : null}
            {note ? (
              <div className="mt-2">
                <Notice>{note}</Notice>
              </div>
            ) : null}
            <div className="mt-3 flex items-center gap-2">
              {open.requested ? (
                <div className="flex flex-1 items-center gap-1.5 text-[12px] font-bold text-link">
                  <span aria-hidden>✓</span>
                  {STATUS[open.request_status ?? "new"] ?? "مطلوب"}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => request(open)}
                  className="flex-1 rounded-xl bg-accent px-3 py-2 text-[12px] font-extrabold text-white disabled:opacity-60"
                >
                  {busy ? "..." : "اطلب"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(null)}
                className="rounded-xl border border-line px-3 py-2 text-[12px] font-bold text-muted"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
