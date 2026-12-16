"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { createCustomerOrderAction } from "@/app/actions";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  Field,
  Flash,
  INPUT_CLASS,
  Notice,
} from "@/components/ui";
import { formatPlantLabel, formatRupee, todayIsoDate } from "@/lib/format";

type Customer = { id: number; name: string };
type Plant = { id: number; customer_id: number; unit: string; section: string | null };
type Item = { id: number; code: string; description: string; rate: number };

export function NewOrderForm({
  customers,
  plants,
  items,
}: {
  customers: Customer[];
  plants: Plant[];
  items: Item[];
}) {
  const [state, formAction, pending] = useActionState(createCustomerOrderAction, {});
  const [poNo, setPoNo] = useState("");
  const [poDate, setPoDate] = useState(todayIsoDate());
  const [customerId, setCustomerId] = useState<number>(customers[0]?.id ?? 0);

  const customerPlants = useMemo(
    () => plants.filter((p) => p.customer_id === customerId),
    [plants, customerId]
  );

  const [plantId, setPlantId] = useState<number>(customerPlants[0]?.id ?? 0);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Array<{ item_id: number; qty: string }>>([
    { item_id: items[0]?.id ?? 0, qty: "" },
  ]);

  const effectivePlantId = customerPlants.some((p) => p.id === plantId)
    ? plantId
    : customerPlants[0]?.id ?? 0;

  if (items.length === 0) {
    return (
      <Notice tone="amber">
        No box items exist yet.{" "}
        <Link href="/items" className="font-bold underline">
          Add at least one item
        </Link>{" "}
        first before entering a customer PO.
      </Notice>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      <Flash error={state?.error} ok={state?.ok} />
      <input
        type="hidden"
        name="lines_json"
        value={JSON.stringify(
          lines.map((l) => ({ item_id: l.item_id, qty: Number(l.qty || 0) }))
        )}
      />

      <Card className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="PO number" htmlFor="po_no">
            <input
              id="po_no"
              name="po_no"
              required
              value={poNo}
              onChange={(e) => setPoNo(e.target.value)}
              className={INPUT_CLASS}
              placeholder="e.g. ALK-1042"
            />
          </Field>

          <Field label="PO date" htmlFor="po_date">
            <input
              id="po_date"
              name="po_date"
              type="date"
              required
              value={poDate}
              onChange={(e) => setPoDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>

        <Field label="Customer" htmlFor="customer_id">
          <select
            id="customer_id"
            name="customer_id"
            value={customerId}
            onChange={(e) => {
              const nextCustomer = Number(e.target.value);
              setCustomerId(nextCustomer);
              const firstPlant = plants.find((p) => p.customer_id === nextCustomer);
              setPlantId(firstPlant?.id ?? 0);
            }}
            className={INPUT_CLASS}
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Delivery unit / section" htmlFor="plant_id">
          <select
            id="plant_id"
            name="plant_id"
            value={effectivePlantId}
            onChange={(e) => setPlantId(Number(e.target.value))}
            className={INPUT_CLASS}
          >
            {customerPlants.map((p) => (
              <option key={p.id} value={p.id}>
                {formatPlantLabel(p)}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Notes (optional)" htmlFor="notes">
          <input
            id="notes"
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Delivery schedule or special instructions"
          />
        </Field>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-stone-900">Item lines</h2>
          <button
            type="button"
            onClick={() =>
              setLines((prev) => [...prev, { item_id: items[0]?.id ?? 0, qty: "" }])
            }
            className="text-xs font-semibold text-teal-700"
          >
            + Add line
          </button>
        </div>

        <div className="space-y-2.5">
          {lines.map((line, idx) => {
            const chosen = items.find((i) => i.id === line.item_id);
            return (
              <div
                key={idx}
                className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-500">
                    Line {idx + 1}
                    {chosen ? ` · ${formatRupee(chosen.rate)}/pc` : ""}
                  </span>
                  {lines.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-xs font-semibold text-rose-700"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>

                <select
                  aria-label={`Line ${idx + 1} item`}
                  value={line.item_id}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setLines((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, item_id: val } : row))
                    );
                  }}
                  className={INPUT_CLASS}
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.code} {it.description ? `— ${it.description}` : ""} (
                      {formatRupee(it.rate)})
                    </option>
                  ))}
                </select>

                <input
                  aria-label={`Line ${idx + 1} quantity`}
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={line.qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLines((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, qty: val } : row))
                    );
                  }}
                  placeholder="Quantity in pieces"
                  className={INPUT_CLASS}
                />
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <Link href="/orders" className={BTN_SECONDARY}>
            Cancel
          </Link>
          <button type="submit" disabled={pending} className={BTN_PRIMARY}>
            {pending ? "Saving…" : "Save customer PO"}
          </button>
        </div>
      </Card>
    </form>
  );
}
