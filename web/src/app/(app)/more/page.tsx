import Link from "next/link";
import {
  resetPrototypeAction,
  seedDemoDataAction,
  signOutAction,
} from "@/app/actions";
import { Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  Chip,
  Flash,
  Section,
} from "@/components/ui";
import { ROLE_LABELS } from "@/lib/format";
import { requireMe } from "@/lib/supabase/me";

const LINKS = [
  { href: "/alerts", title: "Low-Stock Notifications", desc: "Reels, finished goods & loose stock below minimum" },
  { href: "/items", title: "Box Items & Recipes", desc: "Cartons, ply, rates, paper BOM & min stock" },
  { href: "/purchase", title: "Supplier Purchase Orders", desc: "POs, approvals, GRN, invoices, payables" },
  { href: "/tickets", title: "Supplier Issue Tickets", desc: "Receipt defects, short deliveries, rate issues" },
  { href: "/suppliers", title: "Suppliers", desc: "Paper mills and loose material vendors" },
  { href: "/customers", title: "Customers & Units", desc: "Alkem, Zydus, plants and sections" },
  { href: "/machines", title: "Machines & Counters", desc: "7 stage machines and pieces-per-count" },
  { href: "/staff", title: "Staff & Roles", desc: "Owner, Office, Store, Shop Floor permissions" },
];

export default async function MorePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const isOwner = me.role === "owner";

  return (
    <PhoneShell title="More" subtitle="Masters, purchasing & account" me={me}>
      <Flash error={sp.error} ok={sp.ok} />

      <Card className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-stone-900">{me.full_name}</p>
          <p className="text-xs text-stone-500">{me.email}</p>
        </div>
        <Chip tone="teal">{ROLE_LABELS[me.role]}</Chip>
      </Card>

      <Section title="Modules & Masters">
        <div className="space-y-2">
          {LINKS.map((item) => (
            <Link key={item.href} href={item.href} className="block">
              <Card className="flex items-center justify-between gap-2 hover:border-teal-300">
                <div>
                  <p className="text-sm font-bold text-stone-900">{item.title}</p>
                  <p className="text-xs text-stone-500">{item.desc}</p>
                </div>
                <span className="text-sm font-semibold text-stone-400">→</span>
              </Card>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="Account & Prototype">
        <div className="space-y-2">
          <form action={signOutAction}>
            <Submit label="Sign out" className={BTN_SECONDARY} />
          </form>

          {isOwner ? (
            <>
              <form action={seedDemoDataAction}>
                <Submit
                  label="Load sample demo data"
                  confirmText="Replace current data with the realistic Pashupati Industries client-walkthrough sample dataset (5 items, 4 orders, 4 jobs, 3 supplier POs, 1 open ticket, weighed & low paper reels)?"
                  className={BTN_PRIMARY}
                />
              </form>
              <form action={resetPrototypeAction}>
                <Submit
                  label="Reset prototype to baseline seed"
                  confirmText="Delete all entered items, orders, jobs, POs, and tickets, and restore the baseline 13 plants, 7 machines, 54 papers, and 225 unweighed reels?"
                  className={BTN_DANGER}
                />
              </form>
            </>
          ) : null}
        </div>
      </Section>
    </PhoneShell>
  );
}
