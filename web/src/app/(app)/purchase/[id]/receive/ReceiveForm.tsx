"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { receiveGoodsAction } from "@/app/actions";
import { BTN_PRIMARY, BTN_SECONDARY, Card, Field, Flash, INPUT_CLASS } from "@/components/ui";
import { formatIn, todayIsoDate, type GrnLineStatus } from "@/lib/format";

type Line = {
  id: number;
  paper_id: number | null;
  material_name: string;
  unit: string;
  reels: number | null;
  qty: number;
  received_qty: number;
};

type FormLine = {
  po_line_id: number;
  reels: string;
  qty: string;
  status: GrnLineStatus;
  remarks: string;
};

export function ReceiveForm({
  poId,
  lines,
}: {
  poId: number;
  lines: Line[];
}) {
  const [state, formAction, pending] = useActionState(receiveGoodsAction, {});
  const [receivedDate, setReceivedDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState("");
  const [entries, setEntries] = useState<FormLine[]>(() =>
    lines.map((l) => {
      const remaining = Math.max(Number(l.qty) - Number(l.received_qty), 0);
      return {
        po_line_id: l.id,
        reels: l.paper_id ? String(l.reels ?? 0) : "0",
        qty: String(remaining > 0 ? remaining : l.qty),
        status: "ok",
        remarks: "",
      };
    })
  );

  const payload = entries.map((e) => ({
    po_line_id: e.po_line_id,
    reels: Number(e.reels || 0),
    qty: Number(e.qty || 0),
    status: e.status,
    remarks: e.remarks,
  }));

  return (
    <form action={formAction} className="space-y-3">
      <Flash error={state?.error} ok={state?.ok} />
      <input type="hidden" name="po_id" value={poId} />
      <input type="hidden" name="lines_json" value={JSON.stringify(payload)} />

      <Card className="space-y-3">
        <Field label="Received date">
          <input
            name="received_date"
            type="date"
            required
            value={receivedDate}
            onChange={(e) => setReceivedDate(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Receipt notes (optional)">
          <input
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Vehicle no, challan, or delivery remarks"
          />
        </Field>
      </Card>

      {lines.map((l, idx) => {
        const entry = entries[idx];
        const needsRemark = entry.status !== "ok";
        return (
          <Card key={l.id} className="space-y-2.5">
            <div>
              <p className="text-sm font-bold text-stone-900">{l.material_name}</p>
              <p className="text-xs text-stone-500">
                Ordered {formatIn(l.qty)} {l.unit} · Already accepted{" "}
                {formatIn(l.received_qty)} {l.unit}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Field label={`Received (${l.unit})`}>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={entry.qty}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEntries((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, qty: v } : row))
                    );
                  }}
                  className={INPUT_CLASS}
                />
              </Field>
              {l.paper_id ? (
                <Field label="Reels received">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={entry.reels}
                    onChange={(e) => {
                      const v = e.target.value;
                      setEntries((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, reels: v } : row))
                      );
                    }}
                    className={INPUT_CLASS}
                  />
                </Field>
              ) : (
                <div />
              )}
            </div>

            <Field label="Condition / status">
              <select
                value={entry.status}
                onChange={(e) => {
                  const v = e.target.value as GrnLineStatus;
                  setEntries((prev) =>
                    prev.map((row, i) =>
                      i === idx
                        ? v === "not_received"
                          ? { ...row, status: v, qty: "0", reels: "0" }
                          : { ...row, status: v }
                        : row
                    )
                  );
                }}
                className={INPUT_CLASS}
              >
                <option value="ok">OK (goes to stock)</option>
                <option value="rate_issue">
                  Rate issue (goes to stock + opens ticket)
                </option>
                <option value="defect">
                  Defect (rejected — no stock + opens ticket)
                </option>
                <option value="not_received">
                  Not received (no stock + opens ticket)
                </option>
              </select>
            </Field>

            <Field
              label={needsRemark ? "Problem remark (required)" : "Remark (optional)"}
            >
              <input
                required={needsRemark}
                value={entry.remarks}
                onChange={(e) => {
                  const v = e.target.value;
                  setEntries((prev) =>
                    prev.map((row, i) => (i === idx ? { ...row, remarks: v } : row))
                  );
                }}
                className={INPUT_CLASS}
                placeholder={
                  needsRemark
                    ? "Explain rate difference, damage, or short delivery"
                    : "Optional note"
                }
              />
            </Field>
          </Card>
        );
      })}

      <div className="grid grid-cols-2 gap-2">
        <Link href={`/purchase/${poId}`} className={BTN_SECONDARY}>
          Cancel
        </Link>
        <button type="submit" disabled={pending} className={BTN_PRIMARY}>
          {pending ? "Saving GRN…" : "Save goods receipt"}
        </button>
      </div>
    </form>
  );
}
