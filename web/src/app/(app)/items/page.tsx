import Link from "next/link";
import { redirect } from "next/navigation";
import { addItemAction } from "@/app/actions";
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
} from "@/components/ui";
import { canViewFull, formatIn, formatRupee } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const query = (sp.q || "").trim().toLowerCase();

  const [me, itemsRes] = await Promise.all([
    getMe(),
    supabase.from("v_fg_stock").select("*").order("code"),
  ]);
  if (!me) redirect("/login");
  const isOwner = canViewFull(me.role);
  const items = itemsRes.data;

  const filtered = (items ?? []).filter((it) => {
    if (!query) return true;
    return (
      it.code.toLowerCase().includes(query) ||
      it.description.toLowerCase().includes(query)
    );
  });

  return (
    <PhoneShell title="Box Items" subtitle="Catalog, recipes & FG stock" backHref="/more" me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      <Fold title="+ Add box item" defaultOpen={(items ?? []).length === 0}>
        <StateForm action={addItemAction}>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Item code">
              <input
                name="code"
                required
                className={`${INPUT_CLASS} uppercase`}
                placeholder="e.g. ALK-100ML"
              />
            </Field>
            <Field label="Ply">
              <select name="ply" defaultValue={5} className={INPUT_CLASS}>
                <option value={3}>3 ply</option>
                <option value={5}>5 ply</option>
                <option value={7}>7 ply</option>
              </select>
            </Field>
          </div>
          <Field label="Description">
            <input
              name="description"
              className={INPUT_CLASS}
              placeholder="e.g. Alkem 100 ml shipper carton"
            />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="L (mm)">
              <input name="length_mm" type="number" step="0.1" min="1" className={INPUT_CLASS} />
            </Field>
            <Field label="W (mm)">
              <input name="width_mm" type="number" step="0.1" min="1" className={INPUT_CLASS} />
            </Field>
            <Field label="H (mm)">
              <input name="height_mm" type="number" step="0.1" min="1" className={INPUT_CLASS} />
            </Field>
          </div>
          <div className={isOwner ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
            {isOwner ? (
              <Field label="Rate (₹/pc)">
                <input
                  name="rate"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  defaultValue={0}
                  className={INPUT_CLASS}
                />
              </Field>
            ) : (
              <input type="hidden" name="rate" value={0} />
            )}
            <Field label="Bundle">
              <input
                name="bundle_size"
                type="number"
                min="1"
                required
                defaultValue={10}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Min FG pcs">
              <input
                name="min_stock_pcs"
                type="number"
                min="0"
                defaultValue={0}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <Submit label="Save item & add recipe" className={BTN_PRIMARY} />
        </StateForm>
      </Fold>

      <form method="get" action="/items" className="flex gap-2">
        <input
          name="q"
          defaultValue={sp.q ?? ""}
          placeholder="Search item code or description…"
          className={INPUT_CLASS}
        />
        <button
          type="submit"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700"
        >
          Find
        </button>
      </form>

      {filtered.length === 0 ? (
        <Empty
          title="No items yet"
          hint="Create your first corrugated box item above, then add its paper recipe layers."
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((it) => (
            <Link key={it.item_id} href={`/items/${it.item_id}`} className="block">
              <Card className="flex items-center justify-between gap-2 hover:border-teal-300">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-stone-900">
                    {it.code} · {it.ply} ply
                  </p>
                  <p className="truncate text-xs text-stone-600">
                    {it.description || "No description"}
                  </p>
                  <p className="truncate text-[11px] text-stone-500">
                    {isOwner ? `${formatRupee(it.rate)}/pc · ` : ""}
                    <HelpTag term="BDL" label="Bundle" /> {formatIn(it.bundle_size)}
                  </p>
                </div>
                <div className="text-right">
                  <Chip tone={it.is_low ? "red" : it.fg_pcs > 0 ? "teal" : "neutral"}>
                    {formatIn(it.fg_pcs)} <HelpTag term="FG" />
                    {it.is_low ? " · Low" : ""}
                  </Chip>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PhoneShell>
  );
}
