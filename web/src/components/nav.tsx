"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  ClipboardList,
  Factory,
  LayoutGrid,
  Menu,
} from "lucide-react";

const TABS = [
  { href: "/", label: "Today", icon: LayoutGrid, match: (p: string) => p === "/" },
  {
    href: "/orders",
    label: "Orders",
    icon: ClipboardList,
    match: (p: string) => p.startsWith("/orders"),
  },
  {
    href: "/jobs",
    label: "Jobs",
    icon: Factory,
    match: (p: string) => p.startsWith("/jobs"),
  },
  {
    href: "/stock",
    label: "Stock",
    icon: Boxes,
    match: (p: string) => p.startsWith("/stock"),
  },
  {
    href: "/more",
    label: "More",
    icon: Menu,
    match: (p: string) =>
      p.startsWith("/more") ||
      p.startsWith("/alerts") ||
      p.startsWith("/items") ||
      p.startsWith("/purchase") ||
      p.startsWith("/tickets") ||
      p.startsWith("/suppliers") ||
      p.startsWith("/customers") ||
      p.startsWith("/machines") ||
      p.startsWith("/staff"),
  },
];

function TabLabel({ label, active }: { label: string; active: boolean }) {
  const { pending } = useLinkStatus();
  return (
    <span className="flex items-center gap-1">
      <span className={pending && !active ? "text-[var(--accent)]" : ""}>
        {label}
      </span>
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full bg-[var(--accent)] transition-opacity ${
          pending && !active ? "opacity-100 animate-ping" : "opacity-0"
        }`}
      />
    </span>
  );
}

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary navigation"
      className="sticky bottom-0 z-30 border-t border-[var(--border)] bg-white/95 backdrop-blur"
    >
      <div className="grid grid-cols-5">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition active:scale-95 ${
                active
                  ? "text-[var(--accent)]"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "stroke-[2.4]" : "stroke-[1.9]"}`} />
              <TabLabel label={tab.label} active={active} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
