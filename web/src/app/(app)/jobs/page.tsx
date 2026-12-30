import Link from "next/link";
import { redirect } from "next/navigation";
import { createStockJobAction } from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { HelpTag } from "@/components/HelpTag";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_PRIMARY,
  Card,
  Chip,
  Empty,
  Field,
  Flash,
  Fold,
  INPUT_CLASS,
  Notice,
  type Tone,
} from "@/components/ui";
import {
  canViewFull,
  docJob,
  formatIn,
  formatKg,
  JOB_STATUS_LABELS,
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

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; ok?: string; error?: string }>;
}) {
  const supabase = await db();
  const [me, sp, jobsRes, itemsRes] = await Promise.all([
    getMe(),
    searchParams,
    supabase.from("v_job_cards").select("*").order("id", { ascending: false }),
    supabase
      .from("items")
      .select("id, code, description")
      .eq("active", true)
      .order("code"),
  ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);
  const filter = sp.filter || "active";

  const allJobs = jobsRes.data ?? [];
  const items = itemsRes.data ?? [];

  const filtered = allJobs.filter((j) => {
    if (filter === "done") return j.status === "done";
    if (filter === "all") return true;
    return j.status === "draft" || j.status === "awaiting_material" || j.status === "in_production";
  });

  return (
    <PhoneShell title="Job Cards" subtitle="Manufacturing & 7 stages" me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      <Fold title="+ Make job card for stock">
        {items.length === 0 ? (
          <Notice tone="amber">
            Add at least one box item under{" "}
            <Link href="/items" className="font-bold underline">
              More → Items
            </Link>{" "}
            first.
          </Notice>
        ) : (
          <StateForm action={createStockJobAction}>
            <Field label="Box item">
              <select name="item_id" required className={INPUT_CLASS}>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.code} {i.description ? `— ${i.description}` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Quantity (pieces)">
              <input
                name="qty"
                type="number"
                min={1}
                required
                className={INPUT_CLASS}
                placeholder="e.g. 500"
              />
            </Field>
            <Submit label="Create stock job card" className={BTN_PRIMARY} />
          </StateForm>
        )}
      </Fold>

      <div className="flex gap-2">
        {[
          {
            key: "active",
            label: `Active (${
              allJobs.filter(
                (j) =>
                  j.status === "draft" ||
                  j.status === "awaiting_material" ||
                  j.status === "in_production"
              ).length
            })`,
          },
          {
            key: "done",
            label: `Done (${allJobs.filter((j) => j.status === "done").length})`,
          },
          { key: "all", label: `All (${allJobs.length})` },
        ].map((t) => (
          <Link
            key={t.key}
            href={`/jobs?filter=${t.key}`}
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
          title="No job cards in this view"
          hint="Create a job card from any open order item or make one for stock above."
          actionHref="/orders"
          actionLabel="Go to Orders"
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((j) => (
            <Link key={j.id} href={`/jobs/${j.id}`} className="block">
              <Card className="space-y-1.5 hover:border-teal-300">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1 text-sm font-bold text-stone-900">
                      <span>{j.item_code}</span>
                      <span>·</span>
                      <HelpTag term="JC" label={docJob(j.id)} />
                    </p>
                    <p className="truncate text-xs text-stone-600">
                      {j.item_description || "Corrugated box"}
                    </p>
                    {isOwner ? (
                      <p className="truncate text-[11px] text-stone-500">
                        {j.po_no
                          ? `PO ${j.po_no} · ${j.customer_name}`
                          : "Make for stock"}
                      </p>
                    ) : null}
                  </div>
                  <Chip tone={STATUS_TONE[j.status]}>
                    {JOB_STATUS_LABELS[j.status]}
                  </Chip>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-stone-600">
                  <span className="font-semibold text-stone-900">
                    Qty {formatIn(j.qty)} pcs
                  </span>
                  <span>
                    · <HelpTag term="RM" /> issued {formatKg(j.paper_issued_kg)}
                  </span>
                  {j.has_open_stage ? <Chip tone="blue">Stage running</Chip> : null}
                  {j.short_layers_count > 0 && j.status !== "done" && j.status !== "cancelled" ? (
                    <Chip tone="amber">{j.short_layers_count} RM short</Chip>
                  ) : null}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PhoneShell>
  );
}
