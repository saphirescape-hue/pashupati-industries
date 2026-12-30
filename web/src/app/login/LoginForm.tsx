"use client";

import { useActionState, useState } from "react";
import { loginAction } from "@/app/actions";
import { BTN_PRIMARY, BTN_SECONDARY, Card, Field, Flash, INPUT_CLASS } from "@/components/ui";

const DEMO_ACCOUNTS = [
  { role: "Amit Agarwal (Owner)", email: "owner@pashupati.local", hint: "Full access & approvals" },
  { role: "Aman Agarwal (Owner)", email: "aman@pashupati.local", hint: "Full access & approvals" },
  { role: "Bina Agarwal (Mgmt)", email: "bina@pashupati.local", hint: "Sees all, no PO approval" },
  { role: "Office Staff", email: "office@pashupati.local", hint: "Items, qty & dispatch" },
  { role: "Storekeeper", email: "store@pashupati.local", hint: "RM reels, FG & GRN" },
  { role: "Shop Floor", email: "floor@pashupati.local", hint: "Job cards & counters" },
];

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, pending] = useActionState(loginAction, {});
  const [email, setEmail] = useState("owner@pashupati.local");
  const [password, setPassword] = useState("pashupati123");

  return (
    <div className="space-y-4">
      <Card>
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="next" value={nextPath} />
          <Flash error={state?.error} ok={state?.ok} />

          <Field label="Email" htmlFor="login-email">
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={INPUT_CLASS}
              placeholder="owner@pashupati.local"
            />
          </Field>

          <Field label="Password" htmlFor="login-password">
            <input
              id="login-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>

          <button type="submit" disabled={pending} className={BTN_PRIMARY}>
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </Card>

      <Card className="space-y-2.5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Demo Accounts (password: pashupati123)
          </p>
          <p className="text-xs text-stone-500">
            Tap any role to fill credentials or switch roles anytime from the top bar.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.email}
              type="button"
              onClick={() => {
                setEmail(acc.email);
                setPassword("pashupati123");
              }}
              className={`${BTN_SECONDARY} !min-h-[54px] flex-col !items-start px-3 py-2 text-left`}
            >
              <span className="text-xs font-bold text-stone-900">{acc.role}</span>
              <span className="text-[11px] font-normal text-stone-500">{acc.hint}</span>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
