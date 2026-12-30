import Link from "next/link";
import { redirect } from "next/navigation";
import { updateMachinePulseAction } from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_SECONDARY,
  Card,
  Chip,
  Field,
  Flash,
  INPUT_CLASS,
  Notice,
} from "@/components/ui";
import { canApprove, docJob, formatIn, STAGE_COUNTER_HINTS, STAGE_LABELS } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function MachinesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const [me, machinesRes] = await Promise.all([
    getMe(),
    supabase.from("v_machine_status").select("*").order("machine_id"),
  ]);
  if (!me) redirect("/login");
  const isOwner = canApprove(me.role);
  const machines = machinesRes.data;

  return (
    <PhoneShell
      title="Machines & Counters"
      subtitle="Typed manual counter settings"
      backHref="/more"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      <Notice tone="teal">
        Prototype mode uses <strong>typed counter readings</strong> on job stages
        (no ESP32 hardware required). Counter multipliers below still calculate{" "}
        <code>(End − Start) × Pieces per count − Rejected</code>.
      </Notice>

      {!isOwner ? (
        <Notice tone="amber">
          Switch to <strong>Owner</strong> in the top bar to change pieces-per-count
          multipliers.
        </Notice>
      ) : null}

      <div className="space-y-2.5">
        {(machines ?? []).map((m) => (
          <Card key={m.machine_id} className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-stone-900">{m.name}</p>
                <p className="text-xs text-stone-500">
                  Stage: {STAGE_LABELS[m.stage]}
                </p>
                {STAGE_COUNTER_HINTS[m.stage] ? (
                  <p className="text-[11px] font-medium text-teal-800">
                    {STAGE_COUNTER_HINTS[m.stage]}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-col items-end gap-1">
                {m.has_counter ? (
                  <Chip tone="teal">Has counter</Chip>
                ) : (
                  <Chip tone="neutral">No counter</Chip>
                )}
                {m.current_job_card_id ? (
                  <Link
                    href={`/jobs/${m.current_job_card_id}`}
                    className="text-xs font-bold text-teal-700 underline"
                  >
                    Running {docJob(m.current_job_card_id)} ({m.current_item_code})
                  </Link>
                ) : (
                  <span className="text-[11px] text-stone-400">Idle</span>
                )}
              </div>
            </div>

            {m.has_counter ? (
              <StateForm action={updateMachinePulseAction}>
                <input type="hidden" name="machine_id" value={m.machine_id} />
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Field
                      label="Pieces per count"
                      hint={`Currently ${formatIn(m.pcs_per_pulse)} pcs/count`}
                    >
                      <input
                        name="pcs_per_pulse"
                        type="number"
                        min={1}
                        required
                        defaultValue={m.pcs_per_pulse}
                        disabled={!isOwner}
                        className={INPUT_CLASS}
                      />
                    </Field>
                  </div>
                  <div className="w-28 pb-5">
                    <Submit
                      label="Save"
                      disabled={!isOwner}
                      className={BTN_SECONDARY}
                    />
                  </div>
                </div>
              </StateForm>
            ) : null}
          </Card>
        ))}
      </div>
    </PhoneShell>
  );
}
