import Link from "next/link";
import { redirect } from "next/navigation";
import { resolveTicketAction } from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_PRIMARY,
  Card,
  Chip,
  Empty,
  Field,
  Flash,
  INPUT_CLASS,
  type Tone,
} from "@/components/ui";
import {
  canViewFull,
  docPo,
  formatDateTime,
  formatIn,
  GRN_STATUS_LABELS,
  TICKET_STATUS_LABELS,
  type GrnLineStatus,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

const ISSUE_TONE: Record<Exclude<GrnLineStatus, "ok">, Tone> = {
  rate_issue: "amber",
  defect: "red",
  not_received: "red",
};

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const filter = sp.filter || "open";

  const [me, ticketsRes] = await Promise.all([
    getMe(),
    supabase.from("v_tickets").select("*").order("id", { ascending: false }),
  ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);
  const tickets = ticketsRes.data;

  const all = tickets ?? [];
  const filtered = all.filter((t) => {
    if (filter === "resolved") return t.status === "resolved";
    if (filter === "all") return true;
    return t.status === "open";
  });

  return (
    <PhoneShell
      title="Supplier Tickets"
      subtitle="Receipt issues & resolutions"
      backHref="/more"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      <div className="flex gap-2">
        {[
          { key: "open", label: `Open (${all.filter((t) => t.status === "open").length})` },
          {
            key: "resolved",
            label: `Resolved (${all.filter((t) => t.status === "resolved").length})`,
          },
          { key: "all", label: `All (${all.length})` },
        ].map((t) => (
          <Link
            key={t.key}
            href={`/tickets?filter=${t.key}`}
            className={`flex-1 rounded-xl border py-2 text-center text-xs font-semibold ${
              filter === t.key
                ? "border-teal-600 bg-teal-50 text-teal-900"
                : "border-stone-200 bg-white text-stone-600"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Empty
          title={filter === "open" ? "No open tickets" : "No tickets"}
          hint="Tickets open automatically whenever a goods receipt line is marked Not received, Defect, or Rate issue."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => (
            <Card key={t.id} className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-stone-900">
                    Ticket #{t.id}
                    {isOwner ? ` · ${t.supplier_name}` : ""}
                  </p>
                  <p className="text-xs text-stone-500">
                    {isOwner ? (
                      <>
                        <Link
                          href={`/purchase/${t.po_id}`}
                          className="font-semibold text-teal-700 underline"
                        >
                          {docPo(t.po_id, t.po_number)}
                        </Link>{" "}
                        ·{" "}
                      </>
                    ) : null}
                    {t.material_name} ({formatIn(t.received_qty)} {t.unit})
                  </p>
                </div>
                <Chip tone={t.status === "open" ? ISSUE_TONE[t.issue] : "green"}>
                  {t.status === "open"
                    ? GRN_STATUS_LABELS[t.issue]
                    : TICKET_STATUS_LABELS[t.status]}
                </Chip>
              </div>

              <div className="rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-700">
                <span className="font-semibold">Issue remark:</span> {t.remarks}
              </div>

              {t.status === "open" ? (
                <StateForm action={resolveTicketAction}>
                  <input type="hidden" name="ticket_id" value={t.id} />
                  <Field label="Resolution remarks">
                    <input
                      name="resolution_remarks"
                      required
                      className={INPUT_CLASS}
                      placeholder="Credit note received / replacement agreed…"
                    />
                  </Field>
                  <Submit label="Resolve ticket" className={BTN_PRIMARY} />
                </StateForm>
              ) : (
                <p className="text-xs text-emerald-800">
                  <strong>Resolved:</strong> {t.resolution_remarks} ·{" "}
                  {t.resolved_by_name || "Staff"} ({formatDateTime(t.resolved_at)})
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </PhoneShell>
  );
}
