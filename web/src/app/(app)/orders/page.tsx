import Link from "next/link";
import { redirect } from "next/navigation";
import { HelpTag } from "@/components/HelpTag";
import { PhoneShell } from "@/components/Shell";
import { BTN_PRIMARY, Card, Chip, Empty, Flash } from "@/components/ui";
import { canViewFull, formatDate, formatIn, formatPlantLabel } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; filter?: string; ok?: string; error?: string }>;
}) {
  const supabase = await db();
  const [me, sp, linesRes] = await Promise.all([
    getMe(),
    searchParams,
    supabase
      .from("v_order_lines")
      .select("*")
      .order("po_date", { ascending: false })
      .order("order_id", { ascending: false }),
  ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);

  const filter =
    sp.filter === "ready" || sp.filter === "need_jc" || sp.filter === "all"
      ? sp.filter
      : sp.show === "all"
      ? "all"
      : "open";
  const allLines = linesRes.data ?? [];
  const openLines = allLines.filter((l) => !l.cancelled && l.remaining_qty > 0);
  const readyLines = openLines.filter((l) => l.fg_pcs > 0);
  const needJcLines = openLines.filter((l) => l.need_jc_qty > 0);

  const visibleLines =
    filter === "all"
      ? allLines
      : filter === "ready"
      ? readyLines
      : filter === "need_jc"
      ? needJcLines
      : openLines;

  return (
    <PhoneShell
      title={isOwner ? "Customer Orders" : "Orders"}
      subtitle={
        isOwner ? "PO lines & dispatch status" : "Item codes, descriptions & quantities"
      }
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      {isOwner ? (
        <div className="flex items-center gap-2">
          <Link href="/orders/new" className={BTN_PRIMARY}>
            + New customer PO
          </Link>
        </div>
      ) : null}

      <div className="grid grid-cols-4 gap-1.5">
        {[
          { key: "open", href: "/orders", label: `Open (${openLines.length})` },
          { key: "ready", href: "/orders?filter=ready", label: `Ready (${readyLines.length})` },
          { key: "need_jc", href: "/orders?filter=need_jc", label: `Need JC (${needJcLines.length})` },
          { key: "all", href: "/orders?filter=all", label: `All (${allLines.length})` },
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

      {visibleLines.length === 0 ? (
        <Empty
          title={isOwner ? "No customer PO lines yet" : "No order items yet"}
          hint={
            isOwner
              ? "Add your box items first under More → Items, then enter a customer PO."
              : "Active box orders from the owner will appear here."
          }
          actionHref={isOwner ? "/orders/new" : undefined}
          actionLabel={isOwner ? "Enter customer PO" : undefined}
        />
      ) : (
        <div className="space-y-2.5">
          {visibleLines.map((l) => (
            <Link key={l.order_line_id} href={`/orders/${l.order_id}`} className="block">
              <Card className="space-y-2 hover:border-teal-300">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {isOwner ? (
                      <>
                        <p className="flex flex-wrap items-center gap-1 text-sm font-bold text-stone-900">
                          <HelpTag term="PO" label={`PO ${l.po_no}`} />
                          <span>· {l.item_code}</span>
                        </p>
                        <p className="truncate text-xs text-stone-600">
                          {l.item_description || "Corrugated box"}
                        </p>
                        <p className="truncate text-[11px] text-stone-500">
                          {l.customer_name} ·{" "}
                          {formatPlantLabel({ unit: l.unit, section: l.section })} ·{" "}
                          {formatDate(l.po_date)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-bold text-stone-900">{l.item_code}</p>
                        <p className="truncate text-xs text-stone-600">
                          {l.item_description || "Corrugated box"}
                        </p>
                      </>
                    )}
                  </div>
                  {l.cancelled ? (
                    <Chip tone="red">Cancelled</Chip>
                  ) : l.remaining_qty === 0 ? (
                    <Chip tone="green">Dispatched</Chip>
                  ) : l.need_jc_qty > 0 ? (
                    <Chip tone="amber">
                      <HelpTag term="JC" label="Need JC" />: {formatIn(l.need_jc_qty)}
                    </Chip>
                  ) : l.fg_pcs >= l.remaining_qty ? (
                    <Chip tone="green">Ready</Chip>
                  ) : (
                    <Chip tone="teal">In production</Chip>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1 rounded-xl bg-stone-50 p-2 text-center">
                  <div>
                    <p className="text-[10px] text-stone-500">
                      <HelpTag term="QTY" label="Order" />
                    </p>
                    <p className="text-xs font-bold text-stone-900">{formatIn(l.qty)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">Sent</p>
                    <p className="text-xs font-bold text-stone-900">
                      {formatIn(l.dispatched_qty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">
                      <HelpTag term="BAL" label="Bal" />
                    </p>
                    <p className="text-xs font-bold text-stone-900">
                      {formatIn(l.remaining_qty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">
                      <HelpTag term="PROD" label="Prod" />
                    </p>
                    <p className="text-xs font-bold text-stone-900">
                      {formatIn(l.in_production_qty)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">
                      <HelpTag term="FG" label="FG" />
                    </p>
                    <p className="text-xs font-bold text-stone-900">
                      {formatIn(l.fg_pcs)}
                    </p>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PhoneShell>
  );
}
