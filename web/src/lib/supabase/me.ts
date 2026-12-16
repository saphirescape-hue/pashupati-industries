import { redirect } from "next/navigation";
import type { Database } from "@/lib/database.types";
import { db } from "./server";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export async function getMe(): Promise<Profile | null> {
  const supabase = await db();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return data ?? null;
}

export async function requireMe(): Promise<Profile> {
  const me = await getMe();
  if (!me) {
    redirect("/login");
  }
  return me;
}
