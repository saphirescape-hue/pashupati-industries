import { redirect } from "next/navigation";
import { cache } from "react";
import type { Database } from "@/lib/database.types";
import { db } from "./server";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"] & {
  unread_alerts: number;
};

type SessionPayload = {
  profile: Database["public"]["Tables"]["profiles"]["Row"] | null;
  unread_alerts: number;
};

export const getMe = cache(async (): Promise<Profile | null> => {
  const supabase = await db();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) return null;

  const { data } = await supabase.rpc("get_my_session");
  const payload = data as unknown as SessionPayload | null;

  if (!payload?.profile) return null;

  return {
    ...payload.profile,
    unread_alerts: Number(payload.unread_alerts ?? 0),
  };
});

export async function requireMe(): Promise<Profile> {
  const me = await getMe();
  if (!me) {
    redirect("/login");
  }
  return me;
}
