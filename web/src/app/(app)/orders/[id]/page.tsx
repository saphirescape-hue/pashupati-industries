import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  cancelCustomerOrderAction,
  createJobFromOrderLineAction,
  dispatchOrderLineAction,
} from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { HelpTag } from "@/components/HelpTag";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  Chip,
  Field,
  Flash,
  Fold,
  INPUT_CLASS,
  Section,
} from "@/components/ui";
import {
  canViewFull,
  docJob,
  formatDate,
  formatIn,
  formatPlantLabel,
  formatRupee,
  JOB_STATUS_LABELS,
  todayIsoDate,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; warn?: string }>;
}) {
  const [{ id }, sp, supabase] = await Promise.all([params, searchParams, db()]);
  const orderId = Number(id);

  const [me, linesRes] = await Promise.all([
    getMe(),
    supabase
      .from("v_order_lines")
      .select("*")
      .eq("order_id", orderId)
      .order("order_line_id"),
  ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);

  const lines = linesRes.data;
  if (!lines || lines.length === 0) {
    notFound();
  }

  const header = lines[0];
  const lineIds = lines.map((l) => l.order_line_id);

  const [dispatchesRes, jobsRes] = await Promise.all([
    supabase
      .from("dispatches")
      .select("*")
      .in("order_line_id", lineIds)
      .order("dispatch_date", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("v_job_cards")
      .select("*")
      .in("order_line_id", lineIds)
      .order("id", { ascending: false }),
  ]);

  const dispatches = dispatchesRes.data ?? [];
  const jobs = jobsRes.data ?? [];
  const lineItemMap = new Map(lines.map((l) => [l.order_line_id, l.item_code]));

  return (
    <PhoneShell
      title={isOwner ? `PO ${header.po_no}` : "Order Items"}
      subtitle={
        isOwner
          ? `${header.customer_name} · ${formatPlantLabel({
              unit: header.unit,
              section: header.section,
            })}`
          : `${lines.length} item${lines.length === 1 ? "" : "s"} · Quantities & dispatch`
      }
      backHref="/orders"
      me={me}
    >
      <Flash error={sp.error} warn={sp.warn} ok={sp.ok} />

      {isOwner ? (
        <Card className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-stone-900">{header.customer_name}</p>
              <p className="text-xs text-stone-500">
                {formatPlantLabel({ unit: header.unit, section: header.section })} ·{" "}
                <HelpTag term="PO" /> date {formatDate(header.po_date)}
              </p>
            </div>
            {header.cancelled ? (
              <Chip tone="red">Cancelled</Chip>
            ) : (
              <Chip tone="teal">Active</Chip>
            )}
          </div>
          {header.notes ? (
            <p className="rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-700">
              {header.notes}
            </p>
          ) : null}

          {!header.cancelled && dispatches.length === 0 ? (
            <form action={cancelCustomerOrderAction} className="pt-1">
              <input type="hidden" name="order_id" value={orderId} />
              <Submit
                label="Cancel PO"
                confirmText={`Cancel customer PO ${header.po_no}?`}
                className={BTN_DANGER}
              />
            </form>
          ) : null}
        </Card>
      ) : null}

      <Section
        title={
          isOwner ? (
            <>
              <HelpTag term="PO" />
              <span>lines</span>
            </>
          ) : (
            "Items & quantities"
          )
        }
      >
        <div className="space-y-3">
          {lines.map((l) => {
            const maxDispatch = Math.min(l.remaining_qty, Math.max(l.fg_pcs, 0));
            return (
              <Card key={l.order_line_id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/items/${l.item_id}`}
                      className="text-sm font-bold text-teal-800 underline"
                    >
                      {l.item_code}
                    </Link>
                    <p className="text-xs font-medium text-stone-700">
                      {l.item_description || "Corrugated box"}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {isOwner ? `${formatRupee(l.rate)}/pc · ` : ""}
                      <HelpTag term="BDL" label="Bundle" /> {formatIn(l.bundle_size)} pcs
                    </p>
                  </div>
                  <Chip tone={l.remaining_qty === 0 ? "green" : "amber"}>
                    <HelpTag term="BAL" label="Bal" /> {formatIn(l.remaining_qty)}
                  </Chip>
                </div>

                <div className="grid grid-cols-5 gap-1 rounded-xl bg-stone-50 p-2 text-center">
                  <div>
                    <p className="text-[10px] text-stone-500">Ordered</p>
                    <p className="text-xs font-bold">{formatIn(l.qty)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">Sent</p>
                    <p className="text-xs font-bold">{formatIn(l.dispatched_qty)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">
                      <HelpTag term="BAL" label="Bal" />
                    </p>
                    <p className="text-xs font-bold">{formatIn(l.remaining_qty)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">
                      <HelpTag term="PROD" label="Prod" />
                    </p>
                    <p className="text-xs font-bold">{formatIn(l.in_production_qty)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">
                      <HelpTag term="FG" label="In FG" />
                    </p>
                    <p className="text-xs font-bold">{formatIn(l.fg_pcs)}</p>
                  </div>
                </div>

                {!header.cancelled && l.remaining_qty > 0 ? (
                  <div className="space-y-2">
                    <Fold
                      title={`Dispatch (${formatIn(maxDispatch)} pcs ready)`}
                      defaultOpen={maxDispatch > 0}
                    >
                      <StateForm action={dispatchOrderLineAction}>
                        <input type="hidden" name="order_id" value={orderId} />
                        <input
                          type="hidden"
                          name="order_line_id"
                          value={l.order_line_id}
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <Field label="Dispatch qty">
                            <input
                              name="qty"
                              type="number"
                              min={1}
                              required
                              defaultValue={maxDispatch > 0 ? maxDispatch : ""}
                              className={INPUT_CLASS}
                              placeholder="Pieces"
                            />
                          </Field>
                          <Field label="Date">
                            <input
                              name="dispatch_date"
                              type="date"
                              required
                              defaultValue={todayIsoDate()}
                              className={INPUT_CLASS}
                            />
                          </Field>
                        </div>
                        <Field label="Challan number (optional)">
                          <input
                            name="challan_no"
                            className={INPUT_CLASS}
                            placeholder="e.g. CH-209"
                          />
                        </Field>
                        <Submit label="Dispatch pieces" className={BTN_PRIMARY} />
                      </StateForm>
                    </Fold>

                    <Fold
                      title={`Make job card${
                        l.need_jc_qty > 0
                          ? ` (${formatIn(l.need_jc_qty)} pcs needed)`
                          : ""
                      }`}
                      defaultOpen={l.need_jc_qty > 0 && maxDispatch === 0}
                    >
                      <StateForm action={createJobFromOrderLineAction}>
                        <input
                          type="hidden"
                          name="order_line_id"
                          value={l.order_line_id}
                        />
                        <input type="hidden" name="item_id" value={l.item_id} />
                        <Field label="Job card quantity (pieces)">
                          <input
                            name="qty"
                            type="number"
                            min={1}
                            required
                            defaultValue={
                              l.need_jc_qty > 0 ? l.need_jc_qty : l.remaining_qty
                            }
                            className={INPUT_CLASS}
                          />
                        </Field>
                        <Submit label="Create job card" className={BTN_SECONDARY} />
                      </StateForm>
                    </Fold>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      </Section>

      <Section
        title={
          <>
            <span>Linked</span>
            <HelpTag term="JC" label="job cards" />
          </>
        }
      >
        {jobs.length === 0 ? (
          <Card>
            <p className="text-xs text-stone-500">No job cards created yet.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {jobs.map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}`} className="block">
                <Card className="flex items-center justify-between hover:border-teal-300">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-stone-900">
                      {j.item_code} · <HelpTag term="JC" label={docJob(j.id)} />
                    </p>
                    <p className="truncate text-xs text-stone-500">
                      {j.item_description || "Corrugated box"} · Qty {formatIn(j.qty)} pcs
                    </p>
                  </div>
                  <Chip tone={j.status === "done" ? "green" : "teal"}>
                    {JOB_STATUS_LABELS[j.status]}
                  </Chip>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Section>

      <Section title="Dispatch history">
        {dispatches.length === 0 ? (
          <Card>
            <p className="text-xs text-stone-500">No dispatches recorded yet.</p>
          </Card>
        ) : (
          <Card className="divide-y divide-stone-100 p-0">
            {dispatches.map((d) => (
              <div key={d.id} className="flex items-center justify-between px-3.5 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-stone-900">
                    {lineItemMap.get(d.order_line_id)} · {formatIn(d.qty)} pcs
                  </p>
                  <p className="text-xs text-stone-500">
                    {formatDate(d.dispatch_date)}
                    {d.challan_no ? ` · Challan ${d.challan_no}` : ""}
                  </p>
                </div>
                <Chip tone="green">Sent</Chip>
              </div>
            ))}
          </Card>
        )}
      </Section>
    </PhoneShell>
  );
}
