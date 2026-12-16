import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../src/lib/database.types";

function loadEnv() {
  const envPath = resolve(process.cwd(), ".env.local");
  const raw = readFileSync(envPath, "utf8");
  const map: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      map[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
    }
  }
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL || map.NEXT_PUBLIC_SUPABASE_URL,
    anonKey:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      map.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

function makeClient() {
  const { url, anonKey } = loadEnv();
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

describe("Pashupati Full PRD Verification Suite", () => {
  const owner = makeClient();
  const office = makeClient();
  const store = makeClient();
  const floor = makeClient();
  const anon = makeClient();

  beforeAll(async () => {
    const logins = await Promise.all([
      owner.auth.signInWithPassword({
        email: "owner@pashupati.local",
        password: "pashupati123",
      }),
      office.auth.signInWithPassword({
        email: "office@pashupati.local",
        password: "pashupati123",
      }),
      store.auth.signInWithPassword({
        email: "store@pashupati.local",
        password: "pashupati123",
      }),
      floor.auth.signInWithPassword({
        email: "floor@pashupati.local",
        password: "pashupati123",
      }),
    ]);
    for (const res of logins) {
      expect(res.error).toBeNull();
    }

    const resetRes = await owner.rpc("reset_operational_data");
    expect(resetRes.error).toBeNull();
  });

  afterAll(async () => {
    await owner.rpc("reset_operational_data");
  });

  it("enforces anon isolation across every domain table", async () => {
    const tables = [
      "profiles",
      "customers",
      "plants",
      "items",
      "papers",
      "loose_materials",
      "item_papers",
      "suppliers",
      "machines",
      "sales_orders",
      "sales_order_lines",
      "dispatches",
      "job_cards",
      "job_stage_logs",
      "purchase_orders",
      "purchase_order_lines",
      "supplier_invoices",
      "grns",
      "grn_lines",
      "tickets",
      "reel_moves",
      "loose_moves",
      "fg_moves",
    ] as const;

    for (const tbl of tables) {
      const { data, error } = await anon.from(tbl).select("*").limit(5);
      expect(Boolean(error) || (data ?? []).length === 0).toBe(true);
    }
  });

  it("verifies exact PRD baseline seed & width_mm calculation", async () => {
    const [custRes, plantRes, machRes, reelRes, itemRes, suppRes, profRes] =
      await Promise.all([
        owner.from("customers").select("*"),
        owner.from("plants").select("*"),
        owner.from("machines").select("*"),
        owner.from("v_reel_stock").select("*"),
        owner.from("items").select("*"),
        owner.from("suppliers").select("*"),
        owner.from("profiles").select("*"),
      ]);

    expect(custRes.data?.length).toBe(2);
    expect(plantRes.data?.length).toBe(13);
    expect(machRes.data?.length).toBe(7);
    expect(machRes.data?.filter((m) => m.has_counter).length).toBe(4);
    expect(reelRes.data?.length).toBe(54);

    const sample = reelRes.data![0];
    expect(Number(sample.width_mm)).toBeCloseTo(
      Math.round(Number(sample.width_inch) * 25.4 * 10) / 10,
      1
    );

    const totalReels = (reelRes.data ?? []).reduce((s, r) => s + r.reels_balance, 0);
    const totalUnweighed = (reelRes.data ?? []).reduce((s, r) => s + r.reels_unweighed, 0);
    const totalKg = (reelRes.data ?? []).reduce((s, r) => s + Number(r.kg_balance), 0);
    const lowCount = (reelRes.data ?? []).filter((r) => r.is_low).length;

    expect(totalReels).toBe(225);
    expect(totalUnweighed).toBe(225);
    expect(totalKg).toBe(0);
    expect(lowCount).toBe(0);

    expect(itemRes.data?.length).toBe(0);
    expect(suppRes.data?.length).toBe(0);
    expect(profRes.data?.length).toBe(4);
  });

  it("enforces owner-only role, machine, reset, and profile self-update protections", async () => {
    const { data: ownerUser } = await owner.auth.getUser();
    const { data: officeUser } = await office.auth.getUser();

    // Non-owner cannot change roles, machine pulse, or reset operational data
    for (const nonOwner of [office, store, floor]) {
      const r1 = await nonOwner.rpc("set_role", {
        p_user: officeUser.user!.id,
        p_role: "owner",
      });
      expect(r1.error).not.toBeNull();

      const r2 = await nonOwner.rpc("update_machine_pulse", {
        p_machine_id: 7,
        p_pcs_per_pulse: 2,
      });
      expect(r2.error).not.toBeNull();

      const r3 = await nonOwner.rpc("reset_operational_data");
      expect(r3.error).not.toBeNull();
    }

    // Office cannot directly escalate own role in profiles table
    const selfEscalate = await office
      .from("profiles")
      .update({ role: "owner" })
      .eq("id", officeUser.user!.id);
    expect(selfEscalate.error).not.toBeNull();

    // Owner cannot demote self
    const selfDemote = await owner.rpc("set_role", {
      p_user: ownerUser.user!.id,
      p_role: "office",
    });
    expect(selfDemote.error).not.toBeNull();

    // Owner can update another user's role and restore it
    const promote = await owner.rpc("set_role", {
      p_user: officeUser.user!.id,
      p_role: "store",
    });
    expect(promote.error).toBeNull();
    const restore = await owner.rpc("set_role", {
      p_user: officeUser.user!.id,
      p_role: "office",
    });
    expect(restore.error).toBeNull();
  });

  it("verifies unweighed reel weighing (Rule 6), over-use blocks, loose stock, and multi-layer same-paper shortfall", async () => {
    const { data: papers } = await owner
      .from("v_reel_stock")
      .select("*")
      .order("paper_id")
      .limit(1);
    const paper = papers![0];

    // Add a second unweighed movement to test Rule 6 across multiple unweighed rows
    const inUnweighed = await store.rpc("record_reel_move", {
      p_paper_id: paper.paper_id,
      p_direction: "in",
      p_move_date: "2026-12-16",
      p_reels: 2,
      p_kg: null,
      p_remarks: "Extra unweighed",
    });
    expect(inUnweighed.error).toBeNull();

    // Over-use by kg refused while unweighed (kg_balance = 0)
    const badUseKg = await store.rpc("record_reel_move", {
      p_paper_id: paper.paper_id,
      p_direction: "used",
      p_move_date: "2026-12-16",
      p_reels: 1,
      p_kg: 100,
      p_remarks: "Should fail",
    });
    expect(badUseKg.error).not.toBeNull();

    // Over-use by reels refused
    const badUseReels = await store.rpc("record_reel_move", {
      p_paper_id: paper.paper_id,
      p_direction: "used",
      p_move_date: "2026-12-16",
      p_reels: 99,
      p_kg: 0,
      p_remarks: "Should fail",
    });
    expect(badUseReels.error).not.toBeNull();

    // Weigh all unweighed rows -> first row gets 250, second gets 0
    const weighRes = await store.rpc("weigh_unweighed_reels", {
      p_paper_id: paper.paper_id,
      p_total_kg: 250,
    });
    expect(weighRes.error).toBeNull();
    expect(weighRes.data).toBe(2);

    const { data: moveRows } = await owner
      .from("reel_moves")
      .select("*")
      .eq("paper_id", paper.paper_id)
      .order("id");
    expect(Number(moveRows![0].kg)).toBe(250);
    expect(Number(moveRows![1].kg)).toBe(0);

    // Since 250 < 500 and reels_unweighed == 0, is_low must now be true (Rule 5)
    const { data: stockAfter } = await owner
      .from("v_reel_stock")
      .select("*")
      .eq("paper_id", paper.paper_id)
      .single();
    expect(stockAfter!.reels_unweighed).toBe(0);
    expect(Number(stockAfter!.kg_balance)).toBe(250);
    expect(stockAfter!.is_low).toBe(true);

    // Multi-layer recipe reusing the same paper (200 + 200 = 400 kg needed vs 250 kg available -> 150 kg short)
    const { data: multiItem } = await owner
      .from("items")
      .insert({ code: "MULTI-SAME-3P", ply: 3, rate: 18, bundle_size: 50 })
      .select("*")
      .single();

    await owner.from("item_papers").insert([
      { item_id: multiItem!.id, layer: 1, paper_id: paper.paper_id, kg_per_1000: 200 },
      { item_id: multiItem!.id, layer: 3, paper_id: paper.paper_id, kg_per_1000: 200 },
    ]);

    const { data: job } = await owner
      .from("job_cards")
      .insert({ item_id: multiItem!.id, qty: 1000 })
      .select("*")
      .single();

    const { data: matRows } = await owner
      .from("v_job_material_check")
      .select("*")
      .eq("job_card_id", job!.id)
      .order("layer");
    const totalShort = (matRows ?? []).reduce((s, r) => s + Number(r.kg_short), 0);
    expect(totalShort).toBe(150);

    const { data: jStatus } = await owner.rpc("start_job_card", { p_job_id: job!.id });
    expect(jStatus).toBe("awaiting_material");

    // Loose material ledger + over-use block
    const { data: loose } = await owner
      .from("loose_materials")
      .insert({ name: "Stitching Wire", size_inch: "2 mm", unit: "nos" })
      .select("*")
      .single();
    await store.rpc("record_loose_move", {
      p_loose_material_id: loose!.id,
      p_direction: "in",
      p_move_date: "2026-12-16",
      p_qty: 10,
      p_remarks: "Opening",
    });
    const badLoose = await store.rpc("record_loose_move", {
      p_loose_material_id: loose!.id,
      p_direction: "used",
      p_move_date: "2026-12-16",
      p_qty: 12,
      p_remarks: "Too much",
    });
    expect(badLoose.error).not.toBeNull();
  });

  it("verifies full sales, recipe-less job, concurrent machine lock, purchasing, storage, GRN & ticket rules", async () => {
    await owner.rpc("reset_operational_data");

    const { data: supplier } = await owner
      .from("suppliers")
      .insert({ name: "Shree Kraft Mills", email: "sales@shreekraft.in" })
      .select("*")
      .single();

    const { data: papers } = await owner
      .from("v_reel_stock")
      .select("*")
      .order("paper_id")
      .limit(2);
    const paper1 = papers![0];
    const paper2 = papers![1];

    const { data: item } = await owner
      .from("items")
      .insert({
        code: "ALK-TEST-50",
        description: "Test Pharma Shipper",
        ply: 5,
        length_mm: 400,
        width_mm: 300,
        height_mm: 200,
        rate: 32,
        bundle_size: 50,
      })
      .select("*")
      .single();

    await owner.from("item_papers").insert({
      item_id: item!.id,
      layer: 1,
      paper_id: paper1.paper_id,
      kg_per_1000: 200,
    });

    // Item with NO recipe starts straight into in_production (Rule 7)
    const { data: noRecipeItem } = await owner
      .from("items")
      .insert({ code: "NO-RECIPE", ply: 3, rate: 10, bundle_size: 10 })
      .select("*")
      .single();
    const { data: nrJob } = await owner
      .from("job_cards")
      .insert({ item_id: noRecipeItem!.id, qty: 100 })
      .select("*")
      .single();
    const { data: nrStatus } = await owner.rpc("start_job_card", { p_job_id: nrJob!.id });
    expect(nrStatus).toBe("in_production");

    // Duplicate item on same PO refused; mismatched customer/plant refused
    const { data: plants } = await owner.from("plants").select("*").order("id");
    const alkemPlant = plants!.find((p) => p.unit === "Unit 1")!;
    const otherCustPlant = plants!.find((p) => p.customer_id !== alkemPlant.customer_id)!;

    const badPlantOrd = await office.rpc("create_customer_order", {
      p_po_no: "BAD-1",
      p_po_date: "2026-12-16",
      p_customer_id: alkemPlant.customer_id,
      p_plant_id: otherCustPlant.id,
      p_notes: "",
      p_lines: [{ item_id: item!.id, qty: 100 }],
    });
    expect(badPlantOrd.error).not.toBeNull();

    const dupItemOrd = await office.rpc("create_customer_order", {
      p_po_no: "BAD-2",
      p_po_date: "2026-12-16",
      p_customer_id: alkemPlant.customer_id,
      p_plant_id: alkemPlant.id,
      p_notes: "",
      p_lines: [
        { item_id: item!.id, qty: 100 },
        { item_id: item!.id, qty: 200 },
      ],
    });
    expect(dupItemOrd.error).not.toBeNull();

    const { data: orderId } = await office.rpc("create_customer_order", {
      p_po_no: "ALK-9001",
      p_po_date: "2026-12-16",
      p_customer_id: alkemPlant.customer_id,
      p_plant_id: alkemPlant.id,
      p_notes: "Urgent",
      p_lines: [{ item_id: item!.id, qty: 1000 }],
    });

    // Duplicate PO no for same customer refused
    const dupPo = await office.rpc("create_customer_order", {
      p_po_no: "ALK-9001",
      p_po_date: "2026-12-16",
      p_customer_id: alkemPlant.customer_id,
      p_plant_id: alkemPlant.id,
      p_notes: "",
      p_lines: [{ item_id: item!.id, qty: 50 }],
    });
    expect(dupPo.error).not.toBeNull();

    // Update item rate afterward -> existing PO line rate stays 32 (Requirement S4)
    await owner.from("items").update({ rate: 45 }).eq("id", item!.id);
    const { data: orderLines } = await owner
      .from("v_order_lines")
      .select("*")
      .eq("order_id", orderId!);
    const orderLine = orderLines![0];
    expect(Number(orderLine.rate)).toBe(32);

    // Job Card & Shortfall (200 kg short)
    const { data: job } = await owner
      .from("job_cards")
      .insert({
        order_line_id: orderLine.order_line_id,
        item_id: item!.id,
        qty: 1000,
      })
      .select("*")
      .single();

    const { data: startedStatus } = await office.rpc("start_job_card", {
      p_job_id: job!.id,
    });
    expect(startedStatus).toBe("awaiting_material");

    // Empty PO cannot be approved (P4)
    const { data: emptyPo } = await office
      .from("purchase_orders")
      .insert({ supplier_id: supplier!.id })
      .select("*")
      .single();
    const approveEmpty = await owner
      .from("purchase_orders")
      .update({ status: "approved" })
      .eq("id", emptyPo!.id);
    expect(approveEmpty.error).not.toBeNull();

    // Short paper PO -> add second line -> Office blocked from approve -> Owner approves -> lines locked
    const { data: poId } = await office.rpc("order_short_paper", {
      p_job_id: job!.id,
      p_supplier_id: supplier!.id,
    });

    await office.from("purchase_order_lines").insert({
      po_id: poId!,
      paper_id: paper2.paper_id,
      qty: 100,
      rate: 42,
    });

    const officeApprove = await office
      .from("purchase_orders")
      .update({ status: "approved" })
      .eq("id", poId!);
    expect(officeApprove.error).not.toBeNull();

    const ownerApprove = await owner
      .from("purchase_orders")
      .update({ status: "approved" })
      .eq("id", poId!);
    expect(ownerApprove.error).toBeNull();

    const { data: poLines } = await owner
      .from("v_purchase_lines")
      .select("*")
      .eq("po_id", poId!)
      .order("id");

    // Lock insert, update, AND delete after approval (P2)
    expect(
      (
        await owner.from("purchase_order_lines").insert({
          po_id: poId!,
          paper_id: paper1.paper_id,
          qty: 10,
          rate: 40,
        })
      ).error
    ).not.toBeNull();
    expect(
      (
        await owner
          .from("purchase_order_lines")
          .update({ qty: 999 })
          .eq("id", poLines![0].id)
      ).error
    ).not.toBeNull();
    expect(
      (await owner.from("purchase_order_lines").delete().eq("id", poLines![0].id))
        .error
    ).not.toBeNull();

    await office.from("purchase_orders").update({ status: "sent" }).eq("id", poId!);

    // Non-OK GRN without remark refused (P9)
    const noRemarkGrn = await store.rpc("receive_goods", {
      p_po_id: poId!,
      p_received_date: "2026-12-16",
      p_notes: "",
      p_lines: [
        { po_line_id: poLines![0].id, reels: 0, qty: 100, status: "defect", remarks: "" },
      ],
    });
    expect(noRemarkGrn.error).not.toBeNull();

    // GRN 1: Line 1 rate_issue (100 kg -> stock + ticket), Line 2 defect (50 kg -> NO stock + ticket)
    const grn1 = await store.rpc("receive_goods", {
      p_po_id: poId!,
      p_received_date: "2026-12-16",
      p_notes: "Part truck",
      p_lines: [
        {
          po_line_id: poLines![0].id,
          reels: 1,
          qty: 100,
          status: "rate_issue",
          remarks: "Billed ₹2/kg higher",
        },
        {
          po_line_id: poLines![1].id,
          reels: 1,
          qty: 50,
          status: "defect",
          remarks: "Water damaged",
        },
      ],
    });
    expect(grn1.error).toBeNull();

    // Verify Line 2 defect did NOT add to paper2 stock!
    const { data: p2Stock } = await owner
      .from("v_reel_stock")
      .select("*")
      .eq("paper_id", paper2.paper_id)
      .single();
    expect(Number(p2Stock!.kg_balance)).toBe(0);

    const { data: poAfter1 } = await owner
      .from("v_purchase_orders")
      .select("*")
      .eq("id", poId!)
      .single();
    expect(poAfter1!.status).toBe("partially_received");
    expect(poAfter1!.open_tickets).toBe(2);

    // GRN 2: Receive remaining ordered qty for both lines (100 + 100 = 200 for line 1; 100 for line 2) -> received!
    const grn2 = await store.rpc("receive_goods", {
      p_po_id: poId!,
      p_received_date: "2026-12-16",
      p_notes: "Balance delivery",
      p_lines: [
        { po_line_id: poLines![0].id, reels: 1, qty: 100, status: "ok", remarks: "" },
        { po_line_id: poLines![1].id, reels: 1, qty: 100, status: "ok", remarks: "" },
      ],
    });
    expect(grn2.error).toBeNull();

    const { data: poAfter2 } = await owner
      .from("v_purchase_orders")
      .select("*")
      .eq("id", poId!)
      .single();
    expect(poAfter2!.status).toBe("received");

    // Invoice + storage upload + signed URL + overpayment guard
    const uploadPath = `po-${poId}/${Date.now()}-test-invoice.pdf`;
    const up = await office.storage
      .from("invoices")
      .upload(uploadPath, Buffer.from("%PDF-1.4\nTest\n"), {
        contentType: "application/pdf",
      });
    expect(up.error).toBeNull();
    const signed = await office.storage.from("invoices").createSignedUrl(uploadPath, 60);
    expect(signed.error).toBeNull();
    expect(signed.data?.signedUrl).toContain("token=");

    const invRes = await office
      .from("supplier_invoices")
      .insert({
        po_id: poId!,
        invoice_no: "INV-900",
        invoice_date: "2026-12-16",
        amount: 12000,
        paid_amount: 4000,
        file_path: uploadPath,
        file_name: "test-invoice.pdf",
      })
      .select("*")
      .single();
    expect(invRes.error).toBeNull();

    const overPay = await office
      .from("supplier_invoices")
      .update({ paid_amount: 15000 })
      .eq("id", invRes.data!.id);
    expect(overPay.error).not.toBeNull();

    // Job Card restart -> Issue Paper -> Double issue blocked -> Machine concurrency lock -> Counter math
    await owner.rpc("weigh_unweighed_reels", {
      p_paper_id: paper1.paper_id,
      p_total_kg: 100,
    });
    const { data: restartStatus } = await owner.rpc("start_job_card", {
      p_job_id: job!.id,
    });
    expect(restartStatus).toBe("in_production");

    const issue1 = await store.rpc("issue_recipe_paper", { p_job_id: job!.id });
    expect(issue1.error).toBeNull();
    expect(Number(issue1.data)).toBe(200);
    expect((await store.rpc("issue_recipe_paper", { p_job_id: job!.id })).error).not.toBeNull();
    expect((await owner.rpc("cancel_job_card", { p_job_id: job!.id })).error).not.toBeNull();

    const { data: bundleMach } = await owner
      .from("machines")
      .select("*")
      .eq("stage", "bundling")
      .single();
    await owner.rpc("update_machine_pulse", {
      p_machine_id: bundleMach!.id,
      p_pcs_per_pulse: 2,
    });

    const { data: logId } = await floor.rpc("start_stage", {
      p_job_id: job!.id,
      p_stage: "bundling",
      p_counter_start: 5000,
    });

    // Machine lock: nrJob cannot run bundling at the same time (J8)
    const concurrentTry = await floor.rpc("start_stage", {
      p_job_id: nrJob!.id,
      p_stage: "bundling",
      p_counter_start: 100,
    });
    expect(concurrentTry.error).not.toBeNull();

    // Cannot finish while stage is open (J10)
    expect(
      (await floor.rpc("finish_job", { p_job_id: job!.id, p_good_qty: 990 })).error
    ).not.toBeNull();

    // End < start refused (C9)
    expect(
      (
        await floor.rpc("end_stage", {
          p_log_id: logId!,
          p_good_qty: null,
          p_reject_qty: 10,
          p_counter_end: 4999,
        })
      ).error
    ).not.toBeNull();

    // (5500 - 5000) * 2 - 10 = 990 (C8)
    const goodEnd = await floor.rpc("end_stage", {
      p_log_id: logId!,
      p_good_qty: null,
      p_reject_qty: 10,
      p_counter_end: 5500,
    });
    expect(goodEnd.error).toBeNull();
    expect(goodEnd.data).toBe(990);

    // Stage can run a second time on same job (J6)
    const { data: log2 } = await floor.rpc("start_stage", {
      p_job_id: job!.id,
      p_stage: "bundling",
      p_counter_start: 5500,
    });
    await floor.rpc("end_stage", {
      p_log_id: log2!,
      p_good_qty: 10,
      p_reject_qty: 0,
      p_counter_end: 5505,
    });

    const { data: stageRow } = await owner
      .from("v_job_stages")
      .select("*")
      .eq("job_card_id", job!.id)
      .eq("stage", "bundling")
      .single();
    expect(stageRow!.runs_count).toBe(2);
    expect(stageRow!.good_total).toBe(1000);

    await floor.rpc("finish_job", { p_job_id: job!.id, p_good_qty: 990 });

    // Over-dispatch refused & valid dispatch decrements FG cleanly
    const overDisp = await office.rpc("dispatch_order_line", {
      p_order_line_id: orderLine.order_line_id,
      p_dispatch_date: "2026-12-16",
      p_qty: 995,
      p_challan_no: "CH-1",
    });
    expect(overDisp.error).not.toBeNull();

    const okDisp = await office.rpc("dispatch_order_line", {
      p_order_line_id: orderLine.order_line_id,
      p_dispatch_date: "2026-12-16",
      p_qty: 500,
      p_challan_no: "CH-1",
    });
    expect(okDisp.error).toBeNull();

    const { data: fgRow } = await owner
      .from("v_fg_stock")
      .select("*")
      .eq("item_id", item!.id)
      .single();
    expect(fgRow!.fg_pcs).toBe(490);
    expect(fgRow!.fg_bundles).toBe(9);
  });
});
