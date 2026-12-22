import Link from "next/link";
import { redirect } from "next/navigation";
import { markAlertReadAction, markAllAlertsReadAction } from "@/app/actions";
import { Submit } from "@/components/client";
import { HelpTag } from "@/components/HelpTag";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_SECONDARY,
  Card,
  Chip,
  Empty,
  Flash,
  Section,
  type Tone,
} from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

type StockAlertCategory = "paper" | "fg" | "loose";

const CATEGORY_LABEL: Record<StockAlertCategory, string> = {
  paper: "RM · Paper Reel",
  fg: "FG · Finished Goods",
  loose: "RM · Loose Material",
};

const CATEGORY_TONE: Record<StockAlertCategory, Tone> = {
  paper: "amber",
  fg: "blue",
  loose: "teal",
};

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [sp, supabase] = await Promise.all([searchParams, db()]);
  const [me, unreadRes, liveLowRes] = await Promise.all([
    getMe(),
    supabase
      .from("stock_notifications")
      .select("*")
      .eq("is_read", false)
      .in("category", ["paper", "fg", "loose"])
      .order("created_at", { ascending: false }),
    supabase
      .from("v_low_stock_items")
      .select("*")
      .order("category")
      .order("label"),
  ]);

  if (!me) redirect("/login");

  const unread = unreadRes.data ?? [];
  const liveLow = liveLowRes.data ?? [];

  return (
    <PhoneShell
      title="Low-Stock Alerts"
      subtitle="RM reels, FG boxes & loose stock"
      backHref="/"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      <Section
        title={`Unread notifications (${unread.length})`}
        action={
          unread.length > 0 ? (
            <form action={markAllAlertsReadAction}>
              <button
                type="submit"
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                Mark all read
              </button>
            </form>
          ) : undefined
        }
      >
        {unread.length === 0 ? (
          <Card>
            <p className="text-xs text-stone-500">
              No unread low-stock notifications right now.
            </p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {unread.map((n) => {
              const cat = (
                n.category === "fg" || n.category === "loose" ? n.category : "paper"
              ) as StockAlertCategory;
              return (
                <Card
                  key={n.id}
                  className="space-y-2 border-rose-200 bg-rose-50/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Chip tone={CATEGORY_TONE[cat]}>
                          {CATEGORY_LABEL[cat]}
                        </Chip>
                        <span className="text-[11px] text-stone-500">
                          {formatDateTime(n.created_at)}
                        </span>
                      </div>
                      <Link
                        href={n.href}
                        className="mt-1 block text-sm font-bold text-stone-900 underline decoration-stone-300"
                      >
                        {n.title}
                      </Link>
                      <p className="mt-0.5 text-xs font-medium text-rose-800">
                        {n.message}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <Link
                      href={n.href}
                      className="text-xs font-semibold text-teal-700 underline"
                    >
                      Open item →
                    </Link>
                    <form action={markAlertReadAction}>
                      <input type="hidden" name="id" value={n.id} />
                      <Submit
                        label="Mark read"
                        pendingLabel="…"
                        className={`${BTN_SECONDARY} !min-h-[34px] !w-auto px-3 py-1 text-xs`}
                      />
                    </form>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Section>

      <Section
        title={
          <>
            <span>Stock below</span>
            <HelpTag term="MIN" label="minimum" />
            <span>({liveLow.length})</span>
          </>
        }
      >
        {liveLow.length === 0 ? (
          <Empty
            title="All stock levels are healthy"
            hint="Set minimum thresholds on RM Paper Reels, FG Boxes, or Loose Materials to receive alerts."
            actionHref="/stock"
            actionLabel="Open Stock Ledger"
          />
        ) : (
          <div className="space-y-2">
            {liveLow.map((item) => (
              <Link
                key={`${item.category}-${item.ref_id}`}
                href={item.href}
                className="block"
              >
                <Card className="flex items-center justify-between gap-2 hover:border-teal-300">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Chip tone={CATEGORY_TONE[item.category]}>
                        {CATEGORY_LABEL[item.category]}
                      </Chip>
                    </div>
                    <p className="mt-1 truncate text-sm font-bold text-stone-900">
                      {item.label}
                    </p>
                    <p className="text-xs text-stone-500">{item.detail}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <Chip tone="red">{item.shortfall_label}</Chip>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Section>
    </PhoneShell>
  );
}
