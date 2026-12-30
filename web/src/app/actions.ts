"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/client";
import type {
  FgReason,
  GrnLineStatus,
  ProductionStage,
  StockDirection,
  UserRole,
} from "@/lib/format";
import { canViewFull, formatDate, formatRupee } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";

const DEMO_PASS = "pashupati123";
const DEMO_EMAILS: Record<string, string> = {
  amit: "owner@pashupati.local",
  owner: "owner@pashupati.local",
  aman: "aman@pashupati.local",
  bina: "bina@pashupati.local",
  management: "bina@pashupati.local",
  office: "office@pashupati.local",
  store: "store@pashupati.local",
  floor: "floor@pashupati.local",
};

function cleanError(err: { message?: string; code?: string } | null | undefined, fallback: string): string {
  if (!err) return fallback;
  if (err.code === "23505") {
    return "A record with that code, number, or specification already exists.";
  }
  return err.message || fallback;
}

function revalidateAll(includeLayout = false) {
  const paths = [
    "/",
    "/alerts",
    "/orders",
    "/jobs",
    "/stock",
    "/items",
    "/purchase",
    "/tickets",
    "/suppliers",
    "/customers",
    "/machines",
    "/staff",
    "/more",
  ];
  for (const p of paths) revalidatePath(p);
  if (includeLayout) {
    revalidatePath("/", "layout");
  }
}

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function optStr(fd: FormData, key: string): string | null {
  const v = str(fd, key);
  return v.length > 0 ? v : null;
}

function num(fd: FormData, key: string): number | null {
  const v = str(fd, key);
  if (v === "") return null;
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : null;
}

function int(fd: FormData, key: string): number | null {
  const n = num(fd, key);
  return n === null ? null : Math.trunc(n);
}

function formatPaperLowWarn(p: {
  bf: number;
  gsm: number;
  width_inch: number;
  colour: string;
  reels_balance: number;
  low_stock_reels: number;
  kg_balance: number;
  low_stock_kg: number;
  is_low: boolean;
  is_low_kg: boolean;
  is_low_reels: boolean;
}): string | undefined {
  if (!p.is_low) return undefined;
  const label = `${p.bf} BF · ${p.gsm} GSM · ${p.width_inch}″ ${p.colour}`;
  const reelWord = p.reels_balance === 1 ? "reel" : "reels";
  if (p.is_low_reels && p.is_low_kg) {
    return `Low stock alert: ${label} is at ${p.reels_balance} ${reelWord} (${p.kg_balance} kg) — below minimum ${p.low_stock_reels} reels & ${p.low_stock_kg} kg.`;
  }
  if (p.is_low_reels) {
    return `Low stock alert: ${label} is at ${p.reels_balance} ${reelWord} — below minimum ${p.low_stock_reels} reels.`;
  }
  return `Low stock alert: ${label} is at ${p.kg_balance} kg — below minimum ${p.low_stock_kg} kg.`;
}

// ---------------------------------------------------------------------------
// Auth & Demo Role Switcher
// ---------------------------------------------------------------------------

export async function loginAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const email = str(formData, "email");
  const password = String(formData.get("password") ?? "");
  const nextPath = str(formData, "next") || "/";

  if (!email || !password) {
    return { error: "Enter both email and password." };
  }

  const supabase = await db();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "Wrong email or password." };
  }

  revalidateAll(true);
  redirect(nextPath.startsWith("/") ? nextPath : "/");
}

export async function switchDemoRoleAction(formData: FormData): Promise<void> {
  const key = str(formData, "account") || str(formData, "role");
  const email = DEMO_EMAILS[key];
  if (!email) return;

  const supabase = await db();
  await supabase.auth.signInWithPassword({ email, password: DEMO_PASS });
  revalidateAll(true);
}

export async function signOutAction(): Promise<void> {
  const supabase = await db();
  await supabase.auth.signOut();
  revalidateAll(true);
  redirect("/login");
}

export async function setStaffRoleAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const userId = str(formData, "user_id");
  const role = str(formData, "role") as UserRole;

  const supabase = await db();
  const { error } = await supabase.rpc("set_role", {
    p_user: userId,
    p_role: role,
  });

  if (error) {
    return { error: cleanError(error, "Could not update role.") };
  }

  revalidateAll(true);
  return { ok: "Staff role updated." };
}

// ---------------------------------------------------------------------------
// Masters: Customers, Plants, Suppliers, Items, Recipes, Papers, Loose, Machines
// ---------------------------------------------------------------------------

export async function addCustomerAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const name = str(formData, "name");
  if (!name) return { error: "Enter customer name." };

  const supabase = await db();
  const { error } = await supabase.from("customers").insert({ name });
  if (error) return { error: cleanError(error, "Could not add customer.") };

  revalidateAll();
  return { ok: `Added customer ${name}.` };
}

export async function addPlantAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const customerId = int(formData, "customer_id");
  const unit = str(formData, "unit");
  const section = optStr(formData, "section");

  if (!customerId || !unit) {
    return { error: "Choose a customer and enter unit name." };
  }

  const supabase = await db();
  const { error } = await supabase.from("plants").insert({
    customer_id: customerId,
    unit,
    section,
  });
  if (error) return { error: cleanError(error, "Could not add unit.") };

  revalidateAll();
  return { ok: `Added ${unit}${section ? ` · ${section}` : ""}.` };
}

export async function addSupplierAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const name = str(formData, "name");
  const email = optStr(formData, "email");
  const phone = optStr(formData, "phone");
  const supplies = str(formData, "supplies");
  const address = str(formData, "address");

  if (!name) return { error: "Enter supplier name." };

  const supabase = await db();
  const { error } = await supabase.from("suppliers").insert({
    name,
    email,
    phone,
    supplies,
    address,
  });
  if (error) return { error: cleanError(error, "Could not add supplier.") };

  revalidateAll();
  return { ok: `Added supplier ${name}.` };
}

export async function toggleSupplierActiveAction(formData: FormData): Promise<void> {
  const id = int(formData, "id");
  const nextActive = str(formData, "active") === "true";
  if (!id) return;

  const supabase = await db();
  await supabase.from("suppliers").update({ active: nextActive }).eq("id", id);
  revalidateAll();
}

export async function addItemAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const code = str(formData, "code").toUpperCase();
  const description = str(formData, "description");
  const ply = int(formData, "ply") ?? 3;
  const lengthMm = num(formData, "length_mm");
  const widthMm = num(formData, "width_mm");
  const heightMm = num(formData, "height_mm");
  const rate = num(formData, "rate") ?? 0;
  const bundleSize = int(formData, "bundle_size") ?? 50;
  const minStockPcs = int(formData, "min_stock_pcs") ?? 0;

  if (!code) return { error: "Enter item code." };
  if (rate < 0) return { error: "Rate cannot be negative." };
  if (bundleSize <= 0) return { error: "Bundle size must be greater than zero." };
  if (minStockPcs < 0) return { error: "Minimum stock cannot be negative." };

  const supabase = await db();
  const { data, error } = await supabase
    .from("items")
    .insert({
      code,
      description,
      ply,
      length_mm: lengthMm,
      width_mm: widthMm,
      height_mm: heightMm,
      rate,
      bundle_size: bundleSize,
      min_stock_pcs: minStockPcs,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: cleanError(error, "Could not create item.") };
  }

  revalidateAll();
  redirect(`/items/${data.id}?ok=Item+${encodeURIComponent(code)}+created`);
}

export async function updateItemAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const id = int(formData, "id");
  const description = str(formData, "description");
  const ply = int(formData, "ply") ?? 3;
  const lengthMm = num(formData, "length_mm");
  const widthMm = num(formData, "width_mm");
  const heightMm = num(formData, "height_mm");
  const rate = num(formData, "rate") ?? 0;
  const bundleSize = int(formData, "bundle_size") ?? 50;
  const minStockPcs = int(formData, "min_stock_pcs") ?? 0;
  const active = formData.get("active") === "on";

  if (!id) return { error: "Missing item id." };
  if (rate < 0) return { error: "Rate cannot be negative." };
  if (bundleSize <= 0) return { error: "Bundle size must be greater than zero." };
  if (minStockPcs < 0) return { error: "Minimum stock cannot be negative." };

  const supabase = await db();
  const { error } = await supabase
    .from("items")
    .update({
      description,
      ply,
      length_mm: lengthMm,
      width_mm: widthMm,
      height_mm: heightMm,
      rate,
      bundle_size: bundleSize,
      min_stock_pcs: minStockPcs,
      active,
    })
    .eq("id", id);

  if (error) return { error: cleanError(error, "Could not save item.") };

  revalidateAll();
  revalidatePath(`/items/${id}`);
  return { ok: "Item details saved." };
}

export async function updateItemMinStockAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const itemId = int(formData, "item_id");
  const minStockPcs = int(formData, "min_stock_pcs");

  if (!itemId || minStockPcs === null || minStockPcs < 0) {
    return { error: "Enter a non-negative minimum stock in pieces." };
  }

  const supabase = await db();
  const { error } = await supabase
    .from("items")
    .update({ min_stock_pcs: minStockPcs })
    .eq("id", itemId);

  if (error) return { error: cleanError(error, "Could not save minimum stock.") };

  const { data: fg } = await supabase
    .from("v_fg_stock")
    .select("code, fg_pcs, min_stock_pcs, is_low")
    .eq("item_id", itemId)
    .single();

  revalidateAll();
  revalidatePath(`/items/${itemId}`);
  const warn = fg?.is_low
    ? `Low stock alert: ${fg.code} is at ${fg.fg_pcs} pcs (minimum ${fg.min_stock_pcs} pcs).`
    : undefined;
  return { ok: `Minimum stock updated to ${minStockPcs} pcs.`, warn };
}

export async function addItemRecipeLayerAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const itemId = int(formData, "item_id");
  const layer = int(formData, "layer");
  const paperId = int(formData, "paper_id");
  const kgPer1000 = num(formData, "kg_per_1000");

  if (!itemId || !layer || !paperId || !kgPer1000 || kgPer1000 <= 0) {
    return { error: "Choose layer number, paper spec, and kg per 1,000 boxes." };
  }

  const supabase = await db();
  const { error } = await supabase.from("item_papers").insert({
    item_id: itemId,
    layer,
    paper_id: paperId,
    kg_per_1000: kgPer1000,
  });

  if (error) return { error: cleanError(error, "Could not add recipe layer.") };

  revalidateAll();
  revalidatePath(`/items/${itemId}`);
  return { ok: `Layer ${layer} added to recipe.` };
}

export async function deleteItemRecipeLayerAction(formData: FormData): Promise<void> {
  const id = int(formData, "id");
  const itemId = int(formData, "item_id");
  if (!id || !itemId) return;

  const supabase = await db();
  await supabase.from("item_papers").delete().eq("id", id);
  revalidateAll();
  revalidatePath(`/items/${itemId}`);
}

export async function addPaperAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const bf = int(formData, "bf");
  const gsm = int(formData, "gsm");
  const widthInch = num(formData, "width_inch");
  const colour = str(formData, "colour") || "Kraft";
  const lowStockKg = num(formData, "low_stock_kg") ?? 500;
  const lowStockReels = int(formData, "low_stock_reels") ?? 2;

  if (!bf || !gsm || !widthInch || bf <= 0 || gsm <= 0 || widthInch <= 0) {
    return { error: "Enter valid BF, GSM, and width in inches." };
  }
  if (lowStockKg < 0 || lowStockReels < 0) {
    return { error: "Minimum stock levels cannot be negative." };
  }

  const supabase = await db();
  const { error } = await supabase.from("papers").insert({
    bf,
    gsm,
    width_inch: widthInch,
    colour,
    low_stock_kg: lowStockKg,
    low_stock_reels: lowStockReels,
  });

  if (error) return { error: cleanError(error, "Could not add paper spec.") };

  revalidateAll();
  return { ok: `Added ${bf} BF · ${gsm} GSM · ${widthInch}″ ${colour}.` };
}

export async function addLooseMaterialAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const name = str(formData, "name");
  const sizeInch = optStr(formData, "size_inch");
  const unit = str(formData, "unit") || "nos";
  const minStockQty = num(formData, "min_stock_qty") ?? 0;

  if (!name) return { error: "Enter material name." };
  if (minStockQty < 0) return { error: "Minimum stock cannot be negative." };

  const supabase = await db();
  const { error } = await supabase.from("loose_materials").insert({
    name,
    size_inch: sizeInch,
    unit,
    min_stock_qty: minStockQty,
  });

  if (error) return { error: cleanError(error, "Could not add loose material.") };

  revalidateAll();
  return { ok: `Added ${name} (${unit}).` };
}

export async function updateLooseMinStockAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const looseMaterialId = int(formData, "loose_material_id");
  const minStockQty = num(formData, "min_stock_qty");

  if (!looseMaterialId || minStockQty === null || minStockQty < 0) {
    return { error: "Enter a non-negative minimum stock." };
  }

  const supabase = await db();
  const { error } = await supabase
    .from("loose_materials")
    .update({ min_stock_qty: minStockQty })
    .eq("id", looseMaterialId);

  if (error) return { error: cleanError(error, "Could not update minimum stock.") };

  const { data: ls } = await supabase
    .from("v_loose_stock")
    .select("name, unit, qty_balance, min_stock_qty, is_low")
    .eq("loose_material_id", looseMaterialId)
    .single();

  revalidateAll();
  const warn = ls?.is_low
    ? `Low stock alert: ${ls.name} is at ${ls.qty_balance} ${ls.unit} (minimum ${ls.min_stock_qty} ${ls.unit}).`
    : undefined;
  return { ok: `Minimum stock updated to ${minStockQty}.`, warn };
}

export async function updateMachinePulseAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const machineId = int(formData, "machine_id");
  const pcsPerPulse = int(formData, "pcs_per_pulse");

  if (!machineId || !pcsPerPulse || pcsPerPulse <= 0) {
    return { error: "Pieces per count must be greater than zero." };
  }

  const supabase = await db();
  const { error } = await supabase.rpc("update_machine_pulse", {
    p_machine_id: machineId,
    p_pcs_per_pulse: pcsPerPulse,
  });

  if (error) return { error: cleanError(error, "Could not update machine.") };

  revalidateAll();
  return { ok: "Machine multiplier saved." };
}

// ---------------------------------------------------------------------------
// Customer Orders & Dispatch
// ---------------------------------------------------------------------------

export async function createCustomerOrderAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const poNo = str(formData, "po_no");
  const poDate = str(formData, "po_date");
  const customerId = int(formData, "customer_id");
  const plantId = int(formData, "plant_id");
  const notes = str(formData, "notes");
  const linesRaw = str(formData, "lines_json");

  if (!poNo || !poDate || !customerId || !plantId) {
    return { error: "Fill PO number, PO date, customer, and delivery unit." };
  }

  let lines: Array<{ item_id: number; qty: number }> = [];
  try {
    lines = JSON.parse(linesRaw);
  } catch {
    return { error: "Invalid item lines submitted." };
  }

  const validLines = lines.filter((l) => Number(l.item_id) > 0 && Number(l.qty) > 0);
  if (validLines.length === 0) {
    return { error: "Add at least one item line with quantity greater than zero." };
  }

  const seen = new Set<number>();
  for (const l of validLines) {
    if (seen.has(l.item_id)) {
      return { error: "The same item cannot appear twice on one customer PO." };
    }
    seen.add(l.item_id);
  }

  const supabase = await db();
  const { data: orderId, error } = await supabase.rpc("create_customer_order", {
    p_po_no: poNo,
    p_po_date: poDate,
    p_customer_id: customerId,
    p_plant_id: plantId,
    p_notes: notes,
    p_lines: validLines,
  });

  if (error || !orderId) {
    return { error: cleanError(error, "Could not create customer PO.") };
  }

  revalidateAll();
  redirect(`/orders/${orderId}?ok=PO+${encodeURIComponent(poNo)}+created`);
}

export async function cancelCustomerOrderAction(formData: FormData): Promise<void> {
  const orderId = int(formData, "order_id");
  if (!orderId) return;

  const supabase = await db();
  const { data: lines } = await supabase
    .from("v_order_lines")
    .select("dispatched_qty")
    .eq("order_id", orderId);

  const hasDispatch = (lines ?? []).some((l) => l.dispatched_qty > 0);
  if (hasDispatch) {
    redirect(`/orders/${orderId}?error=Cannot+cancel+a+PO+that+already+has+dispatches.`);
  }

  const { error } = await supabase
    .from("sales_orders")
    .update({ cancelled: true })
    .eq("id", orderId);

  if (error) {
    redirect(`/orders/${orderId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidateAll();
  revalidatePath(`/orders/${orderId}`);
  redirect(`/orders/${orderId}?ok=PO+cancelled`);
}

export async function dispatchOrderLineAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const orderId = int(formData, "order_id");
  const orderLineId = int(formData, "order_line_id");
  const dispatchDate = str(formData, "dispatch_date");
  const qty = int(formData, "qty");
  const challanNo = optStr(formData, "challan_no");

  if (!orderLineId || !dispatchDate || !qty || qty <= 0) {
    return { error: "Enter dispatch date and quantity greater than zero." };
  }

  const supabase = await db();
  const { error } = await supabase.rpc("dispatch_order_line", {
    p_order_line_id: orderLineId,
    p_dispatch_date: dispatchDate,
    p_qty: qty,
    p_challan_no: challanNo,
  });

  if (error) {
    return { error: cleanError(error, "Dispatch failed.") };
  }

  const { data: ol } = await supabase
    .from("v_order_lines")
    .select("item_id")
    .eq("order_line_id", orderLineId)
    .single();

  let warnMsg = "";
  if (ol?.item_id) {
    const { data: fg } = await supabase
      .from("v_fg_stock")
      .select("code, fg_pcs, min_stock_pcs, is_low")
      .eq("item_id", ol.item_id)
      .single();
    if (fg?.is_low) {
      warnMsg = `Low stock alert: ${fg.code} dropped to ${fg.fg_pcs} pcs (minimum ${fg.min_stock_pcs} pcs).`;
    }
  }

  revalidateAll();
  if (orderId) {
    revalidatePath(`/orders/${orderId}`);
    const q = new URLSearchParams({ ok: `Dispatched ${qty} pcs.` });
    if (warnMsg) q.set("warn", warnMsg);
    redirect(`/orders/${orderId}?${q.toString()}`);
  }
  return { ok: `Dispatched ${qty} pcs.`, warn: warnMsg || undefined };
}

export async function createJobFromOrderLineAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const orderLineId = int(formData, "order_line_id");
  const itemId = int(formData, "item_id");
  const qty = int(formData, "qty");

  if (!orderLineId || !itemId || !qty || qty <= 0) {
    return { error: "Enter job card quantity greater than zero." };
  }

  const supabase = await db();
  const { data: job, error } = await supabase
    .from("job_cards")
    .insert({
      order_line_id: orderLineId,
      item_id: itemId,
      qty,
      status: "draft",
    })
    .select("id")
    .single();

  if (error || !job) {
    return { error: cleanError(error, "Could not create job card.") };
  }

  revalidateAll();
  redirect(`/jobs/${job.id}?ok=Job+card+JC-${job.id}+created`);
}

// ---------------------------------------------------------------------------
// Job Cards & 7 Production Stages
// ---------------------------------------------------------------------------

export async function createStockJobAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const itemId = int(formData, "item_id");
  const qty = int(formData, "qty");

  if (!itemId || !qty || qty <= 0) {
    return { error: "Choose an item and enter quantity greater than zero." };
  }

  const supabase = await db();
  const { data: job, error } = await supabase
    .from("job_cards")
    .insert({
      order_line_id: null,
      item_id: itemId,
      qty,
      status: "draft",
    })
    .select("id")
    .single();

  if (error || !job) {
    return { error: cleanError(error, "Could not create job card.") };
  }

  revalidateAll();
  redirect(`/jobs/${job.id}?ok=Stock+job+JC-${job.id}+created`);
}

export async function startJobAction(formData: FormData): Promise<void> {
  const jobId = int(formData, "job_id");
  if (!jobId) return;

  const supabase = await db();
  const { data: newStatus, error } = await supabase.rpc("start_job_card", {
    p_job_id: jobId,
  });

  if (error) {
    redirect(`/jobs/${jobId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidateAll();
  revalidatePath(`/jobs/${jobId}`);
  const msg =
    newStatus === "awaiting_material"
      ? "Paper is short — job marked Waiting for material."
      : "Job moved to In production.";
  redirect(`/jobs/${jobId}?ok=${encodeURIComponent(msg)}`);
}

export async function cancelJobAction(formData: FormData): Promise<void> {
  const jobId = int(formData, "job_id");
  if (!jobId) return;

  const supabase = await db();
  const { error } = await supabase.rpc("cancel_job_card", { p_job_id: jobId });
  if (error) {
    redirect(`/jobs/${jobId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidateAll();
  revalidatePath(`/jobs/${jobId}`);
  redirect(`/jobs/${jobId}?ok=Job+card+cancelled`);
}

export async function orderShortPaperAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const jobId = int(formData, "job_id");
  const supplierId = int(formData, "supplier_id");

  if (!jobId || !supplierId) {
    return { error: "Select a supplier first." };
  }

  const supabase = await db();
  const { data: poId, error } = await supabase.rpc("order_short_paper", {
    p_job_id: jobId,
    p_supplier_id: supplierId,
  });

  if (error || !poId) {
    return { error: cleanError(error, "Could not draft supplier PO.") };
  }

  revalidateAll();
  redirect(`/purchase/${poId}?ok=Draft+PO+PP-${poId}+created+from+shortfall`);
}

export async function issueRecipePaperAction(formData: FormData): Promise<void> {
  const jobId = int(formData, "job_id");
  if (!jobId) return;

  const supabase = await db();
  const { data: kg, error } = await supabase.rpc("issue_recipe_paper", {
    p_job_id: jobId,
  });

  if (error) {
    redirect(`/jobs/${jobId}?error=${encodeURIComponent(error.message)}`);
  }

  const { data: matRows } = await supabase
    .from("v_job_material_check")
    .select("paper_id")
    .eq("job_card_id", jobId);

  let warnMsg = "";
  const paperIds = [...new Set((matRows ?? []).map((r) => r.paper_id))];
  if (paperIds.length > 0) {
    const { data: lowPapers } = await supabase
      .from("v_reel_stock")
      .select(
        "bf, gsm, width_inch, colour, reels_balance, low_stock_reels, kg_balance, low_stock_kg, is_low, is_low_kg, is_low_reels"
      )
      .in("paper_id", paperIds)
      .eq("is_low", true);
    if (lowPapers && lowPapers.length > 0) {
      warnMsg = formatPaperLowWarn(lowPapers[0]) ?? "";
    }
  }

  revalidateAll();
  revalidatePath(`/jobs/${jobId}`);
  const q = new URLSearchParams({ ok: `Issued ${kg} kg of paper from reel stock.` });
  if (warnMsg) q.set("warn", warnMsg);
  redirect(`/jobs/${jobId}?${q.toString()}`);
}

export async function startStageAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const jobId = int(formData, "job_id");
  const stage = str(formData, "stage") as ProductionStage;
  const counterStart = int(formData, "counter_start");

  if (!jobId || !stage) return { error: "Missing stage parameters." };

  const supabase = await db();
  const { error } = await supabase.rpc("start_stage", {
    p_job_id: jobId,
    p_stage: stage,
    p_counter_start: counterStart,
  });

  if (error) return { error: cleanError(error, "Could not start stage.") };

  revalidateAll();
  revalidatePath(`/jobs/${jobId}`);
  redirect(`/jobs/${jobId}?ok=Stage+started.`);
}

export async function endStageAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const jobId = int(formData, "job_id");
  const logId = int(formData, "log_id");
  const goodQty = int(formData, "good_qty");
  const rejectQty = int(formData, "reject_qty") ?? 0;
  const counterEnd = int(formData, "counter_end");

  if (!logId) return { error: "Missing active stage run." };

  const supabase = await db();
  const { data: computedGood, error } = await supabase.rpc("end_stage", {
    p_log_id: logId,
    p_good_qty: goodQty,
    p_reject_qty: rejectQty,
    p_counter_end: counterEnd,
  });

  if (error) return { error: cleanError(error, "Could not end stage.") };

  revalidateAll();
  if (jobId) {
    revalidatePath(`/jobs/${jobId}`);
    redirect(
      `/jobs/${jobId}?ok=${encodeURIComponent(
        `Stage ended (${computedGood ?? 0} good, ${rejectQty} rejected).`
      )}`
    );
  }
  return { ok: `Stage ended (${computedGood ?? 0} good, ${rejectQty} rejected).` };
}

export async function finishJobAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const jobId = int(formData, "job_id");
  const goodQty = int(formData, "good_qty");

  if (!jobId || !goodQty || goodQty <= 0) {
    return { error: "Enter good quantity greater than zero to finish the job." };
  }

  const supabase = await db();
  const { error } = await supabase.rpc("finish_job", {
    p_job_id: jobId,
    p_good_qty: goodQty,
  });

  if (error) return { error: cleanError(error, "Could not finish job.") };

  revalidateAll();
  revalidatePath(`/jobs/${jobId}`);
  redirect(
    `/jobs/${jobId}?ok=${encodeURIComponent(
      `JC-${jobId} completed and added ${goodQty} pcs to finished goods.`
    )}`
  );
}

// ---------------------------------------------------------------------------
// Stock Actions
// ---------------------------------------------------------------------------

export async function recordReelMoveAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const paperId = int(formData, "paper_id");
  const direction = str(formData, "direction") as StockDirection;
  const moveDate = str(formData, "move_date");
  const reels = int(formData, "reels") ?? 0;
  const kg = num(formData, "kg");
  const remarks = str(formData, "remarks");

  if (!paperId || !moveDate) {
    return { error: "Select a valid date." };
  }

  const supabase = await db();
  const { error } = await supabase.rpc("record_reel_move", {
    p_paper_id: paperId,
    p_direction: direction,
    p_move_date: moveDate,
    p_reels: reels,
    p_kg: kg,
    p_remarks: remarks,
  });

  if (error) return { error: cleanError(error, "Could not record reel movement.") };

  const { data: stock } = await supabase
    .from("v_reel_stock")
    .select(
      "bf, gsm, width_inch, colour, reels_balance, low_stock_reels, kg_balance, low_stock_kg, is_low, is_low_kg, is_low_reels"
    )
    .eq("paper_id", paperId)
    .single();

  revalidateAll();
  revalidatePath(`/stock/paper/${paperId}`);
  const warn = stock ? formatPaperLowWarn(stock) : undefined;
  return {
    ok: direction === "in" ? "Reels added to stock." : "Reel usage recorded.",
    warn,
  };
}

export async function weighUnweighedReelsAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const paperId = int(formData, "paper_id");
  const totalKg = num(formData, "total_kg");

  if (!paperId || !totalKg || totalKg <= 0) {
    return { error: "Enter total weight in kg greater than zero." };
  }

  const supabase = await db();
  const { error } = await supabase.rpc("weigh_unweighed_reels", {
    p_paper_id: paperId,
    p_total_kg: totalKg,
  });

  if (error) return { error: cleanError(error, "Could not save weight.") };

  const { data: stock } = await supabase
    .from("v_reel_stock")
    .select(
      "bf, gsm, width_inch, colour, reels_balance, low_stock_reels, kg_balance, low_stock_kg, is_low, is_low_kg, is_low_reels"
    )
    .eq("paper_id", paperId)
    .single();

  revalidateAll();
  revalidatePath(`/stock/paper/${paperId}`);
  const q = new URLSearchParams({
    ok: `Recorded ${totalKg} kg for unweighed reels.`,
  });
  const warn = stock ? formatPaperLowWarn(stock) : undefined;
  if (warn) q.set("warn", warn);
  redirect(`/stock/paper/${paperId}?${q.toString()}`);
}

export async function updatePaperAlertAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const paperId = int(formData, "paper_id");
  const lowStockKg = num(formData, "low_stock_kg");
  const lowStockReels = int(formData, "low_stock_reels");

  if (
    !paperId ||
    lowStockKg === null ||
    lowStockKg < 0 ||
    lowStockReels === null ||
    lowStockReels < 0
  ) {
    return { error: "Enter non-negative minimums for reels and kg." };
  }

  const supabase = await db();
  const { error } = await supabase
    .from("papers")
    .update({ low_stock_kg: lowStockKg, low_stock_reels: lowStockReels })
    .eq("id", paperId);

  if (error) return { error: cleanError(error, "Could not update alert level.") };

  const { data: stock } = await supabase
    .from("v_reel_stock")
    .select(
      "bf, gsm, width_inch, colour, reels_balance, low_stock_reels, kg_balance, low_stock_kg, is_low, is_low_kg, is_low_reels"
    )
    .eq("paper_id", paperId)
    .single();

  revalidateAll();
  revalidatePath(`/stock/paper/${paperId}`);
  const warn = stock ? formatPaperLowWarn(stock) : undefined;
  return {
    ok: `Minimum stock updated to ${lowStockReels} reels / ${lowStockKg} kg.`,
    warn,
  };
}

export async function recordLooseMoveAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const looseMaterialId = int(formData, "loose_material_id");
  const direction = str(formData, "direction") as StockDirection;
  const moveDate = str(formData, "move_date");
  const qty = num(formData, "qty");
  const remarks = str(formData, "remarks");

  if (!looseMaterialId || !moveDate || !qty || qty <= 0) {
    return { error: "Choose material, date, and quantity greater than zero." };
  }

  const supabase = await db();
  const { error } = await supabase.rpc("record_loose_move", {
    p_loose_material_id: looseMaterialId,
    p_direction: direction,
    p_move_date: moveDate,
    p_qty: qty,
    p_remarks: remarks,
  });

  if (error) return { error: cleanError(error, "Could not record loose material move.") };

  const { data: ls } = await supabase
    .from("v_loose_stock")
    .select("name, unit, qty_balance, min_stock_qty, is_low")
    .eq("loose_material_id", looseMaterialId)
    .single();

  revalidateAll();
  const warn = ls?.is_low
    ? `Low stock alert: ${ls.name} dropped to ${ls.qty_balance} ${ls.unit} (minimum ${ls.min_stock_qty} ${ls.unit}).`
    : undefined;
  return { ok: direction === "in" ? "Stock added." : "Usage recorded.", warn };
}

export async function adjustFgStockAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const itemId = int(formData, "item_id");
  const qty = int(formData, "qty");
  const reason = (str(formData, "reason") || "adjustment") as FgReason;
  const remarks = str(formData, "remarks");

  if (!itemId || !qty || qty === 0) {
    return { error: "Enter a non-zero quantity (+ to add, - to reduce)." };
  }
  if (!remarks) {
    return { error: "Enter a remark for the stock correction." };
  }

  const supabase = await db();
  const { error } = await supabase.rpc("adjust_fg_stock", {
    p_item_id: itemId,
    p_qty: qty,
    p_reason: reason,
    p_remarks: remarks,
  });

  if (error) return { error: cleanError(error, "Could not adjust finished goods.") };

  const { data: fg } = await supabase
    .from("v_fg_stock")
    .select("code, fg_pcs, min_stock_pcs, is_low")
    .eq("item_id", itemId)
    .single();

  revalidateAll();
  revalidatePath(`/items/${itemId}`);
  const warn = fg?.is_low
    ? `Low stock alert: ${fg.code} is at ${fg.fg_pcs} pcs (minimum ${fg.min_stock_pcs} pcs).`
    : undefined;
  return { ok: "Finished-goods stock updated.", warn };
}

export async function markAlertReadAction(formData: FormData): Promise<void> {
  const id = int(formData, "id");
  if (!id) return;

  const supabase = await db();
  await supabase
    .from("stock_notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("id", id);

  revalidateAll(true);
}

export async function markAllAlertsReadAction(): Promise<void> {
  const supabase = await db();
  await supabase
    .from("stock_notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("is_read", false);

  revalidateAll(true);
  redirect("/alerts?ok=All+notifications+marked+as+read");
}

// ---------------------------------------------------------------------------
// Purchasing, Invoices, GRN & Tickets
// ---------------------------------------------------------------------------

export async function createSupplierPoAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supplierId = int(formData, "supplier_id");
  const poNumber = optStr(formData, "po_number");
  if (!supplierId) return { error: "Choose a supplier." };

  const supabase = await db();
  const { data: po, error } = await supabase
    .from("purchase_orders")
    .insert({ supplier_id: supplierId, status: "draft", po_number: poNumber })
    .select("id")
    .single();

  if (error || !po) {
    return { error: cleanError(error, "Could not create supplier PO.") };
  }

  revalidateAll();
  const label = poNumber || `PCI/RMO/26-27/${String(po.id).padStart(3, "0")}`;
  redirect(`/purchase/${po.id}?ok=${encodeURIComponent(`Draft PO ${label} created`)}`);
}

export async function addPoLineAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const poId = int(formData, "po_id");
  const kind = str(formData, "kind");
  const paperId = kind === "paper" ? int(formData, "paper_id") : null;
  const looseId = kind === "loose" ? int(formData, "loose_material_id") : null;
  const reels = kind === "paper" ? int(formData, "reels") : null;
  const qty = num(formData, "qty");
  const rate = num(formData, "rate") ?? 0;

  if (!poId || !qty || qty <= 0) {
    return { error: "Enter quantity greater than zero." };
  }
  if (!paperId && !looseId) {
    return { error: "Choose a paper spec or loose material." };
  }

  const supabase = await db();
  const { error } = await supabase.from("purchase_order_lines").insert({
    po_id: poId,
    paper_id: paperId,
    loose_material_id: looseId,
    reels,
    qty,
    rate,
  });

  if (error) return { error: cleanError(error, "Could not add PO line.") };

  revalidateAll();
  revalidatePath(`/purchase/${poId}`);
  return { ok: "Line added." };
}

export async function updatePoLineAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const poId = int(formData, "po_id");
  const lineId = int(formData, "line_id");
  const reels = optStr(formData, "reels") ? int(formData, "reels") : null;
  const qty = num(formData, "qty");
  const rate = num(formData, "rate") ?? 0;

  if (!lineId || !qty || qty <= 0) {
    return { error: "Quantity must be greater than zero." };
  }

  const supabase = await db();
  const { error } = await supabase
    .from("purchase_order_lines")
    .update({ reels, qty, rate })
    .eq("id", lineId);

  if (error) return { error: cleanError(error, "Could not update PO line.") };

  revalidateAll();
  if (poId) revalidatePath(`/purchase/${poId}`);
  return { ok: "Line updated." };
}

export async function deletePoLineAction(formData: FormData): Promise<void> {
  const poId = int(formData, "po_id");
  const lineId = int(formData, "line_id");
  if (!poId || !lineId) return;

  const supabase = await db();
  const { error } = await supabase
    .from("purchase_order_lines")
    .delete()
    .eq("id", lineId);

  if (error) {
    redirect(`/purchase/${poId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidateAll();
  revalidatePath(`/purchase/${poId}`);
  redirect(`/purchase/${poId}?ok=Line+removed`);
}

export async function approveSupplierPoAction(formData: FormData): Promise<void> {
  const poId = int(formData, "po_id");
  if (!poId) return;

  const supabase = await db();
  const { error } = await supabase
    .from("purchase_orders")
    .update({ status: "approved" })
    .eq("id", poId);

  if (error) {
    redirect(`/purchase/${poId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidateAll();
  revalidatePath(`/purchase/${poId}`);
  redirect(`/purchase/${poId}?ok=PO+approved+by+owner`);
}

export async function markSupplierPoSentAction(formData: FormData): Promise<void> {
  const poId = int(formData, "po_id");
  if (!poId) return;

  const supabase = await db();
  const { error } = await supabase
    .from("purchase_orders")
    .update({ status: "sent" })
    .eq("id", poId);

  if (error) {
    redirect(`/purchase/${poId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidateAll();
  revalidatePath(`/purchase/${poId}`);
  redirect(`/purchase/${poId}?ok=PO+marked+as+sent`);
}

export async function cancelSupplierPoAction(formData: FormData): Promise<void> {
  const poId = int(formData, "po_id");
  if (!poId) return;

  const supabase = await db();
  const { error } = await supabase
    .from("purchase_orders")
    .update({ status: "cancelled" })
    .eq("id", poId);

  if (error) {
    redirect(`/purchase/${poId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidateAll();
  revalidatePath(`/purchase/${poId}`);
  redirect(`/purchase/${poId}?ok=PO+cancelled`);
}

export async function addSupplierInvoiceAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const me = await getMe();
  if (!canViewFull(me?.role)) {
    return { error: "Only Owner or Management can manage supplier invoices and payables." };
  }
  const poId = int(formData, "po_id");
  const invoiceNo = str(formData, "invoice_no");
  const invoiceDate = str(formData, "invoice_date");
  const dueDate = str(formData, "due_date");
  const amount = num(formData, "amount");
  const paidAmount = num(formData, "paid_amount") ?? 0;
  const file = formData.get("file");

  if (!poId || !invoiceNo || !invoiceDate || !dueDate || amount === null || amount < 0) {
    return { error: "Enter invoice number, invoice date, payment deadline, and amount." };
  }
  if (paidAmount < 0 || paidAmount > amount) {
    return { error: "Paid amount must be between 0 and the invoice amount." };
  }

  const supabase = await db();
  let filePath: string | null = null;
  let fileName: string | null = null;

  if (file instanceof File && file.size > 0) {
    if (file.size > 10 * 1024 * 1024) {
      return { error: "Invoice attachment must be 10 MB or smaller." };
    }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const objectPath = `po-${poId}/${Date.now()}-${safeName}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { error: uploadErr } = await supabase.storage
      .from("invoices")
      .upload(objectPath, bytes, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });

    if (uploadErr) {
      return { error: cleanError(uploadErr, "Failed to upload invoice file.") };
    }

    filePath = objectPath;
    fileName = file.name;
  }

  const { data: inserted, error } = await supabase
    .from("supplier_invoices")
    .insert({
      po_id: poId,
      invoice_no: invoiceNo,
      invoice_date: invoiceDate,
      due_date: dueDate,
      amount,
      paid_amount: paidAmount,
      file_path: filePath,
      file_name: fileName,
    })
    .select("id")
    .single();

  if (error) return { error: cleanError(error, "Could not save invoice.") };

  let warn: string | undefined;
  if (inserted?.id) {
    const { data: pay } = await supabase
      .from("v_payables")
      .select("invoice_no, payable_amount, due_date, days_left, is_alert")
      .eq("invoice_id", inserted.id)
      .maybeSingle();
    if (pay?.is_alert) {
      const timing =
        pay.days_left < 0
          ? `${Math.abs(pay.days_left)}d overdue`
          : pay.days_left === 0
          ? "due today"
          : `due in ${pay.days_left}d`;
      warn = `Payment deadline alert: ${pay.invoice_no} (${formatRupee(pay.payable_amount)}) is ${timing} (${formatDate(pay.due_date)}).`;
    }
  }

  revalidateAll();
  revalidatePath(`/purchase/${poId}`);
  return { ok: `Invoice ${invoiceNo} added (deadline ${formatDate(dueDate)}).`, warn };
}

export async function recordInvoicePaymentAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const me = await getMe();
  if (!canViewFull(me?.role)) {
    return { error: "Only Owner or Management can update invoice payments and deadlines." };
  }
  const poId = int(formData, "po_id");
  const invoiceId = int(formData, "invoice_id");
  const paidAmount = num(formData, "paid_amount");
  const dueDate = optStr(formData, "due_date");

  if (!invoiceId || paidAmount === null || paidAmount < 0) {
    return { error: "Enter a valid paid amount." };
  }

  const supabase = await db();
  const patch: { paid_amount: number; due_date?: string } = {
    paid_amount: paidAmount,
  };
  if (dueDate) patch.due_date = dueDate;

  const { error } = await supabase
    .from("supplier_invoices")
    .update(patch)
    .eq("id", invoiceId);

  if (error) return { error: cleanError(error, "Could not update payment.") };

  const { data: pay } = await supabase
    .from("v_payables")
    .select("invoice_no, payable_amount, due_date, days_left, is_alert")
    .eq("invoice_id", invoiceId)
    .maybeSingle();

  let warn: string | undefined;
  if (pay?.is_alert) {
    const timing =
      pay.days_left < 0
        ? `${Math.abs(pay.days_left)}d overdue`
        : pay.days_left === 0
        ? "due today"
        : `due in ${pay.days_left}d`;
    warn = `Payment deadline alert: ${pay.invoice_no} (${formatRupee(pay.payable_amount)}) is ${timing} (${formatDate(pay.due_date)}).`;
  }

  revalidateAll();
  if (poId) revalidatePath(`/purchase/${poId}`);
  return {
    ok: pay
      ? `Updated — ${formatRupee(pay.payable_amount)} payable (deadline ${formatDate(pay.due_date)}).`
      : "Invoice marked fully paid.",
    warn,
  };
}

export async function receiveGoodsAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const poId = int(formData, "po_id");
  const receivedDate = str(formData, "received_date");
  const notes = str(formData, "notes");
  const linesRaw = str(formData, "lines_json");

  if (!poId || !receivedDate) {
    return { error: "Select a receipt date." };
  }

  let lines: Array<{
    po_line_id: number;
    reels: number;
    qty: number;
    status: GrnLineStatus;
    remarks: string;
  }> = [];
  try {
    lines = JSON.parse(linesRaw);
  } catch {
    return { error: "Invalid receipt lines." };
  }

  for (const l of lines) {
    if (l.status !== "ok" && l.remarks.trim().length === 0) {
      return {
        error: "Enter a remark explaining the problem for every non-OK line.",
      };
    }
  }

  const supabase = await db();
  const { error } = await supabase.rpc("receive_goods", {
    p_po_id: poId,
    p_received_date: receivedDate,
    p_notes: notes,
    p_lines: lines,
  });

  if (error) return { error: cleanError(error, "Could not record goods receipt.") };

  revalidateAll();
  revalidatePath(`/purchase/${poId}`);
  redirect(`/purchase/${poId}?ok=Goods+receipt+recorded`);
}

export async function resolveTicketAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ticketId = int(formData, "ticket_id");
  const resolutionRemarks = str(formData, "resolution_remarks");

  if (!ticketId || !resolutionRemarks) {
    return { error: "Enter resolution remarks before closing this ticket." };
  }

  const supabase = await db();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub ?? null;

  const { error } = await supabase
    .from("tickets")
    .update({
      status: "resolved",
      resolution_remarks: resolutionRemarks,
      resolved_at: new Date().toISOString(),
      resolved_by: userId,
    })
    .eq("id", ticketId);

  if (error) return { error: cleanError(error, "Could not resolve ticket.") };

  revalidateAll();
  redirect(`/tickets?ok=${encodeURIComponent(`Ticket #${ticketId} resolved.`)}`);
}

// ---------------------------------------------------------------------------
// Prototype Utility
// ---------------------------------------------------------------------------

export async function resetPrototypeAction(formData: FormData): Promise<void> {
  void formData;
  const supabase = await db();
  const { error } = await supabase.rpc("reset_operational_data");
  if (error) {
    redirect(`/more?error=${encodeURIComponent(error.message)}`);
  }
  revalidateAll(true);
  redirect("/more?ok=Prototype+reset+to+baseline+seed");
}

export async function seedDemoDataAction(formData: FormData): Promise<void> {
  void formData;
  const supabase = await db();
  const { error } = await supabase.rpc("seed_demo_data");
  if (error) {
    redirect(`/more?error=${encodeURIComponent(error.message)}`);
  }
  revalidateAll(true);
  redirect("/?ok=Sample+demo+data+loaded");
}
