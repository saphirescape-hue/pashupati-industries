import { setStaffRoleAction } from "@/app/actions";
import { StateForm, Submit } from "@/components/client";
import { PhoneShell } from "@/components/Shell";
import {
  BTN_SECONDARY,
  Card,
  Chip,
  Flash,
  INPUT_CLASS,
  Notice,
} from "@/components/ui";
import { ROLE_LABELS, type UserRole } from "@/lib/format";
import { requireMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const isOwner = me.role === "owner";

  const supabase = await db();
  const { data: staff } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at");

  const roles: UserRole[] = ["owner", "office", "store", "floor"];

  return (
    <PhoneShell
      title="Staff & Roles"
      subtitle="Owner role management"
      backHref="/more"
      me={me}
    >
      <Flash error={sp.error} ok={sp.ok} />

      {!isOwner ? (
        <Notice tone="amber">
          Only the <strong>Owner</strong> can change staff roles. Use the top
          switcher to act as Owner.
        </Notice>
      ) : null}

      <div className="space-y-2.5">
        {(staff ?? []).map((u) => {
          const isSelf = u.id === me.id;
          return (
            <Card key={u.id} className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-stone-900">
                    {u.full_name} {isSelf ? "(You)" : ""}
                  </p>
                  <p className="text-xs text-stone-500">{u.email}</p>
                </div>
                <Chip tone={u.role === "owner" ? "teal" : "neutral"}>
                  {ROLE_LABELS[u.role]}
                </Chip>
              </div>

              {isOwner ? (
                <StateForm action={setStaffRoleAction}>
                  <input type="hidden" name="user_id" value={u.id} />
                  <div className="flex items-center gap-2">
                    <select
                      name="role"
                      defaultValue={u.role}
                      disabled={isSelf}
                      className={INPUT_CLASS}
                    >
                      {roles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    <div className="w-28">
                      <Submit
                        label="Update"
                        disabled={isSelf}
                        className={BTN_SECONDARY}
                      />
                    </div>
                  </div>
                </StateForm>
              ) : null}
            </Card>
          );
        })}
      </div>
    </PhoneShell>
  );
}
