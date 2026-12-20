import { redirect } from "next/navigation";
import { addCustomerAction, addPlantAction } from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  Chip,
  Field,
  Flash,
  Fold,
  INPUT_CLASS,
} from "@/components/ui";
import { formatPlantLabel } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);

  const [me, customersRes, plantsRes] = await Promise.all([
    getMe(),
    supabase.from("customers").select("*").order("name"),
    supabase.from("plants").select("*").order("unit").order("section"),
  ]);
  if (!me) redirect("/login");

  const customers = customersRes.data ?? [];
  const plants = plantsRes.data ?? [];

  return (
    <PhoneShell
      title="Customers & Units"
      subtitle="Delivery plants & sections"
      backHref="/more"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      <Fold title="+ Add customer">
        <StateForm action={addCustomerAction}>
          <Field label="Customer name">
            <input name="name" required className={INPUT_CLASS} />
          </Field>
          <Submit label="Save customer" className={BTN_PRIMARY} />
        </StateForm>
      </Fold>

      <Fold title="+ Add unit / section">
        <StateForm action={addPlantAction}>
          <Field label="Customer">
            <select name="customer_id" required className={INPUT_CLASS}>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Unit">
              <input
                name="unit"
                required
                className={INPUT_CLASS}
                placeholder="e.g. Unit 4"
              />
            </Field>
            <Field label="Section (optional)">
              <input
                name="section"
                className={INPUT_CLASS}
                placeholder="e.g. General"
              />
            </Field>
          </div>
          <Submit label="Save unit" className={BTN_SECONDARY} />
        </StateForm>
      </Fold>

      <div className="space-y-3">
        {customers.map((c) => {
          const custPlants = plants.filter((p) => p.customer_id === c.id);
          return (
            <Card key={c.id} className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-base font-bold text-stone-900">{c.name}</p>
                <Chip tone="teal">{custPlants.length} plant(s)</Chip>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {custPlants.map((p) => (
                  <Chip key={p.id} tone="neutral">
                    {formatPlantLabel(p)}
                  </Chip>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </PhoneShell>
  );
}
