import { notFound } from "next/navigation";
import { PhoneShell } from "@/components/Shell";
import { Notice } from "@/components/ui";
import { docPo } from "@/lib/format";
import { requireMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";
import { ReceiveForm } from "./ReceiveForm";

export default async function ReceiveGoodsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const me = await requireMe();
  const { id } = await params;
  const poId = Number(id);

  const supabase = await db();
  const [poRes, linesRes] = await Promise.all([
    supabase.from("v_purchase_orders").select("*").eq("id", poId).single(),
    supabase.from("v_purchase_lines").select("*").eq("po_id", poId).order("id"),
  ]);

  const po = poRes.data;
  if (!po) notFound();

  const lines = linesRes.data ?? [];

  return (
    <PhoneShell
      title={`Receive ${docPo(po.id)}`}
      subtitle={po.supplier_name}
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
