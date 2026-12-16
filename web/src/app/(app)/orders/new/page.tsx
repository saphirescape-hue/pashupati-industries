import { PhoneShell } from "@/components/Shell";
import { requireMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";
import { NewOrderForm } from "./NewOrderForm";

export default async function NewOrderPage() {
  const me = await requireMe();
  const supabase = await db();

  const [customersRes, plantsRes, itemsRes] = await Promise.all([
    supabase.from("customers").select("id, name").eq("active", true).order("name"),
    supabase
      .from("plants")
      .select("id, customer_id, unit, section")
      .eq("active", true)
      .order("unit")
      .order("section"),
    supabase
      .from("items")
      .select("id, code, description, rate")
      .eq("active", true)
      .order("code"),
  ]);

  return (
    <PhoneShell title="New Customer PO" backHref="/orders" me={me}>
      <NewOrderForm
        customers={customersRes.data ?? []}
        plants={plantsRes.data ?? []}
        items={itemsRes.data ?? []}
      />
    </PhoneShell>
  );
}
