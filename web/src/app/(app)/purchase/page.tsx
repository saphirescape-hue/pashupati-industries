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
  Section,
  type Tone,
} from "@/components/ui";
import {
  docPo,
  formatDate,
  formatDeadlineBadge,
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
  searchParams: Promise<{ filter?: string; ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const filter = sp.filter || "all";

  const [me, posRes, suppliersRes, payablesRes] = await Promise.all([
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
    supabase
      .from("v_payables")
      .select("*")
      .order("due_date", { ascending: true })
      .order("invoice_id", { ascending: true }),
  ]);
  if (!me) redirect("/login");

  const allPos = posRes.data ?? [];
  const suppliers = suppliersRes.data ?? [];
  const openPayables = payablesRes.data ?? [];
  const totalPayable = allPos.reduce((s, p) => s + Number(p.payable_amount || 0), 0);
  const overdueCount = openPayables.filter((p) => p.days_left < 0).length;
  const dueSoonCount = openPayables.filter(
    (p) => p.days_left >= 0 && p.days_left <= 3
  ).length;

  const draftPos = allPos.filter((p) => p.status === "draft");
  const openPos = allPos.filter(
    (p) => p.status === "approved" || p.status === "sent" || p.status === "partially_received"
  );
  const donePos = allPos.filter((p) => p.status === "received" || p.status === "cancelled");

  const pos =
    filter === "draft"
      ? draftPos
      : filter === "open"
      ? openPos
      : filter === "done"
      ? donePos
      : allPos;

  return (
    <PhoneShell title="Purchase" subtitle="Supplier POs & payables" backHref="/more" me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      <Card
        className={`flex items-center justify-between gap-2 ${
          overdueCount > 0
            ? "border-rose-300 bg-rose-50/30"
            : dueSoonCount > 0
            ? "border-amber-300 bg-amber-50/30"
            : ""
        }`}
      >
        <div>
          <p className="text-xs font-medium text-stone-500">Total payable</p>
          <p className="text-xl font-bold text-stone-900">
            {formatRupee(totalPayable)}
          </p>
          {overdueCount > 0 || dueSoonCount > 0 ? (
            <p className="mt-0.5 text-[11px] font-semibold text-rose-700">
              {overdueCount > 0 ? `${overdueCount} overdue` : ""}
              {overdueCount > 0 && dueSoonCount > 0 ? " · " : ""}
              {dueSoonCount > 0 ? `${dueSoonCount} due within 3 days` : ""}
            </p>
          ) : null}
        </div>
        <Link href="/tickets" className="text-xs font-semibold text-teal-700">
          View tickets →
        </Link>
      </Card>

      {openPayables.length > 0 ? (
        <Section title={`Payable deadlines (${openPayables.length})`}>
          <div className="space-y-2">
            {openPayables.map((p) => {
              const badge = formatDeadlineBadge(p.days_left);
              return (
                <Link key={p.invoice_id} href={`/purchase/${p.po_id}`} className="block">
                  <Card
                    className={`flex items-center justify-between gap-2 hover:border-teal-300 ${
                      p.days_left <= 0
                        ? "border-rose-300 bg-rose-50/20"
                        : p.days_left <= 3
                        ? "border-amber-300 bg-amber-50/20"
                        : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-stone-900">
                        {p.supplier_name}
                      </p>
                      <p className="truncate text-xs text-stone-600">
                        {p.invoice_no} · {docPo(p.po_id)} · Due {formatDate(p.due_date)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-sm font-bold text-stone-900">
                        {formatRupee(p.payable_amount)}
                      </span>
                      <Chip tone={badge.tone}>{badge.label}</Chip>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </Section>
      ) : null}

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

      <div className="grid grid-cols-4 gap-1.5">
        {[
          { key: "all", href: "/purchase", label: `All (${allPos.length})` },
          { key: "draft", href: "/purchase?filter=draft", label: `Approve (${draftPos.length})` },
          { key: "open", href: "/purchase?filter=open", label: `Open (${openPos.length})` },
          { key: "done", href: "/purchase?filter=done", label: `Done (${donePos.length})` },
        ].map((t) => (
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
                  {Number(po.payable_amount) > 0 && po.min_days_left !== null ? (
                    <Chip tone={formatDeadlineBadge(po.min_days_left).tone}>
                      {formatDeadlineBadge(po.min_days_left).label}
                    </Chip>
                  ) : null}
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
