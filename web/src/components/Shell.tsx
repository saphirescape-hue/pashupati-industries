import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { BottomNav } from "./nav";
import { RoleSwitcher } from "./client";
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
            <RoleSwitcher
              currentRole={me.role}
              currentName={me.full_name}
              onSwitch={switchDemoRoleAction}
            />
          ) : null}
        </header>

        <main className="flex-1 px-3.5 py-3 space-y-3">{children}</main>

        {showNav ? <BottomNav /> : null}
      </div>
    </div>
  );
}
