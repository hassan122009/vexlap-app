"use client";

import { useEffect, useState } from "react";

const CHUNK = /ChunkLoadError|Loading chunk|Importing a module script failed|Failed to fetch dynamically imported module/i;

/** A deploy replaces the JavaScript files; a page opened before it must reload in Arabic, not show a raw error. */
export default function ChunkReload() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (CHUNK.test(event.message ?? "")) setStale(true);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { message?: string } | string | undefined;
      const message = typeof reason === "string" ? reason : reason?.message ?? "";
      if (CHUNK.test(message)) setStale(true);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  if (!stale) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/70 p-3">
      <div className="w-full rounded-2xl border border-line bg-surface p-4 text-center">
        <div className="text-sm font-bold text-fg">فيه تحديث جديد للتطبيق</div>
        <p className="mt-1 text-xs leading-6 text-muted">
          الصفحة اللي مفتوحة عندك بقت قديمة. اضغط تحديث وهترجع لنفس المكان.
        </p>
        <button
          type="button"
          className="mt-3 w-full rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white"
          onClick={() => window.location.reload()}
        >
          تحديث الصفحة
        </button>
      </div>
    </div>
  );
}
