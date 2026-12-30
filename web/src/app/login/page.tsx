import { PhoneShell } from "@/components/Shell";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  const nextPath = sp.next || "/";

  return (
    <PhoneShell
      title="Pasupati Corrugated Industry"
      subtitle="Siliguri · Corrugated Box Operations"
      showNav={false}
    >
      <div className="pt-2 space-y-3">
        <div className="rounded-2xl border border-teal-200 bg-teal-50 px-3.5 py-3">
          <p className="text-sm font-semibold text-teal-950">Sign in to continue</p>
          <p className="mt-0.5 text-xs text-teal-800">
            All production, stock, order, and purchase records require a staff account.
          </p>
        </div>
        <LoginForm nextPath={nextPath} />
      </div>
    </PhoneShell>
  );
}
