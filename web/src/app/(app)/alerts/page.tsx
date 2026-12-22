import Link from "next/link";
import { redirect } from "next/navigation";
import { markAlertReadAction, markAllAlertsReadAction } from "@/app/actions";
import { Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_SECONDARY,
  Card,
  Chip,
  Empty,
  Flash,
  Section,
  type Tone,
} from "@/components/ui";
import {
  docPo,
  formatDate,
  formatDateTime,
  formatDeadlineBadge,
  formatRupee,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

type AlertCategory = "paper" | "fg" | "loose" | "payable";

const CATEGORY_LABEL: Record<AlertCategory, string> = {
  paper: "Paper Reel",
  fg: "Finished Goods",
  loose: "Loose Material",
  payable: "Payable Due",
};

const CATEGORY_TONE: Record<AlertCategory, Tone> = {
  paper: "amber",
  fg: "blue",
  loose: "teal",
  payable: "red",
};

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const [me, unreadRes, liveLowRes, urgentPayablesRes] = await Promise.all([
    getMe(),
    supabase
      .from("stock_notifications")
      .select("*")
      .eq("is_read", false)
      .order("created_at", { ascending: false }),
    supabase
      .from("v_low_stock_items")
      .select("*")
      .order("category")
      .order("label"),
    supabase
      .from("v_payables")
      .select("*")
      .eq("is_alert", true)
      .order("due_date", { ascending: true }),
  ]);

  if (!me) redirect("/login");

  const unread = unreadRes.data ?? [];
  const liveLow = liveLowRes.data ?? [];
  const urgentPayables = urgentPayablesRes.data ?? [];

  return (
    <PhoneShell
      title="Alerts & Deadlines"
      subtitle="Low stock & urgent supplier payables"
      backHref="/"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      <Section
        title={`Unread notifications (${unread.length})`}
        action={
          unread.length > 0 ? (
            <form action={markAllAlertsReadAction}>
              <button
                type="submit"
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                Mark all read
              </button>
            </form>
          ) : undefined
        }
      >
        {unread.length === 0 ? (
          <Card>
            <p className="text-xs text-stone-500">
              No unread low-stock notifications right now.
            </p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {unread.map((n) => (
              <Card
                key={n.id}
                className="space-y-2 border-rose-200 bg-rose-50/30"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Chip tone={CATEGORY_TONE[n.category]}>
                        {CATEGORY_LABEL[n.category]}
                      </Chip>
                      <span className="text-[11px] text-stone-500">
                        {formatDateTime(n.created_at)}
                      </span>
                    </div>
                    <Link
                      href={n.href}
                      className="mt-1 block text-sm font-bold text-stone-900 underline decoration-stone-300"
                    >
                      {n.title}
                    </Link>
                    <p className="mt-0.5 text-xs font-medium text-rose-800">
                      {n.message}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <Link
                    href={n.href}
                    className="text-xs font-semibold text-teal-700 underline"
                  >
                    Open item →
                  </Link>
                  <form action={markAlertReadAction}>
                    <input type="hidden" name="id" value={n.id} />
                    <Submit
                      label="Mark read"
                      pendingLabel="…"
                      className={`${BTN_SECONDARY} !min-h-[34px] !w-auto px-3 py-1 text-xs`}
                    />
                  </form>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Section>

      <Section title={`Urgent payment deadlines (${urgentPayables.length})`}>
        {urgentPayables.length === 0 ? (
          <Card>
            <p className="text-xs text-stone-500">
              No overdue payables or invoices due within the next 3 days.
            </p>
          </Card>
        ) : (
          <div className="space-y-2">
            {urgentPayables.map((p) => {
              const badge = formatDeadlineBadge(p.days_left);
              return (
                <Link
                  key={p.invoice_id}
                  href={`/purchase/${p.po_id}`}
                  className="block"
                >
                  <Card
                    className={`flex items-center justify-between gap-2 hover:border-teal-300 ${
                      p.days_left <= 0
                        ? "border-rose-300 bg-rose-50/30"
                        : "border-amber-300 bg-amber-50/30"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Chip tone="red">Payable Due</Chip>
                        <span className="text-[11px] font-medium text-stone-500">
                          {docPo(p.po_id)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-bold text-stone-900">
                        {p.supplier_name} · {p.invoice_no}
                      </p>
                      <p className="text-xs text-stone-600">
                        Payable {formatRupee(p.payable_amount)} · Deadline{" "}
                        {formatDate(p.due_date)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <Chip tone={badge.tone}>{badge.label}</Chip>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </Section>

      <Section title={`Stock below minimum (${liveLow.length})`}>
        {liveLow.length === 0 ? (
          <Empty
            title="All stock levels are healthy"
            hint="Set minimum thresholds on Paper Reels, Finished Goods, or Loose Materials to get alerts when stock drops below minimum."
            actionHref="/stock"
            actionLabel="Open Stock Ledger"
          />
        ) : (
          <div className="space-y-2">
            {liveLow.map((item) => (
              <Link
                key={`${item.category}-${item.ref_id}`}
                href={item.href}
                className="block"
              >
                <Card className="flex items-center justify-between gap-2 hover:border-teal-300">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Chip tone={CATEGORY_TONE[item.category]}>
                        {CATEGORY_LABEL[item.category]}
                      </Chip>
                    </div>
                    <p className="mt-1 truncate text-sm font-bold text-stone-900">
                      {item.label}
                    </p>
                    <p className="text-xs text-stone-500">{item.detail}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <Chip tone="red">{item.shortfall_label}</Chip>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Section>
    </PhoneShell>
  );
}
