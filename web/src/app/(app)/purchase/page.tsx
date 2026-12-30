import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupplierPoAction } from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { HelpTag } from "@/components/HelpTag";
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
  canViewFull,
  docPo,
  formatDate,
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
  searchParams: Promise<{ filter?: string; ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const filter = sp.filter || "all";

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
  const isOwner = canViewFull(me.role);

  const allPos = (posRes.data ?? []).filter((p) =>
    isOwner ? true : p.status !== "draft" && p.status !== "cancelled"
  );
  const suppliers = suppliersRes.data ?? [];

  const draftPos = allPos.filter((p) => p.status === "draft");
  const openPos = allPos.filter(
    (p) =>
      p.status === "approved" ||
      p.status === "sent" ||
      p.status === "partially_received"
  );
  const donePos = allPos.filter(
    (p) => p.status === "received" || p.status === "cancelled"
  );

  const pos =
    filter === "draft" && isOwner
      ? draftPos
      : filter === "open"
      ? openPos
      : filter === "done"
      ? donePos
      : allPos;

  const tabs = isOwner
    ? [
        { key: "all", href: "/purchase", label: `All (${allPos.length})` },
        {
          key: "draft",
          href: "/purchase?filter=draft",
          label: `Approve (${draftPos.length})`,
        },
        { key: "open", href: "/purchase?filter=open", label: `Open (${openPos.length})` },
        { key: "done", href: "/purchase?filter=done", label: `Done (${donePos.length})` },
      ]
    : [
        { key: "all", href: "/purchase", label: `All (${allPos.length})` },
        { key: "open", href: "/purchase?filter=open", label: `Incoming (${openPos.length})` },
        { key: "done", href: "/purchase?filter=done", label: `Received (${donePos.length})` },
      ];

  return (
    <PhoneShell
      title={isOwner ? "Supplier Orders" : "Incoming Material"}
      subtitle={
        isOwner ? "Supplier POs & goods receipt" : "Arriving RM & goods receipt (GRN)"
      }
      backHref="/more"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      {isOwner ? (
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
              <Field
                label="PO Number (optional)"
                hint="Leave blank to auto-number as PCI/RMO/26-27/xxx"
              >
                <input
                  name="po_number"
                  className={INPUT_CLASS}
                  placeholder="e.g. PCI/RMO/26-27/050"
                />
              </Field>
              <Submit label="Create draft PO" className={BTN_PRIMARY} />
            </StateForm>
          )}
        </Fold>
      ) : null}

      <div className={isOwner ? "grid grid-cols-4 gap-1.5" : "grid grid-cols-3 gap-1.5"}>
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            className={`rounded-xl border py-2 text-center text-[11px] font-semibold ${
              filter === t.key
                ? "border-teal-600 bg-teal-50 text-teal-900"
                : "border-stone-200 bg-white text-stone-600"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {pos.length === 0 ? (
        <Empty
          title={isOwner ? "No supplier POs yet" : "No incoming deliveries"}
          hint={
            isOwner
              ? "Create a draft PO above or use 'Order short paper' from any waiting job card."
              : "Approved incoming raw material deliveries will appear here for GRN check-in."
          }
        />
      ) : (
        <div className="space-y-2.5">
          {pos.map((po) => (
            <Link key={po.id} href={`/purchase/${po.id}`} className="block">
              <Card className="space-y-1.5 hover:border-teal-300">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {isOwner ? (
                      <>
                        <p className="flex flex-wrap items-center gap-1 text-sm font-bold text-stone-900">
                          <HelpTag term="PP" label={docPo(po.id, po.po_number)} />
                          <span>· {po.supplier_name}</span>
                        </p>
                        <p className="text-xs text-stone-500">
                          {formatDate(po.created_at)} · {po.line_count} line(s)
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-bold text-stone-900">
                          Incoming RM · {po.line_count} item(s)
                        </p>
                        <p className="text-xs text-stone-500">
                          {formatDate(po.created_at)}
                        </p>
                      </>
                    )}
                  </div>
                  <Chip tone={PO_TONE[po.status]}>{PO_STATUS_LABELS[po.status]}</Chip>
                </div>

                {po.open_tickets > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                    <Chip tone="red">{po.open_tickets} open ticket(s)</Chip>
                  </div>
                ) : null}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PhoneShell>
  );
}
