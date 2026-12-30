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
import { canApprove, canViewFull, ROLE_LABELS } from "@/lib/format";
import { requireMe } from "@/lib/supabase/me";

const OWNER_LINKS = [
  { href: "/alerts", title: "Low-Stock Alerts", desc: "RM reels, FG boxes & loose stock below minimum" },
  { href: "/items", title: "Box Items & Recipes", desc: "Cartons, ply, rates, RM paper BOM & min stock" },
  { href: "/purchase", title: "Supplier Purchase Orders", desc: "Supplier POs, approvals, GRN & order invoices" },
  { href: "/tickets", title: "Supplier Issue Tickets", desc: "Receipt defects, short deliveries, rate issues" },
  { href: "/suppliers", title: "Suppliers", desc: "Paper mills and loose material vendors" },
  { href: "/customers", title: "Customers & Units", desc: "Alkem, Zydus, SBL plants and sections" },
  { href: "/machines", title: "Machines & Counters", desc: "7 stage machines and pieces-per-count" },
  { href: "/staff", title: "Staff & Roles", desc: "Owner, Management, Office, Store, Shop Floor" },
];

const STAFF_LINKS = [
  { href: "/alerts", title: "Low-Stock Alerts", desc: "RM reels, FG boxes & loose stock below minimum" },
  { href: "/items", title: "Box Items & Recipes", desc: "Item codes, descriptions, FG stock & RM recipes" },
  { href: "/purchase", title: "Incoming Material (GRN)", desc: "Check & receive arriving raw materials" },
  { href: "/tickets", title: "Material Issue Tickets", desc: "Receipt defects & short deliveries" },
  { href: "/machines", title: "Machines & Counters", desc: "7 stage machines and active runs" },
];

export default async function MorePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const fullView = canViewFull(me.role);
  const isApprover = canApprove(me.role);
  const links = fullView ? OWNER_LINKS : STAFF_LINKS;

  return (
    <PhoneShell
      title="More"
      subtitle={fullView ? "Masters, purchasing & account" : "Items, receiving & account"}
      me={me}
    >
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
          {links.map((item) => (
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

          {isApprover ? (
            <>
              <form action={seedDemoDataAction}>
                <Submit
                  label="Load sample demo data"
                  confirmText="Replace current operational data with the Pasupati Corrugated Industry walkthrough dataset (all 168 real items, 9 customer units, 7 suppliers, sample orders, live JC-2, and PCI/RMO/26-27/047)?"
                  className={BTN_PRIMARY}
                />
              </form>
              <form action={resetPrototypeAction}>
                <Submit
                  label="Reset to clean real masters"
                  confirmText="Delete all operational orders, jobs, POs, and tickets, while keeping all 168 real box items, 9 customer units, 7 suppliers, 72 paper specs, and 225 opening unweighed reels?"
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
