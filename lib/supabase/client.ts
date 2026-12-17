import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

/**
 * The browser-safe key. Supabase issues either a legacy anon JWT (eyJ...)
 * or, on newer projects, a publishable key (sb_publishable_...). supabase-js
 * takes either one in the same slot, so both env names are accepted.
 */
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** True when both public Supabase env vars are present and look usable. */
export const isSupabaseConfigured = Boolean(
  url && anonKey && url.startsWith("http") && anonKey.length > 20,
);

let cached: SupabaseClient | null = null;

/**
 * Every request gets a deadline. Without one a stalled connection leaves a
 * screen on "جاري التحميل..." forever, which is exactly what a phone on a bad
 * network does. Twelve seconds is longer than any call here needs.
 */
const REQUEST_TIMEOUT_MS = 12000;

const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException("request timed out", "TimeoutError"));
  }, REQUEST_TIMEOUT_MS);
  const incoming = init?.signal;
  const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  const signal =
    incoming && anyFn ? anyFn([incoming, controller.signal]) : (incoming ?? controller.signal);
  return fetch(input, { ...init, signal }).finally(() => clearTimeout(timer));
};

/**
 * Returns the browser Supabase client, or null when the project is not
 * configured yet. Nothing in the app throws when env vars are missing, so the
 * app builds and renders a setup notice instead.
 */
export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!cached) {
    cached = createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true },
      global: { fetch: fetchWithTimeout },
    });
  }
  return cached;
}
