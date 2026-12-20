import { redirect } from "next/navigation";
import { cache } from "react";
import type { Database } from "@/lib/database.types";
import { db } from "./server";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export const getMe = cache(async (): Promise<Profile | null> => {
  const supabase = await db();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) return null;

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  return data ?? null;
});

export async function requireMe(): Promise<Profile> {
  const me = await getMe();
  if (!me) {
    redirect("/login");
  }
  return me;
}
