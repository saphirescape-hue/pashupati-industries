import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  cancelJobAction,
  finishJobAction,
  issueRecipePaperAction,
  orderShortPaperAction,
  startJobAction,
  startStageAction,
} from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { EndStageForm } from "@/components/EndStageForm";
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
  canViewFull,
  docJob,
  docPo,
  formatDateTime,
  formatIn,
  formatKg,
  formatPaperLabel,
  JOB_STATUS_LABELS,
  PO_STATUS_LABELS,
  STAGE_COUNTER_HINTS,
  STAGE_LABELS,
  type JobStatus,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

const STATUS_TONE: Record<JobStatus, Tone> = {
  draft: "neutral",
  awaiting_material: "amber",
  in_production: "teal",
  done: "green",
  cancelled: "red",
};

export default async function JobDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; warn?: string }>;
}) {
  const [{ id }, sp, supabase] = await Promise.all([params, searchParams, db()]);
  const jobId = Number(id);

  const [me, jobRes, matRes, stagesRes, logsRes, suppliersRes, linkedPosRes] =
    await Promise.all([
      getMe(),
      supabase.from("v_job_cards").select("*").eq("id", jobId).single(),
      supabase
        .from("v_job_material_check")
        .select("*")
        .eq("job_card_id", jobId)
        .order("layer"),
      supabase
        .from("v_job_stages")
        .select("*")
        .eq("job_card_id", jobId)
        .order("stage_order"),
      supabase
        .from("job_stage_logs")
        .select("*")
        .eq("job_card_id", jobId)
        .order("id", { ascending: false }),
      supabase
        .from("suppliers")
        .select("id, name")
        .eq("active", true)
        .order("name"),
      supabase
        .from("v_purchase_orders")
        .select("id, po_number, supplier_name, status")
        .eq("job_card_id", jobId)
        .order("id", { ascending: false }),
    ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);

  const job = jobRes.data;
  if (!job) notFound();

  const materials = matRes.data ?? [];
  const stages = stagesRes.data ?? [];
  const logs = logsRes.data ?? [];
  const suppliers = suppliersRes.data ?? [];
  const linkedPos = linkedPosRes.data ?? [];
  const completedStagesCount = stages.filter((s) => s.stage_state === "completed").length;
  const runningStagesCount = stages.filter((s) => s.stage_state === "running").length;

  const shortLayers = materials.filter((m) => Number(m.kg_short) > 0);
  const bundlingStage = stages.find((s) => s.stage === "bundling");
  const defaultFinishQty =
    bundlingStage && bundlingStage.good_total > 0 ? bundlingStage.good_total : job.qty;

  return (
    <PhoneShell
      title={docJob(job.id)}
      subtitle={`${job.item_code} · ${formatIn(job.qty)} pcs`}
      backHref="/jobs"
      me={me}
    >
      <Flash error={sp.error} warn={sp.warn} ok={sp.ok} />

      <Card className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <Link
              href={`/items/${job.item_id}`}
              className="text-base font-bold text-teal-800 underline"
            >
              {job.item_code}
            </Link>
            <p className="text-xs text-stone-500">
              {job.item_description || "Corrugated box"} ·{" "}
              <HelpTag term="BDL" label="Bundle" /> {formatIn(job.bundle_size)}
            </p>
            {isOwner ? (
              <p className="mt-0.5 text-xs text-stone-600">
                {job.po_no && job.order_id ? (
                  <Link
                    href={`/orders/${job.order_id}`}
                    className="font-semibold text-teal-700 underline"
                  >
                    Customer PO {job.po_no} ({job.customer_name})
                  </Link>
                ) : job.po_no ? (
                  `Customer PO ${job.po_no} (${job.customer_name})`
                ) : (
                  "Make for stock"
                )}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-stone-500">
                {job.order_line_id ? "Order production" : "Make for stock"}
              </p>
            )}
          </div>
          <Chip tone={STATUS_TONE[job.status]}>{JOB_STATUS_LABELS[job.status]}</Chip>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2.5 text-center">
          <div>
            <p className="text-[11px] text-stone-500">Target qty</p>
            <p className="text-sm font-bold text-stone-900">{formatIn(job.qty)}</p>
          </div>
          <div>
            <p className="text-[11px] text-stone-500">
              <HelpTag term="RM" label="RM issued" />
            </p>
            <p className="text-sm font-bold text-stone-900">
              {formatKg(job.paper_issued_kg)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-stone-500">
              <HelpTag term="FG" label="Finished FG" />
            </p>
            <p className="text-sm font-bold text-stone-900">
              {formatIn(job.produced_qty)}
            </p>
          </div>
        </div>

        {job.status === "draft" || job.status === "awaiting_material" ? (
          <div className="space-y-2 pt-1">
            <form action={startJobAction}>
              <input type="hidden" name="job_id" value={job.id} />
              <Submit
                label={
                  job.status === "awaiting_material"
                    ? "Re-check paper & start production"
                    : "Start production"
                }
                className={BTN_PRIMARY}
              />
            </form>

            {logs.length === 0 && Number(job.paper_issued_kg) === 0 ? (
              <form action={cancelJobAction}>
                <input type="hidden" name="job_id" value={job.id} />
                <Submit
                  label="Cancel job card"
                  confirmText={`Cancel ${docJob(job.id)}?`}
                  className={BTN_DANGER}
                />
              </form>
            ) : null}
          </div>
        ) : null}

        {job.status === "in_production" ? (
          <div className="pt-1">
            {Number(job.paper_issued_kg) > 0 ? (
              <Notice tone="green">
                Recipe paper issued ({formatKg(job.paper_issued_kg)}). Record any
                extra reels on the Stock screen.
              </Notice>
            ) : materials.length > 0 ? (
              <form action={issueRecipePaperAction}>
                <input type="hidden" name="job_id" value={job.id} />
                <Submit
                  label="Issue paper as per recipe"
                  confirmText="Deduct full recipe paper kg from reel stock now?"
                  className={BTN_SECONDARY}
                />
              </form>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Section
        title={
          <>
            <HelpTag term="RM" />
            <span>— Raw Material Paper Check</span>
          </>
        }
      >
        {materials.length === 0 ? (
          <Notice tone="neutral">
            This item has no paper recipe yet — paper check reports 0 shortfall.{" "}
            <Link href={`/items/${job.item_id}`} className="font-bold underline">
              Add recipe layers
            </Link>
          </Notice>
        ) : (
          <Card className="space-y-2.5">
            {materials.map((m) => (
              <div
                key={m.layer}
                className="flex items-start justify-between gap-2 border-b border-stone-100 pb-2 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-500">
                    Layer {m.layer} · {formatIn(m.kg_per_1000)} kg / 1,000 boxes
                  </p>
                  <Link
                    href={`/stock/paper/${m.paper_id}`}
                    className="text-sm font-semibold text-teal-800 underline"
                  >
                    {formatPaperLabel({
                      bf: m.bf,
                      gsm: m.gsm,
                      width_inch: m.width_inch,
                      colour: m.colour,
                    })}
                  </Link>
                  <p className="text-xs text-stone-500">
                    Need {formatKg(m.kg_required)} · Available{" "}
                    {formatKg(m.kg_available)}
                  </p>
                </div>
                {Number(m.kg_short) > 0 ? (
                  <Chip tone="red">Short {formatKg(m.kg_short)}</Chip>
                ) : (
                  <Chip tone="green">OK</Chip>
                )}
              </div>
            ))}

            {isOwner && linkedPos.length > 0 ? (
              <div className="space-y-1.5 border-t border-stone-200 pt-2.5">
                <p className="text-xs font-semibold text-stone-500">
                  Linked supplier <HelpTag term="PP" label="PO(s)" />
                </p>
                {linkedPos.map((lpo) => (
                  <Link
                    key={lpo.id}
                    href={`/purchase/${lpo.id}`}
                    className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                  >
                    <span>
                      {docPo(lpo.id, lpo.po_number)} · {lpo.supplier_name}
                    </span>
                    <Chip tone="amber">{PO_STATUS_LABELS[lpo.status]}</Chip>
                  </Link>
                ))}
              </div>
            ) : null}

            {isOwner &&
            shortLayers.length > 0 &&
            job.status !== "done" &&
            job.status !== "cancelled" ? (
              <div className="border-t border-stone-200 pt-2.5">
                {suppliers.length === 0 ? (
                  <Notice tone="amber">
                    Paper is short.{" "}
                    <Link href="/suppliers" className="font-bold underline">
                      Add a supplier
                    </Link>{" "}
                    to draft a supplier PO in one tap.
                  </Notice>
                ) : (
                  <StateForm action={orderShortPaperAction}>
                    <input type="hidden" name="job_id" value={job.id} />
                    <Field label="Order short paper from supplier">
                      <select name="supplier_id" required className={INPUT_CLASS}>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Submit label="Order short paper (draft PO)" className={BTN_PRIMARY} />
                  </StateForm>
                )}
              </div>
            ) : null}
          </Card>
        )}
      </Section>

      <Section
        title="7 Production stages"
        action={
          <span className="text-[11px] font-semibold text-stone-500">
            {completedStagesCount}/7 done
            {runningStagesCount > 0 ? ` · ${runningStagesCount} live` : ""}
          </span>
        }
      >
        <div className="space-y-2.5">
          {stages.map((s) => {
            const isRunning = s.stage_state === "running";
            return (
              <Card
                key={s.stage}
                className={`space-y-2.5 ${isRunning ? "border-teal-500 ring-1 ring-teal-500/20" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-stone-900">
                      {s.stage_order}. {STAGE_LABELS[s.stage]}
                    </p>
                    <p className="text-xs text-stone-500">
                      {s.machine_name}
                      {s.has_counter
                        ? ` · ${
                            STAGE_COUNTER_HINTS[s.stage] ||
                            `Counter (${formatIn(s.pcs_per_pulse)} pcs/count)`
                          }`
                        : " · Manual count"}
                    </p>
                  </div>
                  {isRunning ? (
                    <Chip tone="teal">Running</Chip>
                  ) : s.runs_count > 0 ? (
                    <Chip tone="green">{s.runs_count} run(s)</Chip>
                  ) : (
                    <Chip tone="neutral">Not started</Chip>
                  )}
                </div>

                {s.runs_count > 0 ? (
                  <p className="text-xs font-medium text-stone-700">
                    Total Good: {formatIn(s.good_total)} · Rejected:{" "}
                    {formatIn(s.reject_total)}
                  </p>
                ) : null}

                {isRunning && s.open_log_id ? (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-2.5 space-y-2">
                    <p className="text-xs font-semibold text-teal-900">
                      Started {formatDateTime(s.open_started_at)}
                      {s.open_counter_start !== null
                        ? ` · Start reading: ${formatIn(s.open_counter_start)}`
                        : ""}
                    </p>
                    <EndStageForm
                      jobId={job.id}
                      logId={s.open_log_id}
                      hasCounter={s.has_counter}
                      pcsPerPulse={s.pcs_per_pulse}
                      counterStart={s.open_counter_start}
                    />
                  </div>
                ) : job.status === "in_production" ? (
                  <StateForm action={startStageAction} className="space-y-2">
                    <input type="hidden" name="job_id" value={job.id} />
                    <input type="hidden" name="stage" value={s.stage} />
                    {s.has_counter ? (
                      <Field label="Start counter reading (optional)">
                        <input
                          name="counter_start"
                          type="number"
                          min={0}
                          step={1}
                          className={INPUT_CLASS}
                          placeholder="Type counter display reading"
                        />
                      </Field>
                    ) : null}
                    <Submit
                      label={`Start ${STAGE_LABELS[s.stage]}`}
                      className={BTN_SECONDARY}
                    />
                  </StateForm>
                ) : null}
              </Card>
            );
          })}
        </div>
      </Section>

      {job.status === "in_production" ? (
        <Section title="Finish job card">
          <Card>
            {job.has_open_stage ? (
              <Notice tone="amber">
                A stage is still running. End the open stage before finishing{" "}
                {docJob(job.id)}.
              </Notice>
            ) : (
              <StateForm action={finishJobAction}>
                <input type="hidden" name="job_id" value={job.id} />
                <Field
                  label="Good pieces produced (added to Finished Goods)"
                  hint={`Job target: ${formatIn(job.qty)} pcs`}
                >
                  <input
                    name="good_qty"
                    type="number"
                    min={1}
                    step={1}
                    required
                    defaultValue={defaultFinishQty}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Submit
                  label="Finish job & move to Finished Goods"
                  confirmText={`Complete ${docJob(job.id)} and add boxes to Finished Goods stock?`}
                  className={BTN_PRIMARY}
                />
              </StateForm>
            )}
          </Card>
        </Section>
      ) : null}

      {logs.length > 0 ? (
        <Fold title={`Stage run log (${logs.length})`}>
          <div className="divide-y divide-stone-100">
            {logs.map((l) => (
              <div key={l.id} className="py-2 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between text-xs font-semibold text-stone-900">
                  <span>{STAGE_LABELS[l.stage]}</span>
                  <span>
                    {l.ended_at
                      ? `${formatIn(l.good_qty)} good · ${formatIn(l.reject_qty)} rej`
                      : "Running"}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  {formatDateTime(l.started_at)}
                  {l.counter_start !== null || l.counter_end !== null
                    ? ` · Counter: ${l.counter_start ?? "—"} → ${l.counter_end ?? "—"}`
                    : ""}
                </p>
              </div>
            ))}
          </div>
        </Fold>
      ) : null}
    </PhoneShell>
  );
}
