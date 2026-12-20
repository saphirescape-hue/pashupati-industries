import Link from "next/link";
import { redirect } from "next/navigation";
import {
  addLooseMaterialAction,
  addPaperAction,
  recordLooseMoveAction,
} from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  Chip,
  Empty,
  Field,
  Flash,
  Fold,
  INPUT_CLASS,
} from "@/components/ui";
import {
  formatIn,
  formatKg,
  formatPaperLabel,
  todayIsoDate,
} from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    filter?: string;
    q?: string;
    ok?: string;
    error?: string;
  }>;
}) {
  const sp = await searchParams;
  const tab = sp.tab === "finished" || sp.tab === "loose" ? sp.tab : "reels";
  const filter = sp.filter || "all";
  const query = (sp.q || "").trim().toLowerCase();

  const supabase = await db();

  const [
    me,
    reelsDataRes,
    reelsCountRes,
    fgDataRes,
    fgCountRes,
    looseDataRes,
    looseCountRes,
  ] = await Promise.all([
    getMe(),
    tab === "reels"
      ? supabase
          .from("v_reel_stock")
          .select("*")
          .eq("active", true)
          .order("bf")
          .order("gsm")
          .order("width_inch")
      : Promise.resolve({ data: null }),
    tab === "reels"
      ? Promise.resolve({ count: null })
      : supabase
          .from("papers")
          .select("id", { count: "exact", head: true })
          .eq("active", true),
    tab === "finished"
      ? supabase.from("v_fg_stock").select("*").eq("active", true).order("code")
      : Promise.resolve({ data: null }),
    tab === "finished"
      ? Promise.resolve({ count: null })
      : supabase
          .from("items")
          .select("id", { count: "exact", head: true })
          .eq("active", true),
    tab === "loose"
      ? supabase.from("v_loose_stock").select("*").eq("active", true).order("name")
      : Promise.resolve({ data: null }),
    tab === "loose"
      ? Promise.resolve({ count: null })
      : supabase
          .from("loose_materials")
          .select("id", { count: "exact", head: true })
          .eq("active", true),
  ]);

  if (!me) redirect("/login");

  const allReels = reelsDataRes.data ?? [];
  const fgItems = fgDataRes.data ?? [];
  const looseItems = looseDataRes.data ?? [];

  const reelsCount = tab === "reels" ? allReels.length : reelsCountRes.count ?? 0;
  const fgCount = tab === "finished" ? fgItems.length : fgCountRes.count ?? 0;
  const looseCount = tab === "loose" ? looseItems.length : looseCountRes.count ?? 0;

  const filteredReels = allReels.filter((r) => {
    if (filter === "low" && !r.is_low) return false;
    if (filter === "unweighed" && r.reels_unweighed === 0) return false;
    if (query) {
      const label = formatPaperLabel(r).toLowerCase();
      if (!label.includes(query)) return false;
    }
    return true;
  });

  return (
    <PhoneShell title="Stock Ledger" subtitle="Reels · Finished · Loose" me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border)] bg-white p-1">
        {[
          { key: "reels", label: `Reels (${reelsCount})` },
          { key: "finished", label: `Finished (${fgCount})` },
          { key: "loose", label: `Loose (${looseCount})` },
        ].map((t) => (
          <Link
            key={t.key}
            href={`/stock?tab=${t.key}`}
            className={`rounded-xl py-2 text-center text-xs font-semibold transition ${
              tab === t.key
                ? "bg-[var(--accent)] text-white"
                : "text-stone-600 hover:bg-stone-50"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "reels" ? (
        <div className="space-y-3">
          <Fold title="+ Add paper spec">
            <StateForm action={addPaperAction}>
              <div className="grid grid-cols-3 gap-2">
                <Field label="BF">
                  <input
                    name="bf"
                    type="number"
                    min={1}
                    required
                    defaultValue={18}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="GSM">
                  <input
                    name="gsm"
                    type="number"
                    min={1}
                    required
                    defaultValue={120}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="Width (in)">
                  <input
                    name="width_inch"
                    type="number"
                    step="0.5"
                    min={1}
                    required
                    className={INPUT_CLASS}
                    placeholder="42"
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Colour">
                  <input
                    name="colour"
                    defaultValue="Kraft"
                    required
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="Low alert (kg)">
                  <input
                    name="low_stock_kg"
                    type="number"
                    min={0}
                    defaultValue={500}
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>
              <Submit label="Add paper spec" className={BTN_PRIMARY} />
            </StateForm>
          </Fold>

          <form method="get" action="/stock" className="flex gap-2">
            <input type="hidden" name="tab" value="reels" />
            <input type="hidden" name="filter" value={filter} />
            <input
              name="q"
              defaultValue={sp.q ?? ""}
              placeholder="Search BF, GSM, width…"
              className={INPUT_CLASS}
            />
            <button type="submit" className={`${BTN_SECONDARY} !w-auto px-4`}>
              Filter
            </button>
          </form>

          <div className="flex gap-2">
            {[
              { key: "all", label: `All (${allReels.length})` },
              {
                key: "unweighed",
                label: `Unweighed (${allReels.filter((r) => r.reels_unweighed > 0).length})`,
              },
              {
                key: "low",
                label: `Low (${allReels.filter((r) => r.is_low).length})`,
              },
            ].map((f) => (
              <Link
                key={f.key}
                href={`/stock?tab=reels&filter=${f.key}${
                  sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""
                }`}
                className={`flex-1 rounded-xl border py-1.5 text-center text-[11px] font-semibold ${
                  filter === f.key
                    ? "border-teal-600 bg-teal-50 text-teal-900"
                    : "border-stone-200 bg-white text-stone-600"
                }`}
              >
                {f.label}
              </Link>
            ))}
          </div>

          {filteredReels.length === 0 ? (
            <Empty title="No matching paper specs" />
          ) : (
            <div className="space-y-2">
              {filteredReels.map((r) => (
                <Link key={r.paper_id} href={`/stock/paper/${r.paper_id}`} className="block">
                  <Card className="flex items-center justify-between gap-2 hover:border-teal-300">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-stone-900">
                        {formatPaperLabel(r)}
                      </p>
                      <p className="text-xs text-stone-500">
                        {formatIn(r.reels_balance)} reels · {formatKg(r.kg_balance)}
                      </p>
                    </div>
                    {r.reels_unweighed > 0 ? (
                      <Chip tone="amber">{r.reels_unweighed} unweighed</Chip>
                    ) : r.is_low ? (
                      <Chip tone="red">Low</Chip>
                    ) : (
                      <Chip tone="green">OK</Chip>
                    )}
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === "finished" ? (
        <div className="space-y-2.5">
          {fgItems.length === 0 ? (
            <Empty
              title="No box items yet"
              hint="Add your box catalog under More → Items to track finished-goods stock."
              actionHref="/items"
              actionLabel="Go to Items"
            />
          ) : (
            fgItems.map((it) => (
              <Link key={it.item_id} href={`/items/${it.item_id}`} className="block">
                <Card className="flex items-center justify-between gap-2 hover:border-teal-300">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-stone-900">{it.code}</p>
                    <p className="truncate text-xs text-stone-500">
                      {it.description || "Box"} · Bundle {formatIn(it.bundle_size)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-stone-900">
                      {formatIn(it.fg_pcs)} pcs
                    </p>
                    <p className="text-xs text-stone-500">
                      {formatIn(it.fg_bundles)} bundles
                    </p>
                  </div>
                </Card>
              </Link>
            ))
          )}
        </div>
      ) : null}

      {tab === "loose" ? (
        <div className="space-y-3">
          <Fold title="+ Add loose material">
            <StateForm action={addLooseMaterialAction}>
              <Field label="Material name">
                <input
                  name="name"
                  required
                  className={INPUT_CLASS}
                  placeholder="e.g. Stitching wire, Gum powder, Ink"
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Size (optional)">
                  <input
                    name="size_inch"
                    className={INPUT_CLASS}
                    placeholder="e.g. 1.5 mm"
                  />
                </Field>
                <Field label="Unit">
                  <input
                    name="unit"
                    defaultValue="nos"
                    required
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>
              <Submit label="Add loose material" className={BTN_PRIMARY} />
            </StateForm>
          </Fold>

          {looseItems.length === 0 ? (
            <Empty
              title="No loose materials yet"
              hint="Add stitching wire, gum, ink, or other consumables above."
            />
          ) : (
            <div className="space-y-2.5">
              {looseItems.map((lm) => (
                <Card key={lm.loose_material_id} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-stone-900">
                        {lm.name}
                        {lm.size_inch ? ` (${lm.size_inch})` : ""}
                      </p>
                      <p className="text-xs text-stone-500">
                        In: {formatIn(lm.qty_in)} · Used: {formatIn(lm.qty_used)}{" "}
                        {lm.unit}
                      </p>
                    </div>
                    <Chip tone={lm.qty_balance > 0 ? "teal" : "neutral"}>
                      {formatIn(lm.qty_balance)} {lm.unit}
                    </Chip>
                  </div>

                  <Fold title="Record in / used">
                    <StateForm action={recordLooseMoveAction}>
                      <input
                        type="hidden"
                        name="loose_material_id"
                        value={lm.loose_material_id}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Field label="Direction">
                          <select name="direction" className={INPUT_CLASS}>
                            <option value="in">In (+)</option>
                            <option value="used">Used (−)</option>
                          </select>
                        </Field>
                        <Field label={`Qty (${lm.unit})`}>
                          <input
                            name="qty"
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            className={INPUT_CLASS}
                          />
                        </Field>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Field label="Date">
                          <input
                            name="move_date"
                            type="date"
                            required
                            defaultValue={todayIsoDate()}
                            className={INPUT_CLASS}
                          />
                        </Field>
                        <Field label="Remarks">
                          <input
                            name="remarks"
                            className={INPUT_CLASS}
                            placeholder="Optional"
                          />
                        </Field>
                      </div>
                      <Submit label="Save movement" className={BTN_PRIMARY} />
                    </StateForm>
                  </Fold>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </PhoneShell>
  );
}
