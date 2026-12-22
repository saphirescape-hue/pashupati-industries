"use client";

import { useActionState, useState } from "react";
import { endStageAction } from "@/app/actions";
import { Submit } from "./client";
import { BTN_PRIMARY, Field, Flash, INPUT_CLASS } from "./ui";
import { formatIn } from "@/lib/format";

export function EndStageForm({
  jobId,
  logId,
  hasCounter,
  pcsPerPulse,
  counterStart,
}: {
  jobId: number;
  logId: number;
  hasCounter: boolean;
  pcsPerPulse: number;
  counterStart: number | null;
}) {
  const [state, formAction] = useActionState(endStageAction, {});
  const [counterEnd, setCounterEnd] = useState("");
  const [goodQty, setGoodQty] = useState("");
  const [rejectQty, setRejectQty] = useState("0");

  const startNum = counterStart;
  const endNum = counterEnd.trim() === "" ? null : Math.trunc(Number(counterEnd));
  const rejNum = Math.max(0, Math.trunc(Number(rejectQty || 0)));

  let previewMsg: string | null = null;
  let previewError: string | null = null;

  if (hasCounter && startNum !== null && endNum !== null && Number.isFinite(endNum)) {
    if (endNum < startNum) {
      previewError = `End reading (${formatIn(endNum)}) cannot be lower than start reading (${formatIn(startNum)}).`;
    } else if (goodQty.trim() === "") {
      const calc = (endNum - startNum) * pcsPerPulse - rejNum;
      if (calc < 0) {
        previewError = `Calculated good pieces (${formatIn(calc)}) is negative — reduce rejected count or check reading.`;
      } else {
        previewMsg = `Auto-calculated: (${formatIn(endNum)} − ${formatIn(
          startNum
        )}) × ${formatIn(pcsPerPulse)} − ${formatIn(rejNum)} = ${formatIn(
          calc
        )} good pcs`;
      }
    }
  }

  return (
    <form action={formAction} className="space-y-2.5">
      <Flash error={state?.error} ok={state?.ok} />
      <input type="hidden" name="job_id" value={jobId} />
      <input type="hidden" name="log_id" value={logId} />

      {hasCounter ? (
        <Field
          label="End counter reading"
          hint={
            startNum !== null
              ? `Leave Good blank to auto-calculate: (End − ${formatIn(
                  startNum
                )}) × ${formatIn(pcsPerPulse)} − Rejected`
              : "Optional if typing Good pieces directly"
          }
        >
          <input
            name="counter_end"
            type="number"
            min={0}
            step={1}
            value={counterEnd}
            onChange={(e) => setCounterEnd(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Reading from machine counter"
          />
        </Field>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Field
          label={
            hasCounter && startNum !== null ? "Good pcs (optional)" : "Good pieces"
          }
        >
          <input
            name="good_qty"
            type="number"
            min={0}
            step={1}
            required={!hasCounter || startNum === null}
            value={goodQty}
            onChange={(e) => setGoodQty(e.target.value)}
            className={INPUT_CLASS}
            placeholder={hasCounter && startNum !== null ? "Auto" : "Required"}
          />
        </Field>
        <Field label="Rejected pcs">
          <input
            name="reject_qty"
            type="number"
            min={0}
            step={1}
            value={rejectQty}
            onChange={(e) => setRejectQty(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </div>

      {previewError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {previewError}
        </p>
      ) : previewMsg ? (
        <p className="rounded-xl border border-teal-200 bg-white px-3 py-2 text-xs font-semibold text-teal-900">
          {previewMsg}
        </p>
      ) : null}

      <Submit label="End stage run" className={BTN_PRIMARY} />
    </form>
  );
}
