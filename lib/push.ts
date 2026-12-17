"use client";

/**
 * Web push for the guardian side. The browser half only: register the service
 * worker, ask for permission, subscribe with the VAPID public key, and hand the
 * subscription to the database. The sender lives in an edge function.
 */

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushSupport = "ok" | "unsupported" | "ios-needs-install" | "denied" | "no-key";

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone;
  return window.matchMedia?.("(display-mode: standalone)")?.matches === true || iosStandalone === true;
}

export function pushSupport(): PushSupport {
  if (!VAPID_PUBLIC_KEY) return "no-key";
  if (typeof window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  // iOS only allows web push once the site is added to the Home Screen
  if (isIos() && !isStandalone()) return "ios-needs-install";
  if (typeof Notification !== "undefined" && Notification.permission === "denied") return "denied";
  return "ok";
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalised = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalised);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` });
  } catch {
    return null;
  }
}

export async function subscribeForPush(): Promise<{ endpoint: string; p256dh: string; auth: string } | null> {
  const registration = await registerWorker();
  if (!registration) return null;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return null;
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
    }));
  const json = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return null;
  return { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth };
}

/** Shows a notification through the worker, so the phone's sound and buzz can be checked. */
export async function showLocalNotification(title: string, body: string) {
  const registration = await registerWorker();
  if (!registration) return false;
  if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return false;
  }
  // vibrate is in the spec and works on Android, but TypeScript's DOM lib
  // does not know it yet, so it goes through a widened type.
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    icon: `${BASE}/icon-192.png`,
    badge: `${BASE}/icon-192.png`,
    dir: "rtl",
    lang: "ar",
    vibrate: [140, 70, 140],
    tag: "vexlap-test",
    renotify: true,
    data: { url: `${BASE}/family/` },
  };
  await registration.showNotification(title, options);
  return true;
}
