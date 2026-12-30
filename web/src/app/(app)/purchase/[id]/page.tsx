import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  addPoLineAction,
  addSupplierInvoiceAction,
  approveSupplierPoAction,
  cancelSupplierPoAction,
  deletePoLineAction,
  markSupplierPoSentAction,
  recordInvoicePaymentAction,
  updatePoLineAction,
} from "@/app/actions";
import { CopyButton, StateForm, Submit } from "@/components/client";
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
  Notice,
  Section,
  type Tone,
} from "@/components/ui";
import {
  addDaysIsoDate,
  canApprove,
  canViewFull,
  COMPANY,
  daysUntilIsoDate,
  docJob,
  docPo,
  formatDate,
  formatDeadlineBadge,
  formatIn,
  formatPaperLabel,
  formatRupee,
  PO_STATUS_LABELS,
  todayIsoDate,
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

export default async function PurchaseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; warn?: string }>;
}) {
  const [{ id }, sp, supabase] = await Promise.all([params, searchParams, db()]);
  const poId = Number(id);

  const [me, poRes, linesRes, invoicesRes, grnsRes] = await Promise.all([
    getMe(),
    supabase.from("v_purchase_orders").select("*").eq("id", poId).single(),
    supabase.from("v_purchase_lines").select("*").eq("po_id", poId).order("id"),
    supabase
      .from("supplier_invoices")
      .select("*")
      .eq("po_id", poId)
      .order("invoice_date", { ascending: false }),
    supabase
      .from("grns")
      .select("*")
      .eq("po_id", poId)
      .order("id", { ascending: false }),
  ]);
  if (!me) redirect("/login");

  const po = poRes.data;
  if (!po) notFound();

  const [papersRes, looseRes] =
    po.status === "draft"
      ? await Promise.all([
          supabase
            .from("papers")
            .select("*")
            .eq("active", true)
            .order("bf")
            .order("gsm")
            .order("width_inch"),
          supabase.from("loose_materials").select("*").eq("active", true).order("name"),
        ])
      : [{ data: [] }, { data: [] }];

  const lines = linesRes.data ?? [];
  const invoices = invoicesRes.data ?? [];
  const grns = grnsRes.data ?? [];
  const papers = papersRes.data ?? [];
  const looseMaterials = looseRes.data ?? [];

  const isDraft = po.status === "draft";
  const isOwner = canViewFull(me.role);
  const canApprovePo = canApprove(me.role);
  const poCode = docPo(po.id, po.po_number);
  const urgentInvoices = isOwner
    ? invoices.filter((inv) => {
        const payable = Number(inv.amount) - Number(inv.paid_amount);
        return payable > 0 && daysUntilIsoDate(inv.due_date) <= 3;
      })
    : [];
  const hasOverdueInvoice = urgentInvoices.some(
    (inv) => daysUntilIsoDate(inv.due_date) < 0
  );

  const emailSubject = `Purchase Order ${poCode} - ${COMPANY.name}`;
  const emailBody = [
    `Dear ${po.supplier_name},`,
    "",
    `Please find below the items for Purchase Order ${poCode}:`,
    ...lines.map(
      (l, idx) =>
        `${idx + 1}. ${l.material_name} — ${
          l.reels
            ? `${l.reels} reels (${formatIn(l.qty)} ${l.unit})`
            : `${formatIn(l.qty)} ${l.unit}`
        }`
    ),
    "",
    `PLEASE NOTE OUR GST No:- ${COMPANY.gstNo}`,
    "",
    "Thanking You,",
    po.approved_by_name ? `Mr. ${po.approved_by_name}` : COMPANY.defaultSignatory,
    COMPANY.name,
    COMPANY.city,
  ].join("\n");

  const mailtoHref = `mailto:${encodeURIComponent(
    po.supplier_email || ""
  )}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(
    emailBody
  )}`;

  return (
    <PhoneShell
      title={isOwner ? poCode : "Incoming Material"}
      subtitle={isOwner ? po.supplier_name : "Items & goods receipt (GRN)"}
      backHref="/purchase"
      me={me}
    >
      <Flash error={sp.error} warn={sp.warn} ok={sp.ok} />

      {isOwner && urgentInvoices.length > 0 ? (
        <Notice tone={hasOverdueInvoice ? "red" : "amber"}>
          <strong>Payment deadline alert:</strong>{" "}
          {urgentInvoices
            .map((inv) => {
              const days = daysUntilIsoDate(inv.due_date);
              const payable = Number(inv.amount) - Number(inv.paid_amount);
              const status =
                days < 0
                  ? `${Math.abs(days)}d overdue`
                  : days === 0
                  ? "due today"
                  : `${days}d left`;
              return `${inv.invoice_no} (${formatRupee(payable)} — ${status})`;
            })
            .join(" · ")}
        </Notice>
      ) : null}

      <Card className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            {isOwner ? (
              <>
                <p className="text-sm font-bold text-stone-900">{po.supplier_name}</p>
                <p className="text-xs text-stone-500">
                  {po.supplier_email || "No email"} · {po.supplier_phone || "No phone"}
                </p>
                {po.job_card_id ? (
                  <Link
                    href={`/jobs/${po.job_card_id}`}
                    className="text-xs font-semibold text-teal-700 underline"
                  >
                    Linked to {docJob(po.job_card_id)}
                  </Link>
                ) : null}
              </>
            ) : (
              <>
                <p className="text-sm font-bold text-stone-900">
                  Incoming <HelpTag term="RM" /> Delivery
                </p>
                <p className="text-xs text-stone-500">
                  {lines.length} material line(s) · {formatDate(po.created_at)}
                </p>
              </>
            )}
          </div>
          <Chip tone={PO_TONE[po.status]}>{PO_STATUS_LABELS[po.status]}</Chip>
        </div>

        {isOwner ? (
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2 text-center">
            <div>
              <p className="text-[10px] text-stone-500">Order value</p>
              <p className="text-xs font-bold">{formatRupee(po.order_value)}</p>
            </div>
            <div>
              <p className="text-[10px] text-stone-500">Invoiced</p>
              <p className="text-xs font-bold">{formatRupee(po.invoiced_amount)}</p>
            </div>
            <div>
              <p className="text-[10px] text-stone-500">Payable</p>
              <p className="text-xs font-bold text-teal-800">
                {formatRupee(po.payable_amount)}
              </p>
            </div>
          </div>
        ) : null}

        {isOwner ? (
          <Link href={`/purchase/${po.id}/print`} className={BTN_SECONDARY}>
            Print / View Official Letterhead PO
          </Link>
        ) : null}

        {isOwner && isDraft ? (
          <div className="space-y-2 pt-1">
            {!canApprovePo ? (
              <Notice tone="amber">
                Only <strong>Owner (Amit / Aman Agarwal)</strong> can approve a
                supplier PO. Switch account in the top bar to approve.
              </Notice>
            ) : null}
            <form action={approveSupplierPoAction}>
              <input type="hidden" name="po_id" value={po.id} />
              <Submit
                label="Approve PO (Owner)"
                disabled={!canApprovePo || lines.length === 0}
                className={BTN_PRIMARY}
              />
            </form>
            <form action={cancelSupplierPoAction}>
              <input type="hidden" name="po_id" value={po.id} />
              <Submit
                label="Cancel draft PO"
                confirmText={`Cancel ${poCode}?`}
                className={BTN_DANGER}
              />
            </form>
          </div>
        ) : null}

        {isOwner && po.status === "approved" ? (
          <div className="space-y-2.5 pt-1">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 space-y-2">
              <p className="text-xs font-semibold text-stone-700">
                Email draft to supplier
              </p>
              <pre className="whitespace-pre-wrap text-[11px] text-stone-600 font-sans">
                {emailBody}
              </pre>
              <div className="flex gap-2">
                <a href={mailtoHref} className={BTN_SECONDARY}>
                  Open email app
                </a>
                <CopyButton text={emailBody} label="Copy PO text" />
              </div>
            </div>

            <form action={markSupplierPoSentAction}>
              <input type="hidden" name="po_id" value={po.id} />
              <Submit label="Mark as sent" className={BTN_PRIMARY} />
            </form>

            <form action={cancelSupplierPoAction}>
              <input type="hidden" name="po_id" value={po.id} />
              <Submit
                label="Cancel PO"
                confirmText={`Cancel ${poCode}?`}
                className={BTN_DANGER}
              />
            </form>
          </div>
        ) : null}

        {po.status === "sent" || po.status === "partially_received" ? (
          <Link href={`/purchase/${po.id}/receive`} className={BTN_PRIMARY}>
            Receive goods (GRN)
          </Link>
        ) : null}
      </Card>

      <Section
        title={
          isOwner ? (
            <>
              <HelpTag term="PP" label="PO" />
              <span>lines ({lines.length})</span>
            </>
          ) : (
            <>
              <HelpTag term="RM" />
              <span>— Material items ({lines.length})</span>
            </>
          )
        }
      >
        {lines.length === 0 ? (
          <Card>
            <p className="text-xs text-stone-500">No lines added yet.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {lines.map((l) => (
              <Card key={l.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-stone-900">
                      {l.material_name}
                    </p>
                    <p className="text-xs text-stone-500">
                      Ordered {formatIn(l.qty)} {l.unit}
                      {l.reels ? ` (${l.reels} reels)` : ""}
                      {isOwner
                        ? ` @ ${formatRupee(l.rate)} = ${formatRupee(l.line_value)}`
                        : ""}
                    </p>
                    <p className="text-xs text-teal-800 font-medium">
                      Accepted: {formatIn(l.received_qty)} {l.unit}
                    </p>
                  </div>
                </div>

                {isOwner && isDraft ? (
                  <div className="space-y-2 border-t border-stone-100 pt-2">
                    <StateForm action={updatePoLineAction}>
                      <input type="hidden" name="po_id" value={po.id} />
                      <input type="hidden" name="line_id" value={l.id} />
                      <div className="grid grid-cols-3 gap-2">
                        <Field label={`Qty (${l.unit})`}>
                          <input
                            name="qty"
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            defaultValue={l.qty}
                            className={INPUT_CLASS}
                          />
                        </Field>
                        <Field label="Rate (₹)">
                          <input
                            name="rate"
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            defaultValue={l.rate}
                            className={INPUT_CLASS}
                          />
                        </Field>
                        {l.paper_id ? (
                          <Field label="Reels">
                            <input
                              name="reels"
                              type="number"
                              min={0}
                              defaultValue={l.reels ?? ""}
                              className={INPUT_CLASS}
                            />
                          </Field>
                        ) : (
                          <div />
                        )}
                      </div>
                      <Submit label="Update line" className={BTN_SECONDARY} />
                    </StateForm>

                    <form action={deletePoLineAction}>
                      <input type="hidden" name="po_id" value={po.id} />
                      <input type="hidden" name="line_id" value={l.id} />
                      <button
                        type="submit"
                        className="text-xs font-semibold text-rose-700"
                      >
                        Remove line
                      </button>
                    </form>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )}

        {isOwner && isDraft ? (
          <div className="space-y-2">
            <Fold title="+ Add paper line" defaultOpen={lines.length === 0}>
              <StateForm action={addPoLineAction}>
                <input type="hidden" name="po_id" value={po.id} />
                <input type="hidden" name="kind" value="paper" />
                <Field label="Paper spec">
                  <select name="paper_id" required className={INPUT_CLASS}>
                    {papers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatPaperLabel(p)}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Weight (kg)">
                    <input
                      name="qty"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      className={INPUT_CLASS}
                    />
                  </Field>
                  <Field label="Reels (opt)">
                    <input
                      name="reels"
                      type="number"
                      min={0}
                      className={INPUT_CLASS}
                    />
                  </Field>
                  <Field label="Rate (₹/kg)">
                    <input
                      name="rate"
                      type="number"
                      step="0.01"
                      min="0"
                      defaultValue={0}
                      className={INPUT_CLASS}
                    />
                  </Field>
                </div>
                <Submit label="Add paper line" className={BTN_PRIMARY} />
              </StateForm>
            </Fold>

            {looseMaterials.length > 0 ? (
              <Fold title="+ Add loose material line">
                <StateForm action={addPoLineAction}>
                  <input type="hidden" name="po_id" value={po.id} />
                  <input type="hidden" name="kind" value="loose" />
                  <Field label="Loose material">
                    <select name="loose_material_id" required className={INPUT_CLASS}>
                      {looseMaterials.map((lm) => (
                        <option key={lm.id} value={lm.id}>
                          {lm.name} ({lm.unit})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Quantity">
                      <input
                        name="qty"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        className={INPUT_CLASS}
                      />
                    </Field>
                    <Field label="Rate (₹)">
                      <input
                        name="rate"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={0}
                        className={INPUT_CLASS}
                      />
                    </Field>
                  </div>
                  <Submit label="Add loose line" className={BTN_PRIMARY} />
                </StateForm>
              </Fold>
            ) : null}
          </div>
        ) : null}
      </Section>

      {isOwner ? (
      <Section title={`Supplier invoices & payables (${invoices.length})`}>
        <Fold title="+ Add supplier invoice">
          <StateForm action={addSupplierInvoiceAction}>
            <input type="hidden" name="po_id" value={po.id} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Invoice no">
                <input name="invoice_no" required className={INPUT_CLASS} />
              </Field>
              <Field label="Invoice date">
                <input
                  name="invoice_date"
                  type="date"
                  required
                  defaultValue={todayIsoDate()}
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
            <Field
              label="Payment deadline (due date)"
              hint="Alerts automatically when 3 days or less remain, or when overdue."
            >
              <input
                name="due_date"
                type="date"
                required
                defaultValue={addDaysIsoDate(30)}
                className={INPUT_CLASS}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Amount (₹)">
                <input
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  className={INPUT_CLASS}
                />
              </Field>
              <Field label="Paid so far (₹)">
                <input
                  name="paid_amount"
                  type="number"
                  step="0.01"
                  min="0"
                  defaultValue={0}
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
            <Field label="Photo or PDF (optional, max 10 MB)">
              <input
                name="file"
                type="file"
                accept=".pdf,image/*"
                className="block w-full text-xs text-stone-600 file:mr-3 file:rounded-xl file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:text-xs file:font-semibold"
              />
            </Field>
            <Submit label="Save invoice" className={BTN_PRIMARY} />
          </StateForm>
        </Fold>

        {invoices.map((inv) => {
          const invPayable = Number(inv.amount) - Number(inv.paid_amount);
          const daysLeft = daysUntilIsoDate(inv.due_date);
          const badge = formatDeadlineBadge(daysLeft);
          const isUrgent = invPayable > 0 && daysLeft <= 3;
          return (
            <Card
              key={inv.id}
              className={`space-y-2 ${
                invPayable > 0 && daysLeft <= 0
                  ? "border-rose-300 bg-rose-50/20"
                  : isUrgent
                  ? "border-amber-300 bg-amber-50/20"
                  : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-stone-900">
                    {inv.invoice_no}
                  </p>
                  <p className="text-xs text-stone-500">
                    Bill {formatDate(inv.invoice_date)} · Total {formatRupee(inv.amount)} ·
                    Paid {formatRupee(inv.paid_amount)}
                  </p>
                  <p
                    className={`text-xs font-medium ${
                      invPayable > 0 && daysLeft <= 0
                        ? "text-rose-700"
                        : isUrgent
                        ? "text-amber-800"
                        : "text-stone-600"
                    }`}
                  >
                    Deadline: {formatDate(inv.due_date)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Chip tone={invPayable > 0 ? "amber" : "green"}>
                    {invPayable > 0 ? `Due ${formatRupee(invPayable)}` : "Paid"}
                  </Chip>
                  {invPayable > 0 ? (
                    <Chip tone={badge.tone}>{badge.label}</Chip>
                  ) : null}
                </div>
              </div>

              {inv.file_path ? (
                <a
                  href={`/api/invoices/${inv.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-xs font-semibold text-teal-700 underline"
                >
                  Open attachment ({inv.file_name || "file"})
                </a>
              ) : null}

              <Fold title="Record payment / edit deadline">
                <StateForm action={recordInvoicePaymentAction}>
                  <input type="hidden" name="po_id" value={po.id} />
                  <input type="hidden" name="invoice_id" value={inv.id} />
                  <div className="grid grid-cols-2 gap-2">
                    <Field
                      label="Total paid (₹)"
                      hint={`Total: ${formatRupee(inv.amount)}`}
                    >
                      <input
                        name="paid_amount"
                        type="number"
                        step="0.01"
                        min="0"
                        max={inv.amount}
                        required
                        defaultValue={inv.paid_amount}
                        className={INPUT_CLASS}
                      />
                    </Field>
                    <Field label="Deadline">
                      <input
                        name="due_date"
                        type="date"
                        required
                        defaultValue={inv.due_date}
                        className={INPUT_CLASS}
                      />
                    </Field>
                  </div>
                  <Submit label="Save payment & deadline" className={BTN_SECONDARY} />
                </StateForm>
              </Fold>
            </Card>
          );
        })}
      </Section>
      ) : null}

      {grns.length > 0 ? (
        <Section
          title={
            <>
              <span>Goods receipts (</span>
              <HelpTag term="GRN" />
              <span>· {grns.length})</span>
            </>
          }
          action={
            po.open_tickets > 0 ? (
              <Link href="/tickets" className="text-xs font-semibold text-rose-700">
                {po.open_tickets} open ticket(s) →
              </Link>
            ) : undefined
          }
        >
          <Card className="divide-y divide-stone-100 p-0">
            {grns.map((g) => (
              <div key={g.id} className="px-3.5 py-2.5">
                <p className="text-xs font-bold text-stone-900">
                  GRN #{g.id} · {formatDate(g.received_date)}
                </p>
                {g.notes ? (
                  <p className="text-[11px] text-stone-500">{g.notes}</p>
                ) : null}
              </div>
            ))}
          </Card>
        </Section>
      ) : null}
    </PhoneShell>
  );
}
