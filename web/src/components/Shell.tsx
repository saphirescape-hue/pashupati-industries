import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, Bell } from "lucide-react";
import { BottomNav } from "./nav";
import { RoleSwitcher } from "./client";
import { HeaderHelpButton } from "./HelpTag";
import { canViewFull } from "@/lib/format";
import type { Profile } from "@/lib/supabase/me";
import { switchDemoRoleAction } from "@/app/actions";

export function PhoneShell({
  title,
  subtitle,
  backHref,
  me,
  showNav = true,
  children,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  me?: Profile | null;
  showNav?: boolean;
  children: ReactNode;
}) {
  const unread = me?.unread_alerts ?? 0;

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-outer)] flex justify-center">
      <div className="flex min-h-dvh w-full max-w-[430px] flex-col border-x border-[var(--border)] bg-[var(--bg-app)] shadow-sm">
        <header className="sticky top-0 z-30 flex min-h-[56px] items-center justify-between gap-2 border-b border-[var(--border)] bg-white/95 px-3.5 py-2 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2">
            {backHref ? (
              <Link
                href={backHref}
                aria-label="Go back"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
            ) : null}
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-stone-900">
                {title}
              </h1>
              {subtitle ? (
                <p className="truncate text-[11px] font-medium text-stone-500">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          {me ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <HeaderHelpButton isOwner={canViewFull(me.role)} />
              <Link
                href="/alerts"
                aria-label={
                  unread > 0
                    ? `${unread} low-stock alerts`
                    : "Low-stock alerts"
                }
                className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
                  unread > 0
                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : "border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                }`}
              >
                <Bell className="h-4 w-4" />
                {unread > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </Link>
              <RoleSwitcher
                currentRole={me.role}
                currentName={me.full_name}
                currentEmail={me.email}
                onSwitch={switchDemoRoleAction}
              />
            </div>
          ) : null}
        </header>

        <main className="flex-1 px-3.5 py-3 space-y-3">{children}</main>

        {showNav ? <BottomNav /> : null}
      </div>
    </div>
  );
}
