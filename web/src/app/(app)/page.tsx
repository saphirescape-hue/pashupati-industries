import Link from "next/link";
import { PhoneShell } from "@/components/Shell";
import { Card, Chip, Empty, Section, type Tone } from "@/components/ui";
import {
  docJob,
  formatIn,
  formatRupee,
  STAGE_LABELS,
} from "@/lib/format";
import { requireMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function TodayPage() {
  const me = await requireMe();
  const supabase = await db();

  const [
    orderLinesRes,
    jobsRes,
    papersRes,
    ticketsRes,
    posRes,
    machinesRes,
  ] = await Promise.all([
    supabase
      .from("v_order_lines")
      .select("remaining_qty, fg_pcs, need_jc_qty, cancelled")
      .eq("cancelled", false),
    supabase
      .from("v_job_cards")
      .select("id, status")
      .in("status", ["in_production", "awaiting_material"]),
    supabase
      .from("v_reel_stock")
      .select("paper_id, is_low, reels_unweighed, active")
      .eq("active", true),
    supabase.from("tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("v_purchase_orders").select("id, status, payable_amount"),
    supabase
      .from("v_machine_status")
      .select("*")
      .not("current_job_card_id", "is", null)
      .order("machine_id"),
  ]);

  const openLines = (orderLinesRes.data ?? []).filter((l) => l.remaining_qty > 0);
  const pendingPieces = openLines.reduce((sum, l) => sum + l.remaining_qty, 0);

  const readyLines = openLines.filter((l) => l.fg_pcs > 0);
  const readyPieces = readyLines.reduce(
    (sum, l) => sum + Math.min(l.remaining_qty, l.fg_pcs),
    0
  );

  const needJcLines = openLines.filter((l) => l.need_jc_qty > 0);
  const needJcPieces = needJcLines.reduce((sum, l) => sum + l.need_jc_qty, 0);

  const jobs = jobsRes.data ?? [];
  const runningJobsCount = jobs.filter((j) => j.status === "in_production").length;
  const waitingJobsCount = jobs.filter((j) => j.status === "awaiting_material").length;

  const papers = papersRes.data ?? [];
  const lowPaperCount = papers.filter((p) => p.is_low).length;
  const unweighedCount = papers.filter((p) => p.reels_unweighed > 0).length;

  const openTicketsCount = ticketsRes.count ?? 0;

  const pos = posRes.data ?? [];
  const toApproveCount = pos.filter((p) => p.status === "draft").length;
  const totalPayable = pos.reduce((sum, p) => sum + Number(p.payable_amount || 0), 0);

  const runningMachines = machinesRes.data ?? [];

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

  const tiles = [
    {
      label: "PO lines pending",
      value: formatIn(openLines.length),
      sub: `${formatIn(pendingPieces)} pcs to dispatch`,
      href: "/orders",
      tone: openLines.length > 0 ? "teal" : "neutral",
    },
    {
      label: "Ready to dispatch",
      value: formatIn(readyLines.length),
      sub: `${formatIn(readyPieces)} pcs in FG stock`,
      href: "/orders",
      tone: readyLines.length > 0 ? "green" : "neutral",
    },
    {
      label: "Need a job card",
      value: formatIn(needJcLines.length),
      sub: `${formatIn(needJcPieces)} pcs short`,
      href: "/orders",
      tone: needJcLines.length > 0 ? "amber" : "neutral",
    },
    {
      label: "Jobs running",
      value: formatIn(runningJobsCount),
      sub:
        waitingJobsCount > 0
          ? `${formatIn(waitingJobsCount)} waiting for material`
          : "None waiting for paper",
      href: "/jobs",
      tone: waitingJobsCount > 0 ? "amber" : runningJobsCount > 0 ? "teal" : "neutral",
    },
    {
      label: "Paper low",
      value: formatIn(lowPaperCount),
      sub:
        unweighedCount > 0
          ? `${formatIn(unweighedCount)} specs unweighed`
          : "All reels weighed",
      href:
        lowPaperCount > 0
          ? "/stock?tab=reels&filter=low"
          : unweighedCount > 0
          ? "/stock?tab=reels&filter=unweighed"
          : "/stock?tab=reels",
      tone: lowPaperCount > 0 ? "red" : unweighedCount > 0 ? "amber" : "green",
    },
    {
      label: "Open tickets",
      value: formatIn(openTicketsCount),
      sub: openTicketsCount > 0 ? "Supplier issues open" : "All clear",
      href: "/tickets",
      tone: openTicketsCount > 0 ? "red" : "neutral",
    },
    {
      label: "Supplier POs to approve",
      value: formatIn(toApproveCount),
      sub: toApproveCount > 0 ? "Needs Owner approval" : "None pending",
      href: "/purchase",
      tone: toApproveCount > 0 ? "amber" : "neutral",
    },
    {
      label: "Payable",
      value: formatRupee(totalPayable),
      sub: "Invoiced minus paid",
      href: "/purchase",
      tone: totalPayable > 0 ? "blue" : "neutral",
    },
  ] as const;

  return (
    <PhoneShell title="Today" subtitle="Pashupati Industries" me={me}>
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
                        {docJob(m.current_job_card_id!)}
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
