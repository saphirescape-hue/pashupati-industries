import { notFound, redirect } from "next/navigation";
import { PhoneShell } from "@/components/Shell";
import { Notice } from "@/components/ui";
import { canViewFull, docPo } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";
import { ReceiveForm } from "./ReceiveForm";

export default async function ReceiveGoodsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, supabase] = await Promise.all([params, db()]);
  const poId = Number(id);

  const [me, poRes, linesRes] = await Promise.all([
    getMe(),
    supabase.from("v_purchase_orders").select("*").eq("id", poId).single(),
    supabase.from("v_purchase_lines").select("*").eq("po_id", poId).order("id"),
  ]);
  if (!me) redirect("/login");

  const po = poRes.data;
  if (!po) notFound();

  const lines = linesRes.data ?? [];
  const isOwner = canViewFull(me.role);

  return (
    <PhoneShell
      title={isOwner ? `Receive ${docPo(po.id, po.po_number)}` : "Receive Material"}
      subtitle={isOwner ? po.supplier_name : "Goods Receipt Note (GRN)"}
      backHref={`/purchase/${po.id}`}
      me={me}
    >
      {po.status !== "sent" && po.status !== "partially_received" ? (
        <Notice tone="amber">
          This supplier PO must be marked Sent before receiving goods.
        </Notice>
      ) : (
        <ReceiveForm poId={po.id} lines={lines} />
      )}
    </PhoneShell>
  );
}
