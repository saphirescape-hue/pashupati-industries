import { redirect } from "next/navigation";
import { PhoneShell } from "@/components/Shell";
import { Notice } from "@/components/ui";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";
import { NewOrderForm } from "./NewOrderForm";

export default async function NewOrderPage() {
  const supabase = await db();

  const [me, customersRes, plantsRes, itemsRes] = await Promise.all([
    getMe(),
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
  if (!me) redirect("/login");
  const isOwner = me.role === "owner";

  return (
    <PhoneShell
      title={isOwner ? "New Customer PO" : "New Order"}
      backHref="/orders"
      me={me}
    >
      {!isOwner ? (
        <Notice tone="amber">
          Only the <strong>Owner</strong> can create new Customer Purchase Orders.
          Switch to Owner in the top bar to enter a PO.
        </Notice>
      ) : (
        <NewOrderForm
          customers={customersRes.data ?? []}
          plants={plantsRes.data ?? []}
          items={itemsRes.data ?? []}
        />
      )}
    </PhoneShell>
  );
}
