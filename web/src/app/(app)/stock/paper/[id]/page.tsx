import { notFound, redirect } from "next/navigation";
import {
  recordReelMoveAction,
  updatePaperAlertAction,
  weighUnweighedReelsAction,
} from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { HelpTag } from "@/components/HelpTag";
import { PhoneShell } from "@/components/Shell";
import {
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
} from "@/components/ui";
import {
  canViewFull,
  formatDate,
  formatIn,
  formatKg,
  formatPaperLabel,
  todayIsoDate,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function PaperDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; warn?: string }>;
}) {
  const [{ id }, sp, supabase] = await Promise.all([params, searchParams, db()]);
  const paperId = Number(id);

  const [me, stockRes, movesRes] = await Promise.all([
    getMe(),
    supabase.from("v_reel_stock").select("*").eq("paper_id", paperId).single(),
    supabase
      .from("reel_moves")
      .select("*")
      .eq("paper_id", paperId)
      .order("move_date", { ascending: false })
      .order("id", { ascending: false }),
  ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);

  const stock = stockRes.data;
  if (!stock) notFound();

  const moves = movesRes.data ?? [];
  const label = formatPaperLabel(stock);
  const minParts = [
    stock.low_stock_reels > 0 ? `${formatIn(stock.low_stock_reels)} reels` : null,
    Number(stock.low_stock_kg) > 0 ? formatKg(stock.low_stock_kg) : null,
  ].filter(Boolean);
  const minSummary = minParts.length > 0 ? minParts.join(" / ") : "Disabled";

  return (
    <PhoneShell
      title={label}
      subtitle={`RM · ${formatIn(stock.width_mm)} mm wide · Min ${minSummary}`}
      backHref="/stock?tab=reels"
      me={me}
    >
      <Flash error={sp.error} warn={sp.warn} ok={sp.ok} />

      {stock.is_low ? (
        <Notice tone="red">
          {stock.is_low_reels && stock.is_low_kg ? (
            <>
              Below minimum stock: <strong>{formatIn(stock.reels_balance)} reels</strong>{" "}
              (min {formatIn(stock.low_stock_reels)} reels) and{" "}
              <strong>{formatKg(stock.kg_balance)}</strong> (min{" "}
              {formatKg(stock.low_stock_kg)}).
            </>
          ) : stock.is_low_reels ? (
            <>
              Below minimum reel count:{" "}
              <strong>{formatIn(stock.reels_balance)} reels</strong> available vs
              minimum <strong>{formatIn(stock.low_stock_reels)} reels</strong>.
            </>
          ) : (
            <>
              Below minimum weight: <strong>{formatKg(stock.kg_balance)}</strong>{" "}
              available vs minimum <strong>{formatKg(stock.low_stock_kg)}</strong>.
            </>
          )}
        </Notice>
      ) : null}

      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
            <HelpTag term="RM" />
            <span>Balance</span>
            <HelpTag term="BF" className="text-[11px] font-medium text-stone-500" />
            <HelpTag term="GSM" className="text-[11px] font-medium text-stone-500" />
          </p>
          <div className="flex items-center gap-1.5">
            {stock.is_low ? <Chip tone="red">Low stock</Chip> : null}
            {stock.reels_unweighed > 0 ? (
              <Chip tone="amber">{stock.reels_unweighed} reels unweighed</Chip>
            ) : !stock.is_low ? (
              <Chip tone="green">OK</Chip>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2.5 text-center">
          <div>
            <p className="text-[11px] text-stone-500">In</p>
            <p className="text-xs font-bold text-stone-900">
              {formatIn(stock.reels_in)} reels
            </p>
            <p className="text-[11px] text-stone-500">{formatKg(stock.kg_in)}</p>
          </div>
          <div>
            <p className="text-[11px] text-stone-500">Used</p>
            <p className="text-xs font-bold text-stone-900">
              {formatIn(stock.reels_used)} reels
            </p>
            <p className="text-[11px] text-stone-500">{formatKg(stock.kg_used)}</p>
          </div>
          <div>
            <p className="text-[11px] text-stone-500">Balance</p>
            <p className="text-xs font-bold text-teal-800">
              {formatIn(stock.reels_balance)} reels
            </p>
            <p className="text-[11px] font-semibold text-teal-800">
              {formatKg(stock.kg_balance)}
            </p>
          </div>
        </div>
      </Card>

      {stock.reels_unweighed > 0 ? (
        <Card className="border-amber-300 bg-amber-50/50 space-y-2.5">
          <Notice tone="amber">
            {formatIn(stock.reels_unweighed)} opening/received reels have no weight yet
            and currently count as <strong>0 kg</strong> in job checks.
          </Notice>
          <StateForm action={weighUnweighedReelsAction}>
            <input type="hidden" name="paper_id" value={paperId} />
            <Field label={`Total weight (kg) for ${stock.reels_unweighed} unweighed reels`}>
              <input
                name="total_kg"
                type="number"
                step="0.01"
                min="0.01"
                required
                className={INPUT_CLASS}
                placeholder="e.g. 1200"
              />
            </Field>
            <Submit label="Save total weight" className={BTN_PRIMARY} />
          </StateForm>
        </Card>
      ) : null}

      <Fold title="Record reels in / used" defaultOpen={stock.reels_unweighed === 0}>
        <StateForm action={recordReelMoveAction}>
          <input type="hidden" name="paper_id" value={paperId} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Direction">
              <select name="direction" className={INPUT_CLASS}>
                <option value="in">In (+)</option>
                <option value="used">Used (−)</option>
              </select>
            </Field>
            <Field label="Date">
              <input
                name="move_date"
                type="date"
                required
                defaultValue={todayIsoDate()}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Reels">
              <input
                name="reels"
                type="number"
                min={0}
                defaultValue={1}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Weight (kg)">
              <input
                name="kg"
                type="number"
                step="0.01"
                min={0}
                className={INPUT_CLASS}
                placeholder="Blank = unweighed"
              />
            </Field>
          </div>
          <Field label="Remarks">
            <input
              name="remarks"
              className={INPUT_CLASS}
              placeholder="e.g. Shift 1 issue or supplier reel"
            />
          </Field>
          <Submit label="Save reel movement" className={BTN_PRIMARY} />
        </StateForm>
      </Fold>

      <Fold title={`Minimum stock alert (${minSummary})`}>
        <StateForm action={updatePaperAlertAction}>
          <input type="hidden" name="paper_id" value={paperId} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Minimum reels">
              <input
                name="low_stock_reels"
                type="number"
                min={0}
                step="1"
                required
                defaultValue={stock.low_stock_reels}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Minimum weight (kg)">
              <input
                name="low_stock_kg"
                type="number"
                min={0}
                step="1"
                required
                defaultValue={stock.low_stock_kg}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <p className="text-[11px] text-stone-500">
            Notifies automatically if either reels or kg drops below minimum. Set 0 to
            disable a threshold.
          </p>
          <Submit label="Save minimum stock" className={BTN_SECONDARY} />
        </StateForm>
      </Fold>

      <Section title="Movement history">
        {moves.length === 0 ? (
          <Card>
            <p className="text-xs text-stone-500">No movements yet.</p>
          </Card>
        ) : (
          <Card className="divide-y divide-stone-100 p-0">
            {moves.map((m) => (
              <div key={m.id} className="flex items-center justify-between px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-stone-900">
                    {m.direction === "in" ? "In (+)" : "Used (−)"} ·{" "}
                    {formatIn(m.reels)} reels ·{" "}
                    {m.kg === null ? "Unweighed" : formatKg(m.kg)}
                  </p>
                  <p className="truncate text-[11px] text-stone-500">
                    {formatDate(m.move_date)}
                    {m.remarks
                      ? ` · ${
                          isOwner
                            ? m.remarks
                            : m.remarks.replace(/GRN for PP-\d+/gi, "GRN receipt")
                        }`
                      : ""}
                  </p>
                </div>
                <Chip tone={m.direction === "in" ? "green" : "amber"}>
                  {m.direction === "in" ? "IN" : "USED"}
                </Chip>
              </div>
            ))}
          </Card>
        )}
      </Section>
    </PhoneShell>
  );
}
