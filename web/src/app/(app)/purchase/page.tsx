import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupplierPoAction } from "@/app/actions";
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
  Notice,
  type Tone,
} from "@/components/ui";
import {
  docPo,
  formatDate,
  formatRupee,
  PO_STATUS_LABELS,
  type PurchaseStatus,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

const PO_TONE: Record<PurchaseStatus, Tone> = {
  draft: "amber",
  approved: "blue",
  sent: "teal",
  partially_received: "amber",
  received: "green",
  cancelled: "red",
};

export default async function PurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);

  const [me, posRes, suppliersRes] = await Promise.all([
    getMe(),
    supabase
      .from("v_purchase_orders")
      .select("*")
      .order("id", { ascending: false }),
    supabase
      .from("suppliers")
      .select("id, name")
      .eq("active", true)
      .order("name"),
  ]);
  if (!me) redirect("/login");

  const pos = posRes.data ?? [];
  const suppliers = suppliersRes.data ?? [];
  const totalPayable = pos.reduce((s, p) => s + Number(p.payable_amount || 0), 0);

  return (
    <PhoneShell title="Purchase" subtitle="Supplier POs & payables" backHref="/more" me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      <Card className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-stone-500">Total payable</p>
          <p className="text-xl font-bold text-stone-900">
            {formatRupee(totalPayable)}
          </p>
        </div>
        <Link href="/tickets" className="text-xs font-semibold text-teal-700">
          View tickets →
        </Link>
      </Card>

      <Fold title="+ New supplier PO">
        {suppliers.length === 0 ? (
          <Notice tone="amber">
            <Link href="/suppliers" className="font-bold underline">
              Add a supplier
            </Link>{" "}
            first before creating a purchase order.
          </Notice>
        ) : (
          <StateForm action={createSupplierPoAction}>
            <Field label="Supplier">
              <select name="supplier_id" required className={INPUT_CLASS}>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Submit label="Create draft PO" className={BTN_PRIMARY} />
          </StateForm>
        )}
      </Fold>

      {pos.length === 0 ? (
        <Empty
          title="No supplier POs yet"
          hint="Create a draft PO above or use 'Order short paper' from any waiting job card."
        />
      ) : (
        <div className="space-y-2.5">
          {pos.map((po) => (
            <Link key={po.id} href={`/purchase/${po.id}`} className="block">
              <Card className="space-y-1.5 hover:border-teal-300">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-stone-900">
                      {docPo(po.id)} · {po.supplier_name}
                    </p>
                    <p className="text-xs text-stone-500">
                      {formatDate(po.created_at)} · {po.line_count} line(s) · Value{" "}
                      {formatRupee(po.order_value)}
                    </p>
                  </div>
                  <Chip tone={PO_TONE[po.status]}>{PO_STATUS_LABELS[po.status]}</Chip>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                  <span>Invoiced {formatRupee(po.invoiced_amount)}</span>
                  <span>· Payable {formatRupee(po.payable_amount)}</span>
                  {po.open_tickets > 0 ? (
                    <Chip tone="red">{po.open_tickets} open ticket(s)</Chip>
                  ) : null}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PhoneShell>
  );
}
