import Link from "next/link";
import { redirect } from "next/navigation";
import { PhoneShell } from "@/components/Shell";
import { Card, Chip, Empty, Flash, Notice, Section, type Tone } from "@/components/ui";
import {
  docJob,
  docPo,
  formatDate,
  formatDeadlineBadge,
  formatIn,
  formatRupee,
  STAGE_LABELS,
  type ProductionStage,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

type TodaySummary = {
  open_lines: number;
  pending_pieces: number;
  ready_lines: number;
  ready_pieces: number;
  need_jc_lines: number;
  need_jc_pieces: number;
  running_jobs: number;
  waiting_jobs: number;
  low_papers: number;
  low_fg: number;
  low_loose: number;
  low_total: number;
  unread_alerts: number;
  unweighed_papers: number;
  open_tickets: number;
  draft_pos: number;
  total_payable: number;
  overdue_payables: number;
  due_soon_payables: number;
  alert_payables: number;
  next_payable_days: number | null;
  payables: Array<{
    invoice_id: number;
    po_id: number;
    supplier_name: string;
    invoice_no: string;
    due_date: string;
    payable_amount: number;
    days_left: number;
    urgency: "overdue" | "due_today" | "due_soon" | "ok";
    is_alert: boolean;
  }>;
  running_machines: Array<{
    machine_id: number;
    name: string;
    stage: ProductionStage;
    current_job_card_id: number;
    current_item_code: string;
    job_qty: number;
    open_counter_start: number | null;
  }>;
};

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const [me, summaryRes] = await Promise.all([
    getMe(),
    supabase.rpc("get_today_summary"),
  ]);

  if (!me) redirect("/login");

  const s = (summaryRes.data ?? {
    open_lines: 0,
    pending_pieces: 0,
    ready_lines: 0,
    ready_pieces: 0,
    need_jc_lines: 0,
    need_jc_pieces: 0,
    running_jobs: 0,
    waiting_jobs: 0,
    low_papers: 0,
    low_fg: 0,
    low_loose: 0,
    low_total: 0,
    unread_alerts: 0,
    unweighed_papers: 0,
    open_tickets: 0,
    draft_pos: 0,
    total_payable: 0,
    overdue_payables: 0,
    due_soon_payables: 0,
    alert_payables: 0,
    next_payable_days: null,
    payables: [],
    running_machines: [],
  }) as unknown as TodaySummary;

  const runningMachines = s.running_machines ?? [];
  const payables = s.payables ?? [];
  const overduePayables = s.overdue_payables ?? 0;
  const dueSoonPayables = s.due_soon_payables ?? 0;
  const alertPayables = s.alert_payables ?? 0;

  const payableSub =
    overduePayables > 0 && dueSoonPayables > 0
      ? `${overduePayables} overdue · ${dueSoonPayables} due soon`
      : overduePayables > 0
      ? `${overduePayables} overdue payment${overduePayables === 1 ? "" : "s"}`
      : dueSoonPayables > 0
      ? `${dueSoonPayables} due within 3 days`
      : s.next_payable_days !== null && s.next_payable_days !== undefined
      ? `Next due in ${s.next_payable_days}d`
      : "Invoiced minus paid";

  const payableTone: Tone =
    overduePayables > 0
      ? "red"
      : dueSoonPayables > 0
      ? "amber"
      : Number(s.total_payable) > 0
      ? "blue"
      : "neutral";

  const tiles = [
    {
      label: "PO lines pending",
      value: formatIn(s.open_lines),
      sub: `${formatIn(s.pending_pieces)} pcs to dispatch`,
      href: "/orders",
      tone: s.open_lines > 0 ? "teal" : "neutral",
    },
    {
      label: "Ready to dispatch",
      value: formatIn(s.ready_lines),
      sub: `${formatIn(s.ready_pieces)} pcs in FG stock`,
      href: "/orders?filter=ready",
      tone: s.ready_lines > 0 ? "green" : "neutral",
    },
    {
      label: "Need a job card",
      value: formatIn(s.need_jc_lines),
      sub: `${formatIn(s.need_jc_pieces)} pcs short`,
      href: "/orders?filter=need_jc",
      tone: s.need_jc_lines > 0 ? "amber" : "neutral",
    },
    {
      label: "Jobs running",
      value: formatIn(s.running_jobs),
      sub:
        s.waiting_jobs > 0
          ? `${formatIn(s.waiting_jobs)} waiting for material`
          : "None waiting for paper",
      href: "/jobs",
      tone: s.waiting_jobs > 0 ? "amber" : s.running_jobs > 0 ? "teal" : "neutral",
    },
    {
      label: "Low stock alerts",
      value: formatIn(s.low_total ?? s.low_papers),
      sub:
        (s.low_total ?? s.low_papers) > 0
          ? `${formatIn(s.low_papers)} reels · ${formatIn(s.low_fg ?? 0)} FG · ${formatIn(
              s.low_loose ?? 0
            )} loose`
          : s.unweighed_papers > 0
          ? `${formatIn(s.unweighed_papers)} specs unweighed`
          : "All stock above min",
      href:
        (s.low_total ?? s.low_papers) > 0
          ? "/alerts"
          : s.unweighed_papers > 0
          ? "/stock?tab=reels&filter=unweighed"
          : "/stock?tab=reels",
      tone:
        (s.low_total ?? s.low_papers) > 0
          ? "red"
          : s.unweighed_papers > 0
          ? "amber"
          : "green",
    },
    {
      label: "Open tickets",
      value: formatIn(s.open_tickets),
      sub: s.open_tickets > 0 ? "Supplier issues open" : "All clear",
      href: "/tickets",
      tone: s.open_tickets > 0 ? "red" : "neutral",
    },
    {
      label: "Supplier POs to approve",
      value: formatIn(s.draft_pos),
      sub: s.draft_pos > 0 ? "Needs Owner approval" : "None pending",
      href: s.draft_pos > 0 ? "/purchase?filter=draft" : "/purchase",
      tone: s.draft_pos > 0 ? "amber" : "neutral",
    },
    {
      label: "Payable",
      value: formatRupee(s.total_payable),
      sub: payableSub,
      href: "/purchase",
      tone: payableTone,
    },
  ] as const;

  const TILE_BORDER: Record<Tone, string> = {
    neutral: "border-[var(--border)]",
    teal: "border-teal-200",
    green: "border-emerald-200",
    amber: "border-amber-300",
    red: "border-rose-300",
    blue: "border-sky-200",
  };

  const TILE_VALUE: Record<Tone, string> = {
    neutral: "text-stone-900",
    teal: "text-teal-900",
    green: "text-emerald-900",
    amber: "text-amber-900",
    red: "text-rose-800",
    blue: "text-sky-900",
  };

  return (
    <PhoneShell title="Today" subtitle="Pashupati Industries" me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      {alertPayables > 0 ? (
        <Notice tone={overduePayables > 0 ? "red" : "amber"}>
          <div className="flex items-center justify-between gap-2">
            <span>
              <strong>
                {overduePayables > 0
                  ? `${overduePayables} payable${overduePayables === 1 ? "" : "s"} overdue`
                  : `${dueSoonPayables} payable${dueSoonPayables === 1 ? "" : "s"} due soon`}
              </strong>
              {overduePayables > 0 && dueSoonPayables > 0
                ? ` · ${dueSoonPayables} due within 3 days`
                : " — payment deadline alert"}
            </span>
            <Link href="/alerts" className="shrink-0 font-bold underline">
              Alerts →
            </Link>
          </div>
        </Notice>
      ) : null}

      <Section title="Operations summary">
        <div className="grid grid-cols-2 gap-2.5">
          {tiles.map((t) => (
            <Link
              key={t.label}
              href={t.href}
              className={`flex min-h-[92px] flex-col justify-between rounded-2xl border ${TILE_BORDER[t.tone]} bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition active:scale-[0.99] hover:border-teal-400`}
            >
              <div className="flex items-start justify-between gap-1">
                <span className="text-xs font-medium leading-tight text-stone-600">
                  {t.label}
                </span>
              </div>
              <div className="mt-2">
                <p className={`text-xl font-bold tracking-tight ${TILE_VALUE[t.tone]}`}>
                  {t.value}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-stone-500">
                  {t.sub}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </Section>

      {payables.length > 0 ? (
        <Section
          title={`Payables & deadlines (${payables.length})`}
          action={
            <Link href="/purchase" className="text-xs font-semibold text-teal-700">
              All POs →
            </Link>
          }
        >
          <div className="space-y-2">
            {payables.map((p) => {
              const badge = formatDeadlineBadge(p.days_left);
              const cardBorder =
                p.days_left <= 0
                  ? "border-rose-300 bg-rose-50/30"
                  : p.days_left <= 3
                  ? "border-amber-300 bg-amber-50/30"
                  : "";
              return (
                <Link key={p.invoice_id} href={`/purchase/${p.po_id}`} className="block">
                  <Card
                    className={`flex items-center justify-between gap-2 hover:border-teal-300 ${cardBorder}`}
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

      <Section
        title="On the machines now"
        action={
          <Link href="/machines" className="text-xs font-semibold text-teal-700">
            All 7 machines
          </Link>
        }
      >
        {runningMachines.length === 0 ? (
          <Empty
            title="No stage running right now"
            hint="Start a stage from any active job card and type counter readings manually."
            actionHref="/jobs"
            actionLabel="Open Jobs"
          />
        ) : (
          <div className="space-y-2">
            {runningMachines.map((m) => (
              <Link
                key={m.machine_id}
                href={`/jobs/${m.current_job_card_id}`}
                className="block"
              >
                <Card className="flex items-center justify-between gap-3 hover:border-teal-300">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-stone-900">
                        {docJob(m.current_job_card_id)}
                      </span>
                      <Chip tone="teal">{STAGE_LABELS[m.stage]}</Chip>
                    </div>
                    <p className="mt-1 truncate text-xs text-stone-600">
                      {m.current_item_code} · Target {formatIn(m.job_qty)} pcs
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {m.name}
                      {m.open_counter_start !== null
                        ? ` · Start reading: ${formatIn(m.open_counter_start)}`
                        : ""}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-teal-700">Open →</span>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Section>
    </PhoneShell>
  );
}
