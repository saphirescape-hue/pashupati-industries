import { BottomNav } from "@/components/nav";

export default function AppLoading() {
  return (
    <div className="min-h-dvh w-full bg-[var(--bg-outer)] flex justify-center">
      <div className="flex min-h-dvh w-full max-w-[430px] flex-col border-x border-[var(--border)] bg-[var(--bg-app)] shadow-sm">
        <header className="sticky top-0 z-30 flex min-h-[56px] items-center justify-between gap-2 border-b border-[var(--border)] bg-white/95 px-3.5 py-2">
          <div className="space-y-1.5">
            <div className="h-4 w-28 animate-pulse rounded bg-stone-200" />
            <div className="h-3 w-36 animate-pulse rounded bg-stone-100" />
          </div>
          <div className="h-8 w-20 animate-pulse rounded-full bg-stone-100" />
        </header>

        <main className="flex-1 px-3.5 py-3 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[92px] animate-pulse rounded-2xl border border-[var(--border)] bg-white p-3"
              />
            ))}
          </div>
          <div className="h-24 animate-pulse rounded-2xl border border-[var(--border)] bg-white" />
          <div className="h-24 animate-pulse rounded-2xl border border-[var(--border)] bg-white" />
        </main>

        <BottomNav />
      </div>
    </div>
  );
}
