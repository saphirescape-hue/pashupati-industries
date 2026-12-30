import { redirect } from "next/navigation";
import { addSupplierAction, toggleSupplierActiveAction } from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_PRIMARY,
  Card,
  Chip,
  Empty,
  Field,
  Flash,
  Fold,
  INPUT_CLASS,
} from "@/components/ui";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);

  const [me, suppliersRes] = await Promise.all([
    getMe(),
    supabase.from("suppliers").select("*").order("name"),
  ]);
  if (!me) redirect("/login");
  const suppliers = suppliersRes.data;

  const list = suppliers ?? [];

  return (
    <PhoneShell
      title="Suppliers"
      subtitle="Paper mills & loose material vendors"
      backHref="/more"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      <Fold title="+ Add supplier" defaultOpen={list.length === 0}>
        <StateForm action={addSupplierAction}>
          <Field label="Supplier name">
            <input
              name="name"
              required
              className={INPUT_CLASS}
              placeholder="e.g. Shree Kraft Mills"
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Email">
              <input
                name="email"
                type="email"
                className={INPUT_CLASS}
                placeholder="orders@supplier.in"
              />
            </Field>
            <Field label="Phone">
              <input name="phone" className={INPUT_CLASS} placeholder="9876543210" />
            </Field>
          </div>
          <Field label="What they supply">
            <input
              name="supplies"
              className={INPUT_CLASS}
              placeholder="Reel (Paper), Wire, Gum, Strapping Rolls…"
            />
          </Field>
          <Field label="Address (optional — printed on PO)">
            <textarea
              name="address"
              rows={2}
              className={INPUT_CLASS}
              placeholder="Full supplier address for official PO letterhead"
            />
          </Field>
          <Submit label="Save supplier" className={BTN_PRIMARY} />
        </StateForm>
      </Fold>

      {list.length === 0 ? (
        <Empty
          title="No suppliers yet"
          hint="Add a supplier above before drafting supplier purchase orders."
        />
      ) : (
        <div className="space-y-2">
          {list.map((s) => (
            <Card key={s.id} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-stone-900">{s.name}</p>
                <p className="text-xs text-stone-500">
                  {s.supplies || "General supplier"}
                </p>
                <p className="text-[11px] text-stone-500">
                  {[s.email, s.phone].filter(Boolean).join(" · ") || "No contact info"}
                </p>
                {s.address ? (
                  <p className="mt-0.5 text-[11px] text-stone-400">
                    {s.address.replace(/\s*\n\s*/g, ", ")}
                  </p>
                ) : null}
              </div>
              <form action={toggleSupplierActiveAction}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="active" value={String(!s.active)} />
                <button type="submit">
                  <Chip tone={s.active ? "green" : "neutral"}>
                    {s.active ? "Active" : "Inactive"}
                  </Chip>
                </button>
              </form>
            </Card>
          ))}
        </div>
      )}
    </PhoneShell>
  );
}
