import type { ReactNode } from "react";
import type { AttendanceStatus } from "@/lib/types";
import { STATUS_LABELS, STATUS_STYLES } from "@/lib/format";
import { Icon } from "./icons";

export const cardClass =
  "rounded-[22px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`${cardClass} ${className}`}>{children}</div>;
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="t-figure text-fg">{children}</h2>
      {hint ? <span className="t-second text-muted">{hint}</span> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  tone = "fg",
}: {
  label: string;
  value: string | number;
  tone?: string;
}) {
  const tones: Record<string, string> = {
    fg: "text-fg",
    slate: "text-fg",
    accent: "text-link",
    indigo: "text-link",
    success: "text-success",
    emerald: "text-success",
    danger: "text-danger",
    rose: "text-danger",
    warn: "text-warn",
    amber: "text-warn",
  };
  return (
    <div className="rounded-[18px] border border-line/60 bg-surface-2/70 px-3 py-3">
      <div className="text-[11px] font-medium text-muted">{label}</div>
      <div className={`mt-1 text-xl font-extrabold ${tones[tone] ?? "text-fg"}`}>{value}</div>
    </div>
  );
}

export function StatusPill({ status }: { status: AttendanceStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

function Illustration({ kind }: { kind: "board" | "calendar" | "people" | "wallet" }) {
  const shapes: Record<string, ReactNode> = {
    board: (
      <>
        <rect x="18" y="18" width="60" height="44" rx="8" fill="#1d2a44" stroke="#31415f" />
        <circle cx="30" cy="31" r="4" fill="#2fbf87" />
        <circle cx="30" cy="42" r="4" fill="#2fbf87" />
        <circle cx="30" cy="53" r="4" fill="#2fbf87" />
        <rect x="40" y="29" width="28" height="4" rx="2" fill="#3d4f70" />
        <rect x="40" y="40" width="28" height="4" rx="2" fill="#3d4f70" />
        <rect x="40" y="51" width="18" height="4" rx="2" fill="#3d4f70" />
      </>
    ),
    calendar: (
      <>
        <rect x="20" y="22" width="56" height="46" rx="10" fill="#1d2a44" stroke="#31415f" />
        <rect x="20" y="22" width="56" height="14" rx="7" fill="#2b3a58" />
        <circle cx="34" cy="46" r="3" fill="#3d4f70" />
        <circle cx="46" cy="46" r="3" fill="#3d4f70" />
        <circle cx="58" cy="46" r="3" fill="#3d4f70" />
        <circle cx="34" cy="58" r="3" fill="#3d4f70" />
        <circle cx="46" cy="58" r="3" fill="#3d4f70" />
      </>
    ),
    people: (
      <>
        <circle cx="40" cy="32" r="10" fill="#2b3a58" stroke="#3d4f70" />
        <path d="M22 62c0-10 8-17 18-17s18 7 18 17" fill="#1d2a44" stroke="#31415f" />
        <circle cx="64" cy="36" r="8" fill="#2b3a58" stroke="#3d4f70" />
        <path d="M52 62c0-8 6-13 12-13s12 5 12 13" fill="#1d2a44" stroke="#31415f" />
        <circle cx="80" cy="24" r="3" fill="#4a7dff" />
      </>
    ),
    wallet: (
      <>
        <rect x="20" y="26" width="58" height="38" rx="10" fill="#1d2a44" stroke="#31415f" />
        <rect x="20" y="34" width="58" height="8" fill="#2b3a58" />
        <circle cx="66" cy="50" r="6" fill="#2fbf87" />
        <circle cx="84" cy="20" r="3" fill="#7b61ff" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 100 76" className="mx-auto h-24 w-32" aria-hidden="true">
      {shapes[kind]}
    </svg>
  );
}

export function EmptyState({
  title,
  hint,
  action,
  illustration = "board",
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  illustration?: "board" | "calendar" | "people" | "wallet";
}) {
  return (
    <div className="rounded-[22px] border border-line bg-surface px-5 py-10 text-center shadow-[var(--shadow-card)]">
      <Illustration kind={illustration} />
      <p className="t-body mt-5 font-semibold text-fg">{title}</p>
      {hint ? <p className="t-second mt-1 text-muted">{hint}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-muted/70">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  "w-full rounded-2xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-fg outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/25";

export const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-2xl bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

export const ghostButton =
  "inline-flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm font-semibold text-fg transition hover:bg-surface disabled:opacity-50";

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warn" | "error" | "success";
  children: ReactNode;
}) {
  const tones: Record<string, string> = {
    info: "border-accent/30 bg-accent/10 text-fg",
    warn: "border-warn/30 bg-warn/10 text-warn",
    error: "border-danger/30 bg-danger/10 text-danger",
    success: "border-success/30 bg-success/10 text-success",
  };
  return (
    <div className={`rounded-2xl border px-4 py-3 text-sm ${tones[tone]}`} role="status">
      {children}
    </div>
  );
}

export function Spinner({ label = "جاري التحميل..." }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-accent" />
      {label}
    </div>
  );
}

export function PageSkeleton({ label = "جاري التحميل..." }: { label?: string }) {
  return (
    <div role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-muted">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-accent" />
        {label}
      </div>
      <div className="mt-4 space-y-3" aria-hidden="true">
        <div className="h-24 animate-pulse rounded-2xl border border-line bg-surface-2" />
        <div className="h-16 animate-pulse rounded-2xl border border-line bg-surface-2" />
        <div className="h-16 animate-pulse rounded-2xl border border-line bg-surface-2" />
      </div>
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder = "ابحث...",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-1 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-2.5">
      <Icon name="search" className="h-4 w-4 shrink-0 text-muted" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-sm text-fg outline-none placeholder:text-muted/80"
      />
    </div>
  );
}

export function FilterChip({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-2xl border px-3 py-2.5 text-xs font-bold transition ${
        active ? "border-accent/40 bg-accent/15 text-link" : "border-line bg-surface-2 text-muted"
      }`}
    >
      <Icon name="filter" className="h-4 w-4" />
      {children}
    </button>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const letter = (name || "?").trim().charAt(0);
  return (
    <span
      className="flex items-center justify-center rounded-2xl bg-accent-2/25 text-base font-extrabold text-fg"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}

export function Fab({ href, label, icon = "plus" }: { href: string; label: string; icon?: string }) {
  return (
    <a
      href={href}
      aria-label={label}
      className="fixed bottom-28 z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-white shadow-[0_16px_30px_-12px_rgba(74,125,255,0.9)] end-5"
    >
      <Icon name={icon} className="h-6 w-6" strokeWidth={2} />
    </a>
  );
}

export function ListRow({
  children,
  href,
  className = "",
}: {
  children: ReactNode;
  href?: string;
  className?: string;
}) {
  const inner = (
    <div className={`flex items-center gap-3 rounded-[20px] border border-line/60 bg-surface px-3 py-3 ${className}`}>
      {children}
    </div>
  );
  return href ? (
    <a href={href} className="block transition hover:brightness-110">
      {inner}
    </a>
  ) : (
    inner
  );
}

/** A row in the shape of the thing that is coming, not a spinner. */
export function SkeletonRow({ lines = 2 }: { lines?: number }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line/40 bg-surface px-3 py-3">
      <div className="skeleton h-10 w-10 shrink-0 rounded-2xl" />
      <div className="min-w-0 flex-1 space-y-2">
        {Array.from({ length: lines }).map((_, index) => (
          <div
            key={index}
            className="skeleton h-3"
            style={{ width: index === 0 ? "62%" : "38%" }}
          />
        ))}
      </div>
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, index) => (
        <SkeletonRow key={index} />
      ))}
    </div>
  );
}
