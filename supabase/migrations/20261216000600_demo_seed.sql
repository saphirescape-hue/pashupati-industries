-- Add order_id to v_job_cards (appended at end) and create Owner-only seed_demo_data() RPC

CREATE OR REPLACE VIEW public.v_job_cards
WITH (security_invoker = true) AS
WITH produced AS (
  SELECT job_card_id, COALESCE(SUM(qty), 0)::integer AS produced_qty
  FROM public.fg_moves
  WHERE job_card_id IS NOT NULL AND reason = 'production'
  GROUP BY job_card_id
),
issued AS (
  SELECT job_card_id, ROUND(COALESCE(SUM(COALESCE(kg, 0)), 0), 2) AS paper_issued_kg
  FROM public.reel_moves
  WHERE job_card_id IS NOT NULL AND direction = 'used'
  GROUP BY job_card_id
),
open_stages AS (
  SELECT job_card_id, true AS has_open_stage
  FROM public.job_stage_logs
  WHERE ended_at IS NULL
  GROUP BY job_card_id
),
short_layers AS (
  SELECT job_card_id, COUNT(*)::integer AS short_layers_count
  FROM public.v_job_material_check
  WHERE kg_short > 0
  GROUP BY job_card_id
)
SELECT
  jc.id,
  jc.order_line_id,
  so.po_no,
  c.name AS customer_name,
  pl.unit AS plant_unit,
  pl.section AS plant_section,
  jc.item_id,
  i.code AS item_code,
  i.description AS item_description,
  i.bundle_size,
  jc.qty,
  jc.status,
  jc.completed_at,
  jc.created_at,
  COALESCE(p.produced_qty, 0)::integer AS produced_qty,
  COALESCE(iss.paper_issued_kg, 0) AS paper_issued_kg,
  COALESCE(os.has_open_stage, false) AS has_open_stage,
  COALESCE(sl.short_layers_count, 0)::integer AS short_layers_count,
  so.id AS order_id
FROM public.job_cards jc
JOIN public.items i ON i.id = jc.item_id
LEFT JOIN public.sales_order_lines sol ON sol.id = jc.order_line_id
LEFT JOIN public.sales_orders so ON so.id = sol.order_id
LEFT JOIN public.customers c ON c.id = so.customer_id
LEFT JOIN public.plants pl ON pl.id = so.plant_id
LEFT JOIN produced p ON p.job_card_id = jc.id
LEFT JOIN issued iss ON iss.job_card_id = jc.id
LEFT JOIN open_stages os ON os.job_card_id = jc.id
LEFT JOIN short_layers sl ON sl.job_card_id = jc.id;

CREATE OR REPLACE FUNCTION public.seed_demo_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_alkem_id bigint;
  v_zydus_id bigint;
  v_pl_alk_u2_gen bigint;
  v_pl_alk_u3_wfi bigint;
  v_pl_zyd_u1 bigint;
  v_pl_zyd_u2 bigint;

  -- Papers
  p_18_100_36 bigint;
  p_18_100_42 bigint;
  p_18_120_38 bigint;
  p_18_120_44 bigint;
  p_20_150_36 bigint;
  p_20_150_42 bigint;
  p_20_180_40 bigint;
  p_20_180_44 bigint;
  p_20_200_40 bigint;
  p_20_200_48 bigint;

  -- Loose materials
  v_lm_wire bigint;
  v_lm_gum bigint;
  v_lm_ink bigint;

  -- Suppliers
  v_sup_shree bigint;
  v_sup_navrang bigint;
  v_sup_gujpack bigint;

  -- Items
  v_it_alk_100 bigint;
  v_it_alk_wfi bigint;
  v_it_alk_beta bigint;
  v_it_zyd_tab bigint;
  v_it_zyd_syr bigint;

  -- Orders & order lines
  v_ord_zyd_old bigint;
  v_ord_alk_1042 bigint;
  v_ord_zyd_881 bigint;
  v_ord_alk_1055 bigint;
  v_ol_zyd_old bigint;
  v_ol_alk_1042_1 bigint;
  v_ol_zyd_881_2 bigint;
  v_ol_alk_1055_1 bigint;

  -- Jobs
  v_jc1 bigint;
  v_jc2 bigint;
  v_jc3 bigint;
  v_log_id bigint;

  -- Purchase orders & lines
  v_po1 bigint;
  v_po2 bigint;
  v_po3 bigint;
  v_pol1_1 bigint;
  v_pol1_2 bigint;
BEGIN
  IF public.my_role() IS DISTINCT FROM 'owner'::public.user_role THEN
    RAISE EXCEPTION 'Only the owner can load sample demo data.';
  END IF;

  -- Start from clean PRD baseline (2 customers, 13 plants, 7 machines, 54 papers, 225 unweighed reels)
  PERFORM public.reset_operational_data();

  -- Set realistic Bundling multiplier (1 counter pulse = 1 bundle of 50 boxes)
  UPDATE public.machines SET pcs_per_pulse = 50 WHERE stage = 'bundling';

  -- Resolve customers & delivery plants
  SELECT id INTO v_alkem_id FROM public.customers WHERE name = 'Alkem';
  SELECT id INTO v_zydus_id FROM public.customers WHERE name = 'Zydus';

  SELECT id INTO v_pl_alk_u2_gen FROM public.plants
    WHERE customer_id = v_alkem_id AND unit = 'Unit 2' AND section = 'General';
  SELECT id INTO v_pl_alk_u3_wfi FROM public.plants
    WHERE customer_id = v_alkem_id AND unit = 'Unit 3' AND section = 'W.F.I';
  SELECT id INTO v_pl_zyd_u1 FROM public.plants
    WHERE customer_id = v_zydus_id AND unit = 'Unit 1' AND section IS NULL;
  SELECT id INTO v_pl_zyd_u2 FROM public.plants
    WHERE customer_id = v_zydus_id AND unit = 'Unit 2' AND section IS NULL;

  -- Resolve 10 active Kraft paper specs
  SELECT id INTO p_18_100_36 FROM public.papers WHERE bf = 18 AND gsm = 100 AND width_inch = 36.0;
  SELECT id INTO p_18_100_42 FROM public.papers WHERE bf = 18 AND gsm = 100 AND width_inch = 42.0;
  SELECT id INTO p_18_120_38 FROM public.papers WHERE bf = 18 AND gsm = 120 AND width_inch = 38.0;
  SELECT id INTO p_18_120_44 FROM public.papers WHERE bf = 18 AND gsm = 120 AND width_inch = 44.0;
  SELECT id INTO p_20_150_36 FROM public.papers WHERE bf = 20 AND gsm = 150 AND width_inch = 36.0;
  SELECT id INTO p_20_150_42 FROM public.papers WHERE bf = 20 AND gsm = 150 AND width_inch = 42.0;
  SELECT id INTO p_20_180_40 FROM public.papers WHERE bf = 20 AND gsm = 180 AND width_inch = 40.0;
  SELECT id INTO p_20_180_44 FROM public.papers WHERE bf = 20 AND gsm = 180 AND width_inch = 44.0;
  SELECT id INTO p_20_200_40 FROM public.papers WHERE bf = 20 AND gsm = 200 AND width_inch = 40.0;
  SELECT id INTO p_20_200_48 FROM public.papers WHERE bf = 20 AND gsm = 200 AND width_inch = 48.0;

  -- Weigh 10 active paper specs (leaving 44 specs unweighed to reflect live transition from Excel)
  PERFORM public.weigh_unweighed_reels(p_18_100_36, 1450);
  PERFORM public.weigh_unweighed_reels(p_18_100_42, 1320);
  PERFORM public.weigh_unweighed_reels(p_18_120_38, 1650);
  PERFORM public.weigh_unweighed_reels(p_18_120_44, 1580);
  PERFORM public.weigh_unweighed_reels(p_20_150_36, 1820);
  PERFORM public.weigh_unweighed_reels(p_20_150_42, 1760);
  PERFORM public.weigh_unweighed_reels(p_20_180_40, 1520);
  PERFORM public.weigh_unweighed_reels(p_20_180_44, 1480);
  PERFORM public.weigh_unweighed_reels(p_20_200_40, 1640);
  PERFORM public.weigh_unweighed_reels(p_20_200_48, 1740);

  -- Record prior week usage on the two 40" heavy Kraft specs so they sit in Low Stock (< 500 kg)
  PERFORM public.record_reel_move(p_20_180_40, 'used', '2026-12-18', 3, 1200, 'Prior week W.F.I heavy carton run');
  PERFORM public.record_reel_move(p_20_200_40, 'used', '2026-12-19', 4, 1350, 'Prior week export shipper run');

  -- Loose materials
  INSERT INTO public.loose_materials (name, size_inch, unit)
  VALUES ('Stitching Wire', '20 SWG', 'kg') RETURNING id INTO v_lm_wire;
  INSERT INTO public.loose_materials (name, size_inch, unit)
  VALUES ('Corrugation Gum Powder', NULL, 'kg') RETURNING id INTO v_lm_gum;
  INSERT INTO public.loose_materials (name, size_inch, unit)
  VALUES ('Flexo Printing Ink (Black)', NULL, 'nos') RETURNING id INTO v_lm_ink;

  PERFORM public.record_loose_move(v_lm_wire, 'in', '2026-12-16', 85, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_wire, 'used', '2026-12-19', 25, 'Stitching line issue');
  PERFORM public.record_loose_move(v_lm_gum, 'in', '2026-12-16', 250, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_gum, 'used', '2026-12-20', 90, 'Corrugation & pasting batch');
  PERFORM public.record_loose_move(v_lm_ink, 'in', '2026-12-16', 20, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_ink, 'used', '2026-12-20', 6, 'RS4 printing runs');

  -- Suppliers
  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Shree Krishna Kraft Mills', 'sales@shreekrishnakraft.in', '98250 41209', '18 BF & 20 BF Kraft paper reels')
  RETURNING id INTO v_sup_shree;

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Navrang Paper & Board Co.', 'orders@navrangpaper.in', '98241 77810', 'High-GSM 180/200 Kraft reels')
  RETURNING id INTO v_sup_navrang;

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Gujarat Packaging Consumables', 'dispatch@gujpack.in', '97260 33194', 'Stitching wire, gum powder, flexo ink')
  RETURNING id INTO v_sup_gujpack;

  -- 5 Pharma Shipper Box Items & Recipes
  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size)
  VALUES ('ALK-100ML-5P', 'Alkem 100 ml Bottle Shipper', 5, 420, 310, 240, 34.50, 50)
  RETURNING id INTO v_it_alk_100;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_alk_100, 1, p_20_180_44, 145),
    (v_it_alk_100, 2, p_18_100_42, 115),
    (v_it_alk_100, 3, p_18_120_44, 120);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size)
  VALUES ('ALK-WFI-10L', 'Alkem W.F.I 10L Heavy Shipper', 5, 480, 360, 320, 52.00, 10)
  RETURNING id INTO v_it_alk_wfi;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_alk_wfi, 1, p_20_200_40, 220),
    (v_it_alk_wfi, 2, p_20_180_40, 195),
    (v_it_alk_wfi, 3, p_18_120_38, 140);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size)
  VALUES ('ALK-BETA-500', 'Alkem Beta Capsule Master Carton', 5, 390, 290, 220, 29.00, 50)
  RETURNING id INTO v_it_alk_beta;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_alk_beta, 1, p_20_150_36, 130),
    (v_it_alk_beta, 2, p_18_100_36, 105);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size)
  VALUES ('ZYD-TAB-500', 'Zydus Tablet Strip Shipper', 3, 360, 260, 210, 22.50, 50)
  RETURNING id INTO v_it_zyd_tab;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_zyd_tab, 1, p_20_150_42, 125),
    (v_it_zyd_tab, 2, p_18_100_42, 95);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size)
  VALUES ('ZYD-SYR-200', 'Zydus 200 ml Syrup Carton', 5, 450, 340, 270, 38.00, 50)
  RETURNING id INTO v_it_zyd_syr;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_zyd_syr, 1, p_20_200_48, 170),
    (v_it_zyd_syr, 2, p_18_120_44, 130);

  -- Opening finished-goods stock
  PERFORM public.adjust_fg_stock(v_it_zyd_tab, 2000, 'opening', 'Opening finished-goods stock');
  PERFORM public.adjust_fg_stock(v_it_alk_beta, 400, 'opening', 'Opening finished-goods stock');

  -- 4 Customer POs
  v_ord_zyd_old := public.create_customer_order(
    'ZYD/2026/0860',
    '2026-12-12',
    v_zydus_id,
    v_pl_zyd_u2,
    'Completed earlier dispatch lot',
    jsonb_build_array(jsonb_build_object('item_id', v_it_zyd_tab, 'qty', 800))
  );

  v_ord_alk_1042 := public.create_customer_order(
    'ALK/2026/1042',
    '2026-12-18',
    v_alkem_id,
    v_pl_alk_u2_gen,
    'Monthly General block supply — partial dispatch allowed',
    jsonb_build_array(
      jsonb_build_object('item_id', v_it_alk_100, 'qty', 1200),
      jsonb_build_object('item_id', v_it_alk_beta, 'qty', 1400)
    )
  );

  v_ord_zyd_881 := public.create_customer_order(
    'ZYD/2026/0881',
    '2026-12-19',
    v_zydus_id,
    v_pl_zyd_u1,
    'Deliver tablet cartons today; syrup cartons by Friday',
    jsonb_build_array(
      jsonb_build_object('item_id', v_it_zyd_tab, 'qty', 1000),
      jsonb_build_object('item_id', v_it_zyd_syr, 'qty', 1500)
    )
  );

  v_ord_alk_1055 := public.create_customer_order(
    'ALK/2026/1055',
    '2026-12-20',
    v_alkem_id,
    v_pl_alk_u3_wfi,
    'Heavy 20 BF Kraft required for 10L W.F.I bottles',
    jsonb_build_array(jsonb_build_object('item_id', v_it_alk_wfi, 'qty', 2500))
  );

  SELECT id INTO v_ol_zyd_old FROM public.sales_order_lines WHERE order_id = v_ord_zyd_old LIMIT 1;
  SELECT id INTO v_ol_alk_1042_1 FROM public.sales_order_lines WHERE order_id = v_ord_alk_1042 AND item_id = v_it_alk_100;
  SELECT id INTO v_ol_zyd_881_2 FROM public.sales_order_lines WHERE order_id = v_ord_zyd_881 AND item_id = v_it_zyd_syr;
  SELECT id INTO v_ol_alk_1055_1 FROM public.sales_order_lines WHERE order_id = v_ord_alk_1055 LIMIT 1;

  -- JC-1: Completed production run for ALK-100ML-5P (1,250 pcs -> FG)
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (v_ol_alk_1042_1, v_it_alk_100, 1250, 'draft', auth.uid())
  RETURNING id INTO v_jc1;

  PERFORM public.start_job_card(v_jc1);
  PERFORM public.issue_recipe_paper(v_jc1);

  v_log_id := public.start_stage(v_jc1, 'corrugation', NULL);
  PERFORM public.end_stage(v_log_id, 1265, 10, NULL);
  v_log_id := public.start_stage(v_jc1, 'paper_cutting', 2200);
  PERFORM public.end_stage(v_log_id, NULL, 5, 3465);
  v_log_id := public.start_stage(v_jc1, 'pasting', 6100);
  PERFORM public.end_stage(v_log_id, NULL, 5, 7360);
  v_log_id := public.start_stage(v_jc1, 'rs4_printing', 10500);
  PERFORM public.end_stage(v_log_id, NULL, 3, 11755);
  v_log_id := public.start_stage(v_jc1, 'stitching', NULL);
  PERFORM public.end_stage(v_log_id, 1250, 2, NULL);
  v_log_id := public.start_stage(v_jc1, 'bundling', 100);
  PERFORM public.end_stage(v_log_id, NULL, 0, 125);
  PERFORM public.finish_job(v_jc1, 1250);

  -- Dispatches (automatically deduct FG stock via trigger)
  PERFORM public.dispatch_order_line(v_ol_zyd_old, '2026-12-15', 800, 'CH-2026-109');
  PERFORM public.dispatch_order_line(v_ol_alk_1042_1, '2026-12-19', 400, 'CH-2026-118');

  -- JC-2: Currently IN PRODUCTION (Stage 5 RS4 & Printing actively running!)
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (v_ol_zyd_881_2, v_it_zyd_syr, 1500, 'draft', auth.uid())
  RETURNING id INTO v_jc2;

  PERFORM public.start_job_card(v_jc2);
  PERFORM public.issue_recipe_paper(v_jc2);

  v_log_id := public.start_stage(v_jc2, 'corrugation', NULL);
  PERFORM public.end_stage(v_log_id, 1525, 10, NULL);
  v_log_id := public.start_stage(v_jc2, 'paper_cutting', 4100);
  PERFORM public.end_stage(v_log_id, NULL, 5, 5625);
  v_log_id := public.start_stage(v_jc2, 'pasting', 8200);
  PERFORM public.end_stage(v_log_id, NULL, 5, 9720);
  v_log_id := public.start_stage(v_jc2, 'rotary', NULL);
  PERFORM public.end_stage(v_log_id, 1510, 5, NULL);
  -- Leave Stage 5 open & live on RS4 & Printing Machine
  PERFORM public.start_stage(v_jc2, 'rs4_printing', 12400);

  -- JC-3: WAITING FOR MATERIAL (260 kg short on 200 GSM 40", 167.5 kg short on 180 GSM 40")
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (v_ol_alk_1055_1, v_it_alk_wfi, 2500, 'draft', auth.uid())
  RETURNING id INTO v_jc3;

  PERFORM public.start_job_card(v_jc3);

  -- JC-4: Draft make-for-stock job card (all paper OK)
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (NULL, v_it_alk_100, 600, 'draft', auth.uid());

  -- PP-1: Partially received supplier PO with rate_issue ticket + partially paid invoice
  INSERT INTO public.purchase_orders (supplier_id, status, created_by)
  VALUES (v_sup_shree, 'draft', auth.uid())
  RETURNING id INTO v_po1;

  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate)
  VALUES (v_po1, p_20_180_44, 3, 1000, 44.00)
  RETURNING id INTO v_pol1_1;

  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate)
  VALUES (v_po1, p_18_120_44, 2, 600, 38.00)
  RETURNING id INTO v_pol1_2;

  UPDATE public.purchase_orders SET status = 'approved' WHERE id = v_po1;
  UPDATE public.purchase_orders SET status = 'sent' WHERE id = v_po1;

  PERFORM public.receive_goods(
    v_po1,
    '2026-12-20',
    'Truck GJ-01-BX-4418 — balance 1 reel of 120 GSM due tomorrow',
    jsonb_build_array(
      jsonb_build_object(
        'po_line_id', v_pol1_1,
        'reels', 3,
        'qty', 1000,
        'status', 'rate_issue',
        'remarks', 'Billed at ₹46/kg instead of agreed ₹44/kg'
      ),
      jsonb_build_object(
        'po_line_id', v_pol1_2,
        'reels', 1,
        'qty', 300,
        'status', 'ok',
        'remarks', '1 reel received in good condition'
      )
    )
  );

  INSERT INTO public.supplier_invoices (po_id, invoice_no, invoice_date, amount, paid_amount, created_by)
  VALUES (v_po1, 'SKKM/26-27/412', '2026-12-20', 58400, 25000, auth.uid());

  -- PP-2: Sent supplier PO for consumables (ready for live GRN demo)
  INSERT INTO public.purchase_orders (supplier_id, status, created_by)
  VALUES (v_sup_gujpack, 'draft', auth.uid())
  RETURNING id INTO v_po2;

  INSERT INTO public.purchase_order_lines (po_id, loose_material_id, qty, rate) VALUES
    (v_po2, v_lm_wire, 50, 115.00),
    (v_po2, v_lm_gum, 150, 48.00);

  UPDATE public.purchase_orders SET status = 'approved' WHERE id = v_po2;
  UPDATE public.purchase_orders SET status = 'sent' WHERE id = v_po2;

  -- PP-3: Draft supplier PO linked to JC-3 shortfall (ready for live Owner-approval demo!)
  INSERT INTO public.purchase_orders (supplier_id, status, job_card_id, created_by)
  VALUES (v_sup_navrang, 'draft', v_jc3, auth.uid())
  RETURNING id INTO v_po3;

  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate) VALUES
    (v_po3, p_20_200_40, 2, 500, 47.00),
    (v_po3, p_20_180_40, 1, 400, 45.00);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seed_demo_data() FROM anon;
