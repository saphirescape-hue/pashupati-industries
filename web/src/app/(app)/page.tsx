import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { HelpTag } from "@/components/HelpTag";
import { PhoneShell } from "@/components/Shell";
import { Card, Chip, Empty, Flash, Section, type Tone } from "@/components/ui";
import {
  canViewFull,
  COMPANY,
  docJob,
  formatIn,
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

type SummaryTile = {
  key: string;
  label: ReactNode;
  value: string;
  sub: ReactNode;
  href: string;
  tone: Tone;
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
  const isOwner = canViewFull(me.role);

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
    running_machines: [],
  }) as unknown as TodaySummary;

  const runningMachines = s.running_machines ?? [];

  const tiles: SummaryTile[] = [
    {
      key: "open_lines",
      label: isOwner ? (
        <span className="inline-flex flex-wrap items-center gap-1">
          <HelpTag term="PO" /> lines pending
        </span>
      ) : (
        "Items to dispatch"
      ),
      value: formatIn(s.open_lines),
      sub: `${formatIn(s.pending_pieces)} pcs pending`,
      href: "/orders",
      tone: s.open_lines > 0 ? "teal" : "neutral",
    },
    {
      key: "ready",
      label: "Ready to dispatch",
      value: formatIn(s.ready_lines),
      sub: (
        <span className="inline-flex flex-wrap items-center gap-1">
          {formatIn(s.ready_pieces)} pcs in <HelpTag term="FG" />
        </span>
      ),
      href: "/orders?filter=ready",
      tone: s.ready_lines > 0 ? "green" : "neutral",
    },
    {
      key: "need_jc",
      label: (
        <span className="inline-flex flex-wrap items-center gap-1">
          Need <HelpTag term="JC" />
        </span>
      ),
      value: formatIn(s.need_jc_lines),
      sub: `${formatIn(s.need_jc_pieces)} pcs short`,
      href: "/orders?filter=need_jc",
      tone: s.need_jc_lines > 0 ? "amber" : "neutral",
    },
    {
      key: "running",
      label: "Jobs running",
      value: formatIn(s.running_jobs),
      sub:
        s.waiting_jobs > 0
          ? `${formatIn(s.waiting_jobs)} waiting for RM`
          : "None waiting for RM",
      href: "/jobs",
      tone: s.waiting_jobs > 0 ? "amber" : s.running_jobs > 0 ? "teal" : "neutral",
    },
    {
      key: "low_stock",
      label: "Low stock alerts",
      value: formatIn(s.low_total ?? s.low_papers),
      sub:
        (s.low_total ?? s.low_papers) > 0
          ? `${formatIn(s.low_papers)} RM · ${formatIn(s.low_fg ?? 0)} FG · ${formatIn(
              s.low_loose ?? 0
            )} loose`
          : s.unweighed_papers > 0
          ? `${formatIn(s.unweighed_papers)} RM specs unweighed`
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
      key: "tickets",
      label: "Open tickets",
      value: formatIn(s.open_tickets),
      sub: s.open_tickets > 0 ? "Receipt issues open" : "All clear",
      href: "/tickets",
      tone: s.open_tickets > 0 ? "red" : "neutral",
    },
  ];

  if (isOwner) {
    tiles.push({
      key: "draft_pos",
      label: (
        <span className="inline-flex flex-wrap items-center gap-1">
          Supplier <HelpTag term="PP" label="POs" /> to approve
        </span>
      ),
      value: formatIn(s.draft_pos),
      sub: s.draft_pos > 0 ? "Needs Owner approval" : "None pending",
      href: s.draft_pos > 0 ? "/purchase?filter=draft" : "/purchase",
      tone: s.draft_pos > 0 ? "amber" : "neutral",
    });
  }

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
    <PhoneShell title="Today" subtitle={COMPANY.name} me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      <Section title="Operations summary">
        <div className="grid grid-cols-2 gap-2.5">
          {tiles.map((t) => (
            <Link
              key={t.key}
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
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-stone-900">
                        {m.current_item_code}
                      </span>
                      <Chip tone="teal">{STAGE_LABELS[m.stage]}</Chip>
                    </div>
                    <p className="mt-1 truncate text-xs text-stone-600">
                      <HelpTag term="JC" label={docJob(m.current_job_card_id)} /> · Target{" "}
                      {formatIn(m.job_qty)} pcs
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
