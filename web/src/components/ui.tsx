import Link from "next/link";
import type { ReactNode } from "react";

export { Fold } from "./Fold";

export type Tone = "neutral" | "teal" | "green" | "amber" | "red" | "blue";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-stone-100 text-stone-700 border-stone-200",
  teal: "bg-teal-50 text-teal-800 border-teal-200",
  green: "bg-emerald-50 text-emerald-800 border-emerald-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  red: "bg-rose-50 text-rose-800 border-rose-200",
  blue: "bg-sky-50 text-sky-800 border-sky-200",
};

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[var(--border)] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${className}`}
    >
      {children}
    </section>
  );
}

export function Chip({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5 ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="flex flex-wrap items-center gap-1 text-xs font-semibold uppercase tracking-wider text-stone-500">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: ReactNode;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={htmlFor}
        className="block text-sm font-medium text-stone-700"
      >
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-stone-500">{hint}</p> : null}
    </div>
  );
}

export function Flash({
  error,
  ok,
  warn,
}: {
  error?: string | null;
  ok?: string | null;
  warn?: string | null;
}) {
  if (!error && !ok && !warn) return null;
  return (
    <div className="space-y-2">
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
        >
          {error}
        </div>
      ) : null}
      {warn ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-950"
        >
          <span>{warn}</span>
          <Link
            href="/alerts"
            className="shrink-0 text-xs font-bold text-amber-900 underline"
          >
            Alerts →
          </Link>
        </div>
      ) : null}
      {ok ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800"
        >
          {ok}
        </div>
      ) : null}
    </div>
  );
}

export function Notice({
  tone = "amber",
  children,
}: {
  tone?: Tone;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-xl border px-3 py-2.5 text-sm ${TONE_CLASSES[tone]}`}>
      {children}
    </div>
  );
}

export function Empty({
  title,
  hint,
  actionHref,
  actionLabel,
}: {
  title: string;
  hint?: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <Card className="py-7 text-center">
      <p className="text-sm font-semibold text-stone-800">{title}</p>
      {hint ? <p className="mt-1 text-xs text-stone-500">{hint}</p> : null}
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className="mt-3 inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-strong)]"
        >
          {actionLabel}
        </Link>
      ) : null}
    </Card>
  );
}

export const INPUT_CLASS =
  "w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20";

export const BTN_PRIMARY =
  "inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:opacity-50";

export const BTN_SECONDARY =
  "inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50";

export const BTN_DANGER =
  "inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800 transition hover:bg-rose-100 disabled:opacity-50";
