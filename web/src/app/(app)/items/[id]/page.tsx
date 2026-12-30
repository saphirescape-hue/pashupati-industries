import { notFound, redirect } from "next/navigation";
import {
  addItemRecipeLayerAction,
  adjustFgStockAction,
  deleteItemRecipeLayerAction,
  updateItemAction,
  updateItemMinStockAction,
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
  FG_REASON_LABELS,
  formatDateTime,
  formatIn,
  formatPaperLabel,
  formatRupee,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function ItemDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [{ id }, sp, supabase] = await Promise.all([params, searchParams, db()]);
  const itemId = Number(id);

  const [me, itemRes, fgRes, recipeRes, papersRes, movesRes] = await Promise.all([
    getMe(),
    supabase.from("items").select("*").eq("id", itemId).single(),
    supabase.from("v_fg_stock").select("*").eq("item_id", itemId).single(),
    supabase
      .from("item_papers")
      .select("*")
      .eq("item_id", itemId)
      .order("layer"),
    supabase
      .from("papers")
      .select("*")
      .eq("active", true)
      .order("bf")
      .order("gsm")
      .order("width_inch"),
    supabase
      .from("fg_moves")
      .select("*")
      .eq("item_id", itemId)
      .order("id", { ascending: false })
      .limit(15),
  ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);

  const item = itemRes.data;
  if (!item) notFound();

  const fg = fgRes.data;
  const recipe = recipeRes.data ?? [];
  const papers = papersRes.data ?? [];
  const moves = movesRes.data ?? [];
  const paperMap = new Map(papers.map((p) => [p.id, p]));

  return (
    <PhoneShell
      title={item.code}
      subtitle={
        isOwner
          ? `${item.ply} ply · ${formatRupee(item.rate)}/pc · Bundle ${item.bundle_size}`
          : `${item.ply} ply · Bundle ${item.bundle_size} pcs`
      }
      backHref="/items"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      {fg?.is_low ? (
        <Notice tone="red">
          Below minimum FG stock: <strong>{formatIn(fg.fg_pcs)} pcs</strong> available
          vs minimum <strong>{formatIn(fg.min_stock_pcs)} pcs</strong>.
        </Notice>
      ) : null}

      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-stone-900">
              {item.description || item.code}
            </p>
            <p className="text-xs text-stone-500">
              {item.length_mm || item.width_mm || item.height_mm
                ? `${item.length_mm ?? "—"} × ${item.width_mm ?? "—"} × ${
                    item.height_mm ?? "—"
                  } mm`
                : "Dimensions not set"}
              {item.min_stock_pcs > 0
                ? ` · Min ${formatIn(item.min_stock_pcs)} pcs`
                : ""}
            </p>
          </div>
          <Chip tone={fg?.is_low ? "red" : (fg?.fg_pcs ?? 0) > 0 ? "teal" : "neutral"}>
            {formatIn(fg?.fg_pcs ?? 0)} pcs ({formatIn(fg?.fg_bundles ?? 0)} bdl)
          </Chip>
        </div>
      </Card>

      <Section
        title={
          <>
            <HelpTag term="RM" />
            <span>— Paper recipe ({recipe.length} layers)</span>
          </>
        }
      >
        <Card className="space-y-3">
          {recipe.length === 0 ? (
            <Notice tone="amber">
              No recipe layers yet. Add each paper layer and kg needed per 1,000 boxes
              so job cards can compute paper shortages.
            </Notice>
          ) : (
            <div className="divide-y divide-stone-100">
              {recipe.map((r) => {
                const paper = paperMap.get(r.paper_id);
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-stone-500">
                        Layer {r.layer}
                      </p>
                      <p className="text-sm font-semibold text-stone-900">
                        {paper ? formatPaperLabel(paper) : `Paper #${r.paper_id}`}
                      </p>
                      <p className="text-xs text-stone-600">
                        {formatIn(r.kg_per_1000)} kg per 1,000 boxes
                      </p>
                    </div>
                    <form action={deleteItemRecipeLayerAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="item_id" value={item.id} />
                      <button
                        type="submit"
                        className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          )}

          <Fold title="+ Add recipe layer" defaultOpen={recipe.length === 0}>
            <StateForm action={addItemRecipeLayerAction}>
              <input type="hidden" name="item_id" value={item.id} />
              <div className="grid grid-cols-2 gap-2">
                <Field label="Layer #">
                  <input
                    name="layer"
                    type="number"
                    min={1}
                    required
                    defaultValue={recipe.length + 1}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="kg per 1,000 boxes">
                  <input
                    name="kg_per_1000"
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    className={INPUT_CLASS}
                    placeholder="e.g. 240"
                  />
                </Field>
              </div>
              <Field label="Paper spec">
                <select name="paper_id" required className={INPUT_CLASS}>
                  {papers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {formatPaperLabel(p)}
                    </option>
                  ))}
                </select>
              </Field>
              <Submit label="Add layer" className={BTN_PRIMARY} />
            </StateForm>
          </Fold>
        </Card>
      </Section>

      <Fold title="Finished-goods stock adjustment">
        <StateForm action={adjustFgStockAction}>
          <input type="hidden" name="item_id" value={item.id} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Reason">
              <select name="reason" defaultValue="adjustment" className={INPUT_CLASS}>
                <option value="opening">Opening stock</option>
                <option value="adjustment">Correction (+ / −)</option>
              </select>
            </Field>
            <Field label="Pieces (+ or −)">
              <input
                name="qty"
                type="number"
                step={1}
                required
                className={INPUT_CLASS}
                placeholder="e.g. 200 or -50"
              />
            </Field>
          </div>
          <Field label="Remarks">
            <input
              name="remarks"
              required
              className={INPUT_CLASS}
              placeholder="Reason for opening stock or correction"
            />
          </Field>
          <Submit label="Apply stock adjustment" className={BTN_PRIMARY} />
        </StateForm>
      </Fold>

      <Fold title={`Minimum FG stock alert (${formatIn(item.min_stock_pcs)} pcs)`}>
        <StateForm action={updateItemMinStockAction}>
          <input type="hidden" name="item_id" value={item.id} />
          <Field
            label="Notify when finished goods fall below (pcs)"
            hint="Set 0 to disable low-stock notifications for this box item."
          >
            <input
              name="min_stock_pcs"
              type="number"
              min={0}
              step={1}
              required
              defaultValue={item.min_stock_pcs}
              className={INPUT_CLASS}
            />
          </Field>
          <Submit label="Save minimum stock" className={BTN_SECONDARY} />
        </StateForm>
      </Fold>

      <Fold title="Edit item details">
        <StateForm action={updateItemAction}>
          <input type="hidden" name="id" value={item.id} />
          <Field label="Description">
            <input
              name="description"
              defaultValue={item.description}
              className={INPUT_CLASS}
            />
          </Field>
          <div className={isOwner ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
            <Field label="Ply">
              <input
                name="ply"
                type="number"
                min={1}
                defaultValue={item.ply}
                className={INPUT_CLASS}
              />
            </Field>
            {isOwner ? (
              <Field label="Rate (₹)">
                <input
                  name="rate"
                  type="number"
                  step="0.01"
                  min={0}
                  defaultValue={item.rate}
                  className={INPUT_CLASS}
                />
              </Field>
            ) : (
              <input type="hidden" name="rate" value={item.rate} />
            )}
            <Field label="Bundle size">
              <input
                name="bundle_size"
                type="number"
                min={1}
                defaultValue={item.bundle_size}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="L (mm)">
              <input
                name="length_mm"
                type="number"
                step="0.1"
                defaultValue={item.length_mm ?? ""}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="W (mm)">
              <input
                name="width_mm"
                type="number"
                step="0.1"
                defaultValue={item.width_mm ?? ""}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="H (mm)">
              <input
                name="height_mm"
                type="number"
                step="0.1"
                defaultValue={item.height_mm ?? ""}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <Field label="Minimum FG stock (pcs)">
            <input
              name="min_stock_pcs"
              type="number"
              min={0}
              defaultValue={item.min_stock_pcs}
              className={INPUT_CLASS}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm font-medium text-stone-700">
            <input type="checkbox" name="active" defaultChecked={item.active} />
            Active item
          </label>
          <Submit label="Save item" className={BTN_SECONDARY} />
        </StateForm>
      </Fold>

      {moves.length > 0 ? (
        <Fold title={`Finished-goods ledger (${moves.length})`}>
          <div className="divide-y divide-stone-100">
            {moves.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="text-xs font-bold text-stone-900">
                    {FG_REASON_LABELS[m.reason]}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {formatDateTime(m.created_at)}
                    {m.remarks ? ` · ${m.remarks}` : ""}
                  </p>
                </div>
                <Chip tone={m.qty > 0 ? "green" : "amber"}>
                  {m.qty > 0 ? `+${formatIn(m.qty)}` : formatIn(m.qty)}
                </Chip>
              </div>
            ))}
          </div>
        </Fold>
      ) : null}
    </PhoneShell>
  );
}
