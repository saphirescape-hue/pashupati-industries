"use client";

import { useActionState, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { BTN_PRIMARY, Flash } from "./ui";
import { ROLE_LABELS, type UserRole } from "@/lib/format";

export function Submit({
  label,
  pendingLabel = "Saving…",
  confirmText,
  className = BTN_PRIMARY,
  disabled = false,
}: {
  label: string;
  pendingLabel?: string;
  confirmText?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      onClick={(e) => {
        if (confirmText && !window.confirm(confirmText)) {
          e.preventDefault();
        }
      }}
      className={className}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

export type ActionState = {
  error?: string;
  ok?: string;
  warn?: string;
};

export function StateForm({
  action,
  className = "space-y-3",
  children,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  className?: string;
  children: ReactNode;
}) {
  const [state, formAction] = useActionState(action, {});

  return (
    <form action={formAction} className={className}>
      <Flash error={state?.error} warn={state?.warn} ok={state?.ok} />
      {children}
    </form>
  );
}

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  owner: "POs, rates, payables, approvals & masters",
  office: "Item codes, quantities, dispatch & jobs",
  store: "RM reels, FG stock & goods receipt",
  floor: "Run job cards, 7 stages & counters",
};

const ROLE_BADGE_CLASSES: Record<UserRole, string> = {
  owner: "bg-teal-100 text-teal-900 border-teal-300",
  office: "bg-sky-100 text-sky-900 border-sky-300",
  store: "bg-amber-100 text-amber-900 border-amber-300",
  floor: "bg-violet-100 text-violet-900 border-violet-300",
};

export function RoleSwitcher({
  currentRole,
  currentName,
  onSwitch,
}: {
  currentRole: UserRole;
  currentName: string;
  onSwitch: (formData: FormData) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const roles: UserRole[] = ["owner", "office", "store", "floor"];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Switch demo role"
        disabled={pending}
        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition disabled:opacity-70 ${ROLE_BADGE_CLASSES[currentRole]}`}
      >
        <span>{pending ? "Switching…" : ROLE_LABELS[currentRole]}</span>
        <span className="text-[10px] opacity-70">▼</span>
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close role menu"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-black/15"
          />
          <div className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-[var(--border)] bg-white p-2 shadow-xl">
            <div className="border-b border-stone-100 px-2.5 py-2">
              <p className="text-xs font-semibold text-stone-800">{currentName}</p>
              <p className="text-[11px] text-stone-500">
                1-click demo role switcher (real RLS session)
              </p>
            </div>
            <div className="mt-1.5 space-y-1">
              {roles.map((r) => (
                <form
                  key={r}
                  action={(fd) => {
                    setOpen(false);
                    startTransition(async () => {
                      await onSwitch(fd);
                    });
                  }}
                >
                  <input type="hidden" name="role" value={r} />
                  <button
                    type="submit"
                    className={`flex w-full items-start justify-between rounded-xl px-2.5 py-2 text-left transition ${
                      r === currentRole
                        ? "bg-teal-50 text-teal-900"
                        : "hover:bg-stone-50 text-stone-800"
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold">{ROLE_LABELS[r]}</p>
                      <p className="text-[11px] text-stone-500">
                        {ROLE_DESCRIPTIONS[r]}
                      </p>
                    </div>
                    {r === currentRole ? (
                      <span className="text-[11px] font-bold text-teal-700">Active</span>
                    ) : null}
                  </button>
                </form>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function CopyButton({ text, label = "Copy text" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
    >
      {copied ? "Copied!" : label}
    </button>
  );
}
