import { NextResponse } from "next/server";
import { canViewFull } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const invoiceId = Number(id);
  if (!invoiceId) {
    return NextResponse.json({ error: "Invalid invoice id" }, { status: 400 });
  }

  const supabase = await db();
  const me = await getMe();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canViewFull(me.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const invRes = await supabase
    .from("supplier_invoices")
    .select("file_path")
    .eq("id", invoiceId)
    .single();

  const inv = invRes.data;

  if (!inv?.file_path) {
    return NextResponse.json({ error: "No attachment found" }, { status: 404 });
  }

  const { data: signed, error } = await supabase.storage
    .from("invoices")
    .createSignedUrl(inv.file_path, 120);

  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { error: error?.message || "Could not sign invoice file URL" },
      { status: 500 }
    );
  }

  return NextResponse.redirect(signed.signedUrl);
}
