-- Real Pasupati Corrugated Industry master data, min 2 reels alert,
-- Corrugation counter enabled, official PCI/RMO/26-27/xxx PO numbers & supplier addresses.

-- 1. Schema updates
ALTER TABLE public.papers
  ALTER COLUMN low_stock_reels SET DEFAULT 2;

UPDATE public.papers
SET low_stock_reels = 2
WHERE low_stock_reels = 3;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT '';

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS po_number text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_purchase_orders_po_number
  ON public.purchase_orders (po_number)
  WHERE po_number IS NOT NULL;

-- Enable counter on Corrugation machine (1 count = 1 sheet of 2-ply paper)
UPDATE public.machines
SET has_counter = true
WHERE stage = 'corrugation';

-- 2. Update v_reel_stock so unused catalog specs (reels_in = 0 & reels_used = 0)
--    don't spam alerts until first stocked/moved, while any stocked spec alerts
--    whenever reels < low_stock_reels (default 2) OR weighed kg < low_stock_kg (default 500).
CREATE OR REPLACE VIEW public.v_reel_stock
WITH (security_invoker = true) AS
SELECT
  p.id AS paper_id,
  p.bf,
  p.gsm,
  p.width_inch,
  p.width_mm,
  p.colour,
  p.low_stock_kg,
  p.active,
  COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE 0 END), 0)::integer AS reels_in,
  COALESCE(SUM(CASE WHEN rm.direction = 'used' THEN rm.reels ELSE 0 END), 0)::integer AS reels_used,
  COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE -rm.reels END), 0)::integer AS reels_balance,
  ROUND(COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN COALESCE(rm.kg, 0) ELSE 0 END), 0), 2) AS kg_in,
  ROUND(COALESCE(SUM(CASE WHEN rm.direction = 'used' THEN COALESCE(rm.kg, 0) ELSE 0 END), 0), 2) AS kg_used,
  ROUND(COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN COALESCE(rm.kg, 0) ELSE -COALESCE(rm.kg, 0) END), 0), 2) AS kg_balance,
  COALESCE(SUM(CASE WHEN rm.direction = 'in' AND rm.kg IS NULL THEN rm.reels ELSE 0 END), 0)::integer AS reels_unweighed,
  (
    (
      COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE 0 END), 0) > 0
      OR COALESCE(SUM(CASE WHEN rm.direction = 'used' THEN rm.reels ELSE 0 END), 0) > 0
    )
    AND (
      (
        p.low_stock_kg > 0
        AND COALESCE(SUM(CASE WHEN rm.direction = 'in' AND rm.kg IS NULL THEN rm.reels ELSE 0 END), 0) = 0
        AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN COALESCE(rm.kg, 0) ELSE -COALESCE(rm.kg, 0) END), 0) < p.low_stock_kg
      )
      OR (
        p.low_stock_reels > 0
        AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE -rm.reels END), 0) < p.low_stock_reels
      )
    )
  ) AS is_low,
  p.low_stock_reels,
  (
    (
      COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE 0 END), 0) > 0
      OR COALESCE(SUM(CASE WHEN rm.direction = 'used' THEN rm.reels ELSE 0 END), 0) > 0
    )
    AND p.low_stock_kg > 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' AND rm.kg IS NULL THEN rm.reels ELSE 0 END), 0) = 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN COALESCE(rm.kg, 0) ELSE -COALESCE(rm.kg, 0) END), 0) < p.low_stock_kg
  ) AS is_low_kg,
  (
    (
      COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE 0 END), 0) > 0
      OR COALESCE(SUM(CASE WHEN rm.direction = 'used' THEN rm.reels ELSE 0 END), 0) > 0
    )
    AND p.low_stock_reels > 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE -rm.reels END), 0) < p.low_stock_reels
  ) AS is_low_reels
FROM public.papers p
LEFT JOIN public.reel_moves rm ON rm.paper_id = p.id
GROUP BY p.id;

-- 3. Append po_number, supplier_address, and approved_by_name to v_purchase_orders
CREATE OR REPLACE VIEW public.v_purchase_orders
WITH (security_invoker = true) AS
WITH lines_agg AS (
  SELECT
    po_id,
    COUNT(*)::integer AS line_count,
    ROUND(COALESCE(SUM(qty * rate), 0), 2) AS order_value
  FROM public.purchase_order_lines
  GROUP BY po_id
),
inv_agg AS (
  SELECT
    po_id,
    ROUND(COALESCE(SUM(amount), 0), 2) AS invoiced_amount,
    ROUND(COALESCE(SUM(paid_amount), 0), 2) AS paid_amount,
    MIN(due_date) FILTER (WHERE ROUND(amount - paid_amount, 2) > 0) AS next_due_date,
    MIN((due_date - (now() AT TIME ZONE 'Asia/Kolkata')::date)::integer)
      FILTER (WHERE ROUND(amount - paid_amount, 2) > 0) AS min_days_left,
    COUNT(*) FILTER (
      WHERE ROUND(amount - paid_amount, 2) > 0
        AND due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date
    )::integer AS overdue_invoices,
    COUNT(*) FILTER (
      WHERE ROUND(amount - paid_amount, 2) > 0
        AND due_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date
        AND due_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date + 3
    )::integer AS due_soon_invoices
  FROM public.supplier_invoices
  GROUP BY po_id
),
tkt_agg AS (
  SELECT
    g.po_id,
    COUNT(*)::integer AS open_tickets
  FROM public.tickets t
  JOIN public.grn_lines gl ON gl.id = t.grn_line_id
  JOIN public.grns g ON g.id = gl.grn_id
  WHERE t.status = 'open'
  GROUP BY g.po_id
)
SELECT
  po.id,
  po.supplier_id,
  s.name AS supplier_name,
  s.email AS supplier_email,
  s.phone AS supplier_phone,
  po.status,
  po.job_card_id,
  po.approved_by,
  po.approved_at,
  po.sent_at,
  po.created_at,
  COALESCE(la.line_count, 0)::integer AS line_count,
  COALESCE(la.order_value, 0) AS order_value,
  COALESCE(ia.invoiced_amount, 0) AS invoiced_amount,
  COALESCE(ia.paid_amount, 0) AS paid_amount,
  ROUND(COALESCE(ia.invoiced_amount, 0) - COALESCE(ia.paid_amount, 0), 2) AS payable_amount,
  COALESCE(ta.open_tickets, 0)::integer AS open_tickets,
  ia.next_due_date,
  ia.min_days_left,
  COALESCE(ia.overdue_invoices, 0)::integer AS overdue_invoices,
  COALESCE(ia.due_soon_invoices, 0)::integer AS due_soon_invoices,
  COALESCE(NULLIF(trim(po.po_number), ''), 'PCI/RMO/26-27/' || lpad(po.id::text, 3, '0')) AS po_number,
  s.address AS supplier_address,
  ap.full_name AS approved_by_name
FROM public.purchase_orders po
JOIN public.suppliers s ON s.id = po.supplier_id
LEFT JOIN public.profiles ap ON ap.id = po.approved_by
LEFT JOIN lines_agg la ON la.po_id = po.id
LEFT JOIN inv_agg ia ON ia.po_id = po.id
LEFT JOIN tkt_agg ta ON ta.po_id = po.id;

-- Append paper spec details to v_purchase_lines so printable matrix PO can pivot Reel Width x BF/GSM cleanly
CREATE OR REPLACE VIEW public.v_purchase_lines
WITH (security_invoker = true) AS
WITH rec AS (
  SELECT
    po_line_id,
    ROUND(COALESCE(SUM(CASE WHEN status IN ('ok', 'rate_issue') THEN qty ELSE 0 END), 0), 2) AS received_qty,
    COALESCE(SUM(CASE WHEN status IN ('ok', 'rate_issue') THEN reels ELSE 0 END), 0)::integer AS received_reels
  FROM public.grn_lines
  GROUP BY po_line_id
)
SELECT
  pol.id,
  pol.po_id,
  pol.paper_id,
  pol.loose_material_id,
  CASE
    WHEN p.id IS NOT NULL THEN
      p.bf || ' BF · ' || p.gsm || ' GSM · ' || trim(to_char(p.width_inch, 'FM999990.##')) || '″ ' || p.colour
    ELSE
      lm.name || COALESCE(' (' || lm.size_inch || ')', '')
  END AS material_name,
  CASE WHEN p.id IS NOT NULL THEN 'kg' ELSE lm.unit END AS unit,
  pol.reels,
  pol.qty,
  pol.rate,
  ROUND(pol.qty * pol.rate, 2) AS line_value,
  COALESCE(r.received_qty, 0) AS received_qty,
  COALESCE(r.received_reels, 0)::integer AS received_reels,
  p.bf AS paper_bf,
  p.gsm AS paper_gsm,
  p.width_inch AS paper_width_inch
FROM public.purchase_order_lines pol
LEFT JOIN public.papers p ON p.id = pol.paper_id
LEFT JOIN public.loose_materials lm ON lm.id = pol.loose_material_id
LEFT JOIN rec r ON r.po_line_id = pol.id;

-- Append po_number to v_tickets
CREATE OR REPLACE VIEW public.v_tickets
WITH (security_invoker = true) AS
SELECT
  t.id,
  t.grn_line_id,
  g.id AS grn_id,
  g.po_id,
  po.supplier_id,
  s.name AS supplier_name,
  pl.material_name,
  pl.unit,
  gl.qty AS received_qty,
  gl.reels AS received_reels,
  t.issue,
  t.status,
  t.remarks,
  t.resolution_remarks,
  t.resolved_at,
  t.resolved_by,
  pr.full_name AS resolved_by_name,
  t.created_at,
  COALESCE(NULLIF(trim(po.po_number), ''), 'PCI/RMO/26-27/' || lpad(po.id::text, 3, '0')) AS po_number
FROM public.tickets t
JOIN public.grn_lines gl ON gl.id = t.grn_line_id
JOIN public.grns g ON g.id = gl.grn_id
JOIN public.purchase_orders po ON po.id = g.po_id
JOIN public.suppliers s ON s.id = po.supplier_id
JOIN public.v_purchase_lines pl ON pl.id = gl.po_line_id
LEFT JOIN public.profiles pr ON pr.id = t.resolved_by;

-- Append po_number to v_payables
CREATE OR REPLACE VIEW public.v_payables
WITH (security_invoker = true) AS
SELECT
  si.id AS invoice_id,
  si.po_id,
  po.supplier_id,
  s.name AS supplier_name,
  si.invoice_no,
  si.invoice_date,
  si.due_date,
  si.amount,
  si.paid_amount,
  ROUND(si.amount - si.paid_amount, 2) AS payable_amount,
  (si.due_date - (now() AT TIME ZONE 'Asia/Kolkata')::date)::integer AS days_left,
  CASE
    WHEN si.due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'overdue'
    WHEN si.due_date = (now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'due_today'
    WHEN si.due_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date + 3 THEN 'due_soon'
    ELSE 'ok'
  END AS urgency,
  (si.due_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date + 3) AS is_alert,
  COALESCE(NULLIF(trim(po.po_number), ''), 'PCI/RMO/26-27/' || lpad(po.id::text, 3, '0')) AS po_number
FROM public.supplier_invoices si
JOIN public.purchase_orders po ON po.id = si.po_id
JOIN public.suppliers s ON s.id = po.supplier_id
WHERE ROUND(si.amount - si.paid_amount, 2) > 0;

-- 4. Update reset_operational_data() with ALL real client masters:
--    3 customers / 9 units, 7 suppliers, 72 Kraft paper specs (54 opening + 18 PO widths),
--    4 loose materials, and all 168 real box/plate/partition items from StkGrpSum_Split.
CREATE OR REPLACE FUNCTION public.reset_operational_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF public.my_role() IS DISTINCT FROM 'owner'::public.user_role THEN
    RAISE EXCEPTION 'Only the owner can reset prototype data.';
  END IF;

  TRUNCATE TABLE
    public.stock_notifications,
    public.tickets,
    public.grn_lines,
    public.grns,
    public.supplier_invoices,
    public.purchase_order_lines,
    public.purchase_orders,
    public.job_stage_logs,
    public.job_cards,
    public.dispatches,
    public.sales_order_lines,
    public.sales_orders,
    public.fg_moves,
    public.loose_moves,
    public.reel_moves,
    public.item_papers,
    public.items,
    public.loose_materials,
    public.suppliers,
    public.papers,
    public.plants,
    public.customers
  RESTART IDENTITY CASCADE;

  UPDATE public.machines SET pcs_per_pulse = 1 WHERE id > 0;
  UPDATE public.machines SET has_counter = true WHERE stage = 'corrugation';

  -- Real Major Customers (3) & 9 Delivery Units
  INSERT INTO public.customers (name)
  VALUES
    ('Alkem Health Science'),
    ('Zydus Wellness Products Limited'),
    ('SBL Pvt. Limited');

  WITH cust AS (SELECT id, name FROM public.customers)
  INSERT INTO public.plants (customer_id, unit, section)
  VALUES
    ((SELECT id FROM cust WHERE name = 'Alkem Health Science'), 'Unit-1', NULL),
    ((SELECT id FROM cust WHERE name = 'Alkem Health Science'), 'Unit-2', 'W.F.I'),
    ((SELECT id FROM cust WHERE name = 'Alkem Health Science'), 'Unit-2', 'Beta'),
    ((SELECT id FROM cust WHERE name = 'Alkem Health Science'), 'Unit-2', 'General'),
    ((SELECT id FROM cust WHERE name = 'Alkem Health Science'), 'Unit-3', NULL),
    ((SELECT id FROM cust WHERE name = 'Alkem Health Science'), 'Unit-V', NULL),
    ((SELECT id FROM cust WHERE name = 'Zydus Wellness Products Limited'), 'Unit-1', NULL),
    ((SELECT id FROM cust WHERE name = 'Zydus Wellness Products Limited'), 'Unit-2', NULL),
    ((SELECT id FROM cust WHERE name = 'SBL Pvt. Limited'), 'Main', NULL);

  -- Real Suppliers (7)
  INSERT INTO public.suppliers (name, supplies, address)
  VALUES
    ('KRAFT CORPORATION', 'Reel (Paper)', E'C-118, Ground Floor,\nLajpat Nagar – II,\nNew Delhi – 110024'),
    ('KRAFT INDIA', 'Reel (Paper)', ''),
    ('KANHA PAPER MILL', 'Reel (Paper)', ''),
    ('MANISHA SALES', 'Wire', ''),
    ('SANJEEVANI GUM UDYOG', 'Gum', ''),
    ('VIJAY ENTERPRISES', 'Strapping Rolls', ''),
    ('ASHOK SALES', 'Oil, Mobile', '');

  -- Real Loose Materials (matching suppliers)
  INSERT INTO public.loose_materials (name, size_inch, unit, min_stock_qty)
  VALUES
    ('Stitching Wire', '20 SWG', 'kg', 40),
    ('Corrugation Gum Powder', NULL, 'kg', 100),
    ('Strapping Rolls', NULL, 'rolls', 10),
    ('Machine Oil & Mobile', NULL, 'ltr', 20);

  -- Paper Specs: 54 RM Stock Register specs (with 225 opening unweighed reels) + 18 PO widths (0 opening)
  WITH specs (bf, gsm, width_inch, reels) AS (
    VALUES
      -- 18 BF · 100 GSM
      (18, 100, 28.0, 4), (18, 100, 30.0, 5), (18, 100, 32.0, 4), (18, 100, 34.0, 4),
      (18, 100, 36.0, 5), (18, 100, 38.0, 4), (18, 100, 40.0, 5), (18, 100, 42.0, 4),
      (18, 100, 46.0, 4), (18, 100, 50.0, 4), (18, 100, 56.0, 3),
      -- 18 BF · 120 GSM (original 11 + 11 widths from PCI/RMO/26-27/047)
      (18, 120, 27.0, 4), (18, 120, 28.0, 0), (18, 120, 29.0, 4), (18, 120, 31.0, 0),
      (18, 120, 32.0, 5), (18, 120, 33.0, 0), (18, 120, 35.0, 4), (18, 120, 36.0, 0),
      (18, 120, 37.0, 0), (18, 120, 38.0, 5), (18, 120, 38.5, 0), (18, 120, 39.5, 0),
      (18, 120, 40.0, 5), (18, 120, 42.0, 0), (18, 120, 43.0, 0), (18, 120, 43.5, 0),
      (18, 120, 44.0, 5), (18, 120, 48.0, 4), (18, 120, 51.5, 0), (18, 120, 52.0, 4),
      (18, 120, 56.0, 4), (18, 120, 60.0, 4),
      -- 20 BF · 150 GSM (original 11 + 4 widths from PCI/RMO/26-27/047)
      (20, 150, 28.0, 4), (20, 150, 31.0, 4), (20, 150, 34.0, 4), (20, 150, 36.0, 5),
      (20, 150, 38.5, 0), (20, 150, 39.0, 4), (20, 150, 40.5, 0), (20, 150, 42.0, 5),
      (20, 150, 45.0, 4), (20, 150, 47.5, 0), (20, 150, 48.0, 4), (20, 150, 51.0, 0),
      (20, 150, 52.0, 4), (20, 150, 58.0, 4), (20, 150, 62.0, 3),
      -- 20 BF · 180 GSM (original 11 + 3 widths from PCI/RMO/26-27/047)
      (20, 180, 27.0, 4), (20, 180, 30.0, 4), (20, 180, 33.0, 4), (20, 180, 36.0, 4),
      (20, 180, 38.5, 0), (20, 180, 40.0, 5), (20, 180, 40.5, 0), (20, 180, 44.0, 4),
      (20, 180, 47.0, 4), (20, 180, 50.0, 4), (20, 180, 51.0, 0), (20, 180, 54.0, 4),
      (20, 180, 58.0, 4), (20, 180, 62.0, 3),
      -- 20 BF · 200 GSM
      (20, 200, 28.0, 4), (20, 200, 32.0, 4), (20, 200, 36.0, 5), (20, 200, 40.0, 5),
      (20, 200, 44.0, 4), (20, 200, 48.0, 4), (20, 200, 52.0, 4), (20, 200, 56.0, 4),
      (20, 200, 60.0, 4), (20, 200, 62.0, 4)
  ),
  ins_papers AS (
    INSERT INTO public.papers (bf, gsm, width_inch, colour, low_stock_kg, low_stock_reels)
    SELECT bf, gsm, width_inch, 'Kraft', 500, 2 FROM specs
    RETURNING id, bf, gsm, width_inch
  )
  INSERT INTO public.reel_moves (paper_id, direction, move_date, reels, kg, remarks)
  SELECT
    ip.id,
    'in',
    '2026-12-16'::date,
    s.reels,
    NULL,
    'Opening stock (RM Stock Register)'
  FROM ins_papers ip
  JOIN specs s
    ON s.bf = ip.bf
    AND s.gsm = ip.gsm
    AND s.width_inch = ip.width_inch
  WHERE s.reels > 0;

  -- All 168 Real Box, Plate & Partition Items from StkGrpSum_Split
  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size, min_stock_pcs)
  VALUES
    ('1200000400', '5PLY BOX OF SIZE 515X315X380MM', 5, 515, 315, 380, 0, 10, 0),
    ('1200000414', '5PLY BOX OF SIZE 530X320X340MM', 5, 530, 320, 340, 0, 10, 0),
    ('1200000423', '5PLY BOX OF SIZE 540X290X286MM', 5, 540, 290, 286, 0, 10, 0),
    ('1200000446', '5PLY BOX OF SIZE 570X245X383MM', 5, 570, 245, 383, 0, 10, 0),
    ('1200000447', '5PLY BOX OF 570X245X383MM', 5, 570, 245, 383, 0, 10, 0),
    ('1200000491', '5PLY BOX OF SIZE 635X318X370MM', 5, 635, 318, 370, 0, 10, 0),
    ('1200000506', '5PLY BOX OF SIZE 677X310X315MM', 5, 677, 310, 315, 0, 10, 0),
    ('1200000566', '5PLY PLATE OF SIZE 270X255MM', 5, 270, 255, NULL, 0, 50, 0),
    ('1200000577', '5PLY BOX HEPARIN OF SIZE 470X325X140MM', 5, 470, 325, 140, 0, 10, 0),
    ('1200000629', '7PLY BOX OF SIZE 525X390X330MM', 7, 525, 390, 330, 0, 10, 0),
    ('1200000673', '7PLY BOX OF SIZE 580X290X130MM', 7, 580, 290, 130, 0, 10, 0),
    ('1200010627', '5PLY BOX OF SIZE 442X293X186MM', 5, 442, 293, 186, 0, 10, 0),
    ('1200011175', '5PLY BOX OF SIZE 314X292X316MM', 5, 314, 292, 316, 0, 10, 0),
    ('1200011487', '5PLY BOX OF SIZE 440X230X350MM', 5, 440, 230, 350, 0, 10, 0),
    ('1200011984', '5PLY BOX OF SIZE 465X435X255MM', 5, 465, 435, 255, 0, 10, 0),
    ('1200013044', '5PLY BOX OF SIZE 400X345X180MM', 5, 400, 345, 180, 0, 10, 0),
    ('1200013185', '5PLY BOX OF 442X293X186MM', 5, 442, 293, 186, 0, 10, 0),
    ('2019685', '3PLY INNER BOX OF SIZE 270X160X138MM', 3, 270, 160, 138, 0, 50, 0),
    ('2019690', '5PLY OUTER BOX OF SIZE 330X280X290MM', 5, 330, 280, 290, 0, 10, 0),
    ('2022233', '3PLY BOX OF SIZE 222X222X148MM', 3, 222, 222, 148, 0, 50, 0),
    ('2043821', '5PLY BOX OF SIZE 465X465X320MM', 5, 465, 465, 320, 0, 10, 0),
    ('2043851', '3PLY BOX OF SIZE 263X198X118MM', 3, 263, 198, 118, 0, 50, 0),
    ('2043852', '5PLY BOX OF SIZE 546X416X260MM', 5, 546, 416, 260, 0, 10, 0),
    ('2043855', '5PLY BOX OF SIZE 215X215X175MM', 5, 215, 215, 175, 0, 10, 0),
    ('2044351', '5PLY OUTER BOX OF SIZE 461X461X196MM', 5, 461, 461, 196, 0, 10, 0),
    ('2054930', 'SF PC 100G PLATE', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2058987', 'EY SCRUB 100G + LCFW 50G FR PLATE', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2059502', 'EY 50G CC NCREAM/SCRUB PLATE', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2059753', '3PLY INNER PLATE', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2059754', '5PLY CROSS PARTITION', 5, NULL, NULL, NULL, 0, 50, 0),
    ('2065915', '3PLY GAP PLATE OF SF NATURA POWDER', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2071957', '3PLY PLATE FOR SF GREEN 200G', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2073507', 'SF GREEN PC 400G PLATE', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2074040', 'COMBO OF 5PLY BOX AND 4+1 Pcs GAP PLATE', 5, NULL, NULL, NULL, 0, 50, 0),
    ('2074169', 'SF GREEN 110P X 12 TRAY EXP PLATE', 3, NULL, NULL, NULL, 0, 50, 0),
    ('2074855', '5PLY OUTER BOX OF SIZE 453X340X160MM', 5, 453, 340, 160, 0, 10, 0),
    ('2074869', '3PLY GAP PLATE OF SIZE 485X365MM', 3, 485, 365, NULL, 0, 50, 0),
    ('2075020', '5PLY BOX OF SIZE 490X370X355MM', 5, 490, 370, 355, 0, 10, 0),
    ('2075332', '3PLY BOX OF SIZE 220X160X165MM', 3, 220, 160, 165, 0, 50, 0),
    ('2075334', '3PLY BOX OF SIZE 170X120X220MM', 3, 170, 120, 220, 0, 50, 0),
    ('2075336', '5PLY BOX OF SIZE 460X340X175MM', 5, 460, 340, 175, 0, 10, 0),
    ('2075338', '5PLY BOX OF SIZE 515X360X230MM', 5, 515, 360, 230, 0, 10, 0),
    ('PM 8530', '3 PLY GAP PLATE (410*310)MM', 3, 410, 310, NULL, 0, 50, 0),
    ('BOX-5P-370X260X180', '5PLY BOX OF SIZE 370X260X180MM', 5, 370, 260, 180, 0, 10, 0),
    ('BOX-5P-470X320X250', '5PLY BOX OF SIZE 470X320X250MM', 5, 470, 320, 250, 0, 10, 0),
    ('PX9309', '7 PLY NS IV INFUSION 100ML (370*290*300)MM', 7, 370, 290, 300, 0, 10, 0),
    ('PMCBMC1024', 'C/BOX 8X12X25GM', 5, NULL, NULL, NULL, 0, 10, 0),
    ('KP-ACB-65.1X77.5-250G-25.2', 'Kraft Board 65.1x77.5 250G 25.2', 3, NULL, NULL, NULL, 0, 50, 0),
    ('KP-OGB-65.1X77.5-250G-25.2', 'KP-OGB Board 65.1x77.5 250G 25.2', 3, NULL, NULL, NULL, 0, 50, 0),
    ('PM8593', '5 PLY GAP PLATE', 5, NULL, NULL, NULL, 0, 50, 0),
    ('PM8778', '3PLY PLATE OF SIZE 363X233MM', 3, 363, 233, NULL, 0, 50, 0),
    ('PM8785', '3PLY PLATE OF SIZE 390X240MM', 3, 390, 240, NULL, 0, 50, 0),
    ('PM9064', '3PLY PARTITION OF SIZE 380X295MM', 3, 380, 295, NULL, 0, 50, 0),
    ('PM9304', '5PLY PLATE 350X280MM', 5, 350, 280, NULL, 0, 50, 0),
    ('PMCBMC1160', 'C/BOX FORT/PLUS HAIR OIL# 48X100ML', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX10023', '7PLY BOX OF SIZE 340X320X325MM', 7, 340, 320, 325, 0, 10, 0),
    ('PX10034', '5PLY BOX OF SIZE 470X270X260MM', 5, 470, 270, 260, 0, 10, 0),
    ('PX10044', '7PLY BOX OF SIZE 360X300X200MM', 7, 360, 300, 200, 0, 10, 0),
    ('PX10073', '5PLY BOX OF SIZE 390X305X300MM', 5, 390, 305, 300, 0, 10, 0),
    ('PX10138', '5PLY BOX OF SIZE 425X345X425MM', 5, 425, 345, 425, 0, 10, 0),
    ('PX10139', '5PLY BOX OF SIZE 445X340X195MM BS 12.5', 5, 445, 340, 195, 0, 10, 0),
    ('PX10140', '5PLY BOX OF SIZE 500X440X230MM', 5, 500, 440, 230, 0, 10, 0),
    ('PX10141', '5PLY BOX OF SIZE 425X345X425MM (BS 12.5)', 5, 425, 345, 425, 0, 10, 0),
    ('PX10186', '5PLY BOX OF SIZE 360X300X200MM', 5, 360, 300, 200, 0, 10, 0),
    ('PX10189', '5PLY BOX OF SIZE 500X210X280MM(BS12.5)', 5, 500, 210, 280, 0, 10, 0),
    ('PX10191', '5PLY BOX OF SIZE 370X235X235MM', 5, 370, 235, 235, 0, 10, 0),
    ('PX10193', '5PLY BOX OF SIZE 450X340X150MM', 5, 450, 340, 150, 0, 10, 0),
    ('PX10198', '5PLY BOX OF SIZE 400X240X205MM', 5, 400, 240, 205, 0, 10, 0),
    ('PX10199', '5PLY BOX OF SIZE 340X320X310MM', 5, 340, 320, 310, 0, 10, 0),
    ('PX10204', '5PLY BOX OF SIZE 440X370X200MM', 5, 440, 370, 200, 0, 10, 0),
    ('PX10239-01', 'ALKEMERO 1GM INJ BOX', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX10240-01', 'ALKEMERO SB 1.5GM INJ BOX', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX10243-01', 'ALKEMERO 0.5GM INJ BOX', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX10325', '5PLY BOX OF MEROVOLVE 0.5G INJ', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX10326', '5PLY BOX OF MEROVOLVE 1GM INJ', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX10338', '7PLY BOX OF SIZE 340X340X225MM (BS 15) (AWL)', 7, 340, 340, 225, 0, 10, 0),
    ('PX10347', '7PLY BOX OF SIZE 415X355X310MM(AWL)', 7, 415, 355, 310, 0, 10, 0),
    ('PX10351', '5PLY BOX OF SIZE 520X445X320MM(AWL)', 5, 520, 445, 320, 0, 10, 0),
    ('PX10376', '5PLY BOX OF SIZE 420X340X350MM (AWL)', 5, 420, 340, 350, 0, 10, 0),
    ('PX10471', '5PLY BOX OF SIZE 400X320X260MM (AWL)', 5, 400, 320, 260, 0, 10, 0),
    ('PX10472', '5PLY BOX OF SIZE 355X300X295MM', 5, 355, 300, 295, 0, 10, 0),
    ('PX6783', '5PLY BOX OF 500X390X320MM', 5, 500, 390, 320, 0, 10, 0),
    ('PX7336', '3PLY BOX OF 150X120X120MM', 3, 150, 120, 120, 0, 50, 0),
    ('PX7559', '5PLY BOX OF 460X370X270MM', 5, 460, 370, 270, 0, 10, 0),
    ('PX8066', '5PLY BOX OF SIZE 470X320X390MM', 5, 470, 320, 390, 0, 10, 0),
    ('PX8095', '5PLY BOX OF 540X300X455MM', 5, 540, 300, 455, 0, 10, 0),
    ('PX8279', '5 PLY BOX OF SIZE 410X320X320MM', 5, 410, 320, 320, 0, 10, 0),
    ('PX8280', '5PLY BOX OF 470X420X380MM', 5, 470, 420, 380, 0, 10, 0),
    ('PX8338', '5PLY BOX OF SIZE 475X340X355MM', 5, 475, 340, 355, 0, 10, 0),
    ('PX8551', '3PLY BOX OF SIZE 210X210X105MM', 3, 210, 210, 105, 0, 50, 0),
    ('PX8552', '5PLY BOX OF SIZE 440X440X230MM', 5, 440, 440, 230, 0, 10, 0),
    ('PX8593', '5PLY BOX OF 405X350X320MM', 5, 405, 350, 320, 0, 10, 0),
    ('PX8690', '5PLY BOX OF SIZE 470X340X195MM', 5, 470, 340, 195, 0, 10, 0),
    ('PX8759', '5PLY BOX OF 520X320X320MM', 5, 520, 320, 320, 0, 10, 0),
    ('PX8856', '5 PLY PLAIN BOX (PX8856)', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX8980', '5 PLY PLAIN BOX(PX8980)', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX9076', '5PLY BOX OF SIZE 400X325X185MM', 5, 400, 325, 185, 0, 10, 0),
    ('PX9078', '5PLY BOX OF 380X370X295MM', 5, 380, 370, 295, 0, 10, 0),
    ('PX9188', '5PLY BOX OF SIZE 570X390X200', 5, 570, 390, 200, 0, 10, 0),
    ('PX9250', '7 PLY BOX(PX9250)', 7, NULL, NULL, NULL, 0, 10, 0),
    ('PX9251', '5 PLY BOX (PX9251)', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX9267', '5PLY BOX OF SIZE 425X340X195MM', 5, 425, 340, 195, 0, 10, 0),
    ('PX9270', '5 PLY BOX(PX9270)', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX9275', '5PLY BOX OF SIZE 430X305X235MM', 5, 430, 305, 235, 0, 10, 0),
    ('PX9354', '5PLY BOX OF SIZE 20X490X315MM', 5, 20, 490, 315, 0, 10, 0),
    ('PX9364', '5 PLY PLAIN BOX (PX9364)', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX9374', '5 PLY PLAIN BOX(PX9374)440X430X395', 5, 440, 430, 395, 0, 10, 0),
    ('PX9387', '7 PLY PRINTED BOX FOR ALKEM''S NS IV INFUSION 100ML', 7, NULL, NULL, NULL, 0, 10, 0),
    ('PX9388', '7 PLY PRI. BOX METRON IV', 7, NULL, NULL, NULL, 0, 10, 0),
    ('PX9389-01', '7 PLY BOX ALKEM''S DEXTROSE IV', 7, NULL, NULL, NULL, 0, 10, 0),
    ('PX9391', '7PLY BOX OF CIPROKEM IV OF 415X315X315MM', 7, 415, 315, 315, 0, 10, 0),
    ('PX9392', '7PLY PRI. BOX ALCIPRO IV', 7, NULL, NULL, NULL, 0, 10, 0),
    ('PX9397', '5 PLY BOX OF SIZE 300X270X315MM', 5, 300, 270, 315, 0, 10, 0),
    ('PX9404', '5 PLY BOX (PX9404)', 5, NULL, NULL, NULL, 0, 10, 0),
    ('PX9435', '5PLY BOX OF SIZE 520X470X290MM', 5, 520, 470, 290, 0, 10, 0),
    ('PX9441', '5PLY BOX OF 570X430X350MM', 5, 570, 430, 350, 0, 10, 0),
    ('PX9445', '5PLY BOX OF SIZE 420X345X430MM', 5, 420, 345, 430, 0, 10, 0),
    ('PX9452', '5PLY BOX OF SIZE 560X370X395MM', 5, 560, 370, 395, 0, 10, 0),
    ('PX9453', '5PLY BOX OF 420X340X350MM', 5, 420, 340, 350, 0, 10, 0),
    ('PX9482', '5PLY BOX OF SIZE 315X220X245MM', 5, 315, 220, 245, 0, 10, 0),
    ('PX9488', '5PLY BOX OF SIZE 490X305X215MM', 5, 490, 305, 215, 0, 10, 0),
    ('PX9491', '5PLY BOX OF 545X345X340MM', 5, 545, 345, 340, 0, 10, 0),
    ('PX9502', '5PLY BOX OF SIZE 510X340X325MM', 5, 510, 340, 325, 0, 10, 0),
    ('PX9564', '5PLY BOX OF SIZE 570X370X200MM', 5, 570, 370, 200, 0, 10, 0),
    ('PX9582', '5PLY BOX OF SIZE 540X300X465MM', 5, 540, 300, 465, 0, 10, 0),
    ('PX9598', '5PLY BOX OF SIZE 490X340X340MM', 5, 490, 340, 340, 0, 10, 0),
    ('PX9641', '5PLY BOX OF SIZE 470X340X210MM', 5, 470, 340, 210, 0, 10, 0),
    ('PX9659', '5PLY BOX OF SIZE 520X450X360MM', 5, 520, 450, 360, 0, 10, 0),
    ('PX9660', '5PLY BOX OF SIZE 445X380X400MM', 5, 445, 380, 400, 0, 10, 0),
    ('PX9667-02', '5PLY PRI. ALKEMOX CV 625(660X525X470MM)', 5, 660, 525, 470, 0, 10, 0),
    ('PX9670', '7PLY BOX 415X355X310MM', 7, 415, 355, 310, 0, 10, 0),
    ('PX9671', '5PLY BOX OF SIZE 460X320X370MM', 5, 460, 320, 370, 0, 10, 0),
    ('PX9709', '5PLY BOX OF SIZE 560X445X405MM', 5, 560, 445, 405, 0, 10, 0),
    ('PX9710', '5PLY BOX OF SIZE 370X240X240MM', 5, 370, 240, 240, 0, 10, 0),
    ('PX9719', '5PLY BOX OF SIZE 340X340X155MM', 5, 340, 340, 155, 0, 10, 0),
    ('PX9726-01', '7PLY BOX OF SIZE 280X230X150MM(BS 15)', 7, 280, 230, 150, 0, 10, 0),
    ('PX9726', '7PLY BOX OF SIZE 280X230X150MM', 7, 280, 230, 150, 0, 10, 0),
    ('PX9744', '5PLY BOX OF SIZE 470X445X320MM', 5, 470, 445, 320, 0, 10, 0),
    ('PX9747', '5PLY BOX OF SIZE 470X250X240MM', 5, 470, 250, 240, 0, 10, 0),
    ('PX9748', '5PLY SHIPPER OF SIZE 520X445X320MM', 5, 520, 445, 320, 0, 10, 0),
    ('PX9754', '5PLY BOX OF SIZE 495X290X360MM', 5, 495, 290, 360, 0, 10, 0),
    ('PX9776', '5PLY BOX OF SIZE 470X370X220MM', 5, 470, 370, 220, 0, 10, 0),
    ('PX9777', '5PLY BOX OF SIZE 515X470X260MM', 5, 515, 470, 260, 0, 10, 0),
    ('PX9840', '5PLY BOX OF SIZE 540X300X260MM', 5, 540, 300, 260, 0, 10, 0),
    ('PX9843', '5PLY BOX OF SIZE 440X330X300MM', 5, 440, 330, 300, 0, 10, 0),
    ('PX9856', '7PLY BOX OF SIZE 500X210X280MM', 7, 500, 210, 280, 0, 10, 0),
    ('PX9857', '7PLY BOX OF SIZE 305X250X170MM', 7, 305, 250, 170, 0, 10, 0),
    ('PX9858', '7PLY BOX OF SIZE 370X235X235MM', 7, 370, 235, 235, 0, 10, 0),
    ('PX9859', '7PLY BOX OF SIZE 290X290X145MM', 7, 290, 290, 145, 0, 10, 0),
    ('PX9861', '7PLY BOX OF SIZE 450X340X150MM', 7, 450, 340, 150, 0, 10, 0),
    ('PX9866', '7PLY BOX OF SIZE 340X340X255MM', 7, 340, 340, 255, 0, 10, 0),
    ('PX9869', '7PLY BOX OF SIZE 415X220X185MM', 7, 415, 220, 185, 0, 10, 0),
    ('PX9870', '7PLY BOX OF SIZE 400X240X205MM', 7, 400, 240, 205, 0, 10, 0),
    ('PX9873', '7PLY BOX OF SIZE 340X320X310MM', 7, 340, 320, 310, 0, 10, 0),
    ('PX9874', '7PLY BOX OF SIZE 440X230X230MM', 7, 440, 230, 230, 0, 10, 0),
    ('PX9875', '7PLY BOX OF SIZE 500X260X260MM', 7, 500, 260, 260, 0, 10, 0),
    ('PX9877', '7PLY BOX OF SIZE 320X320X150MM', 7, 320, 320, 150, 0, 10, 0),
    ('PX9879', '5PLY BOX OF SIZE 505X285X420MM', 5, 505, 285, 420, 0, 10, 0),
    ('PX9882', '7PLY BOX OF SIZE 440X370X200MM', 7, 440, 370, 200, 0, 10, 0),
    ('PX9888', '7PLY BOX OF SIZE 370X345X210MM', 7, 370, 345, 210, 0, 10, 0),
    ('PX9889', '7PLY BOX OF SIZE 340X340X155M', 7, 340, 340, 155, 0, 10, 0),
    ('PX9896', '7PLY BOX OF SIZE 400X380X320MM', 7, 400, 380, 320, 0, 10, 0),
    ('PX9898', '5PLY BOX OF SIZE 340X320X365MM', 5, 340, 320, 365, 0, 10, 0),
    ('PX9923', '5PLY BOX OF SIZE 540X350X295MM', 5, 540, 350, 295, 0, 10, 0),
    ('PX9976', '7PLY PTD OMEE BOX OF SIZE 545X490X485MM', 7, 545, 490, 485, 0, 10, 0),
    ('PX9998', '5PLY BOX OF SIZE 520X290X325MM', 5, 520, 290, 325, 0, 10, 0),
    ('PX9999', '5PLY BOX OF SIZE 370X365X305MM', 5, 370, 365, 305, 0, 10, 0),
    ('RS SHIPPER BOX', '23"x16"x19"', 5, 584.2, 406.4, 482.6, 0, 10, 0);

  -- Clear any transient notifications from baseline hydration
  DELETE FROM public.stock_notifications;
END;
$$;

-- 5. Update seed_demo_data() using the REAL 168 items, 9 customer units, 7 suppliers,
--    and their real Kraft Corporation PO (PCI/RMO/26-27/047) with all 19 matrix lines!
CREATE OR REPLACE FUNCTION public.seed_demo_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;

  v_alkem_id bigint;
  v_zydus_id bigint;
  v_sbl_id bigint;

  v_pl_alk_u1 bigint;
  v_pl_alk_u2_wfi bigint;
  v_pl_alk_u2_beta bigint;
  v_pl_zyd_u1 bigint;
  v_pl_zyd_u2 bigint;
  v_pl_sbl_main bigint;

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

  v_lm_wire bigint;
  v_lm_gum bigint;
  v_lm_strap bigint;
  v_lm_oil bigint;

  v_sup_kraft_corp bigint;
  v_sup_kanha bigint;
  v_sup_gum bigint;

  v_it_alk_400 bigint;
  v_it_alk_iv bigint;
  v_it_alk_mero bigint;
  v_it_zyd_690 bigint;
  v_it_zyd_020 bigint;
  v_it_sbl_oil bigint;

  v_ord_zyd_old bigint;
  v_ord_alk_1042 bigint;
  v_ord_zyd_881 bigint;
  v_ord_alk_1055 bigint;
  v_ord_sbl_301 bigint;

  v_ol_zyd_old bigint;
  v_ol_alk_1042_1 bigint;
  v_ol_zyd_881_2 bigint;
  v_ol_alk_1055_1 bigint;

  v_jc1 bigint;
  v_jc2 bigint;
  v_jc3 bigint;
  v_log_id bigint;

  v_po1 bigint;
  v_po2 bigint;
  v_po3 bigint;
  v_pol_385_120 bigint;
  v_pol_420_120 bigint;
BEGIN
  IF public.my_role() IS DISTINCT FROM 'owner'::public.user_role THEN
    RAISE EXCEPTION 'Only the owner can load sample demo data.';
  END IF;

  PERFORM public.reset_operational_data();
  -- Bundling default 10 pcs/bundle matching 1BDLx10pcs
  UPDATE public.machines SET pcs_per_pulse = 10 WHERE stage = 'bundling';

  SELECT id INTO v_alkem_id FROM public.customers WHERE name = 'Alkem Health Science';
  SELECT id INTO v_zydus_id FROM public.customers WHERE name = 'Zydus Wellness Products Limited';
  SELECT id INTO v_sbl_id FROM public.customers WHERE name = 'SBL Pvt. Limited';

  SELECT id INTO v_pl_alk_u1 FROM public.plants WHERE customer_id = v_alkem_id AND unit = 'Unit-1';
  SELECT id INTO v_pl_alk_u2_wfi FROM public.plants WHERE customer_id = v_alkem_id AND unit = 'Unit-2' AND section = 'W.F.I';
  SELECT id INTO v_pl_alk_u2_beta FROM public.plants WHERE customer_id = v_alkem_id AND unit = 'Unit-2' AND section = 'Beta';
  SELECT id INTO v_pl_zyd_u1 FROM public.plants WHERE customer_id = v_zydus_id AND unit = 'Unit-1';
  SELECT id INTO v_pl_zyd_u2 FROM public.plants WHERE customer_id = v_zydus_id AND unit = 'Unit-2';
  SELECT id INTO v_pl_sbl_main FROM public.plants WHERE customer_id = v_sbl_id AND unit = 'Main';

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

  -- Weigh 10 active Kraft paper specs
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

  -- Drop 2 active specs to 1 reel (< 2 min reels red alert!) and < 500 kg
  PERFORM public.record_reel_move(p_20_180_40, 'used', v_today - 4, 4, 1200, 'Prior week Alkem W.F.I carton run');
  PERFORM public.record_reel_move(p_20_200_40, 'used', v_today - 3, 4, 1350, 'Prior week 7-ply IV infusion shipper run');

  -- Stock the 4 real loose materials (Strapping Rolls ends at 8 < 10 -> triggers alert!)
  SELECT id INTO v_lm_wire FROM public.loose_materials WHERE name = 'Stitching Wire';
  SELECT id INTO v_lm_gum FROM public.loose_materials WHERE name = 'Corrugation Gum Powder';
  SELECT id INTO v_lm_strap FROM public.loose_materials WHERE name = 'Strapping Rolls';
  SELECT id INTO v_lm_oil FROM public.loose_materials WHERE name = 'Machine Oil & Mobile';

  PERFORM public.record_loose_move(v_lm_wire, 'in', v_today - 6, 85, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_wire, 'used', v_today - 3, 25, 'Stitching line issue');
  PERFORM public.record_loose_move(v_lm_gum, 'in', v_today - 6, 250, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_gum, 'used', v_today - 2, 90, 'Corrugation & pasting batch');
  PERFORM public.record_loose_move(v_lm_strap, 'in', v_today - 6, 14, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_strap, 'used', v_today - 2, 6, 'Bundling line strapping');
  PERFORM public.record_loose_move(v_lm_oil, 'in', v_today - 6, 35, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_oil, 'used', v_today - 2, 5, 'Machine maintenance');

  -- Real suppliers
  SELECT id INTO v_sup_kraft_corp FROM public.suppliers WHERE name = 'KRAFT CORPORATION';
  SELECT id INTO v_sup_kanha FROM public.suppliers WHERE name = 'KANHA PAPER MILL';
  SELECT id INTO v_sup_gum FROM public.suppliers WHERE name = 'SANJEEVANI GUM UDYOG';

  -- Pick 6 real items from their 168-item catalog and attach sample rates, mins & recipes
  SELECT id INTO v_it_alk_400 FROM public.items WHERE code = '1200000400';
  SELECT id INTO v_it_alk_iv FROM public.items WHERE code = 'PX9387';
  SELECT id INTO v_it_alk_mero FROM public.items WHERE code = 'PX10239-01';
  SELECT id INTO v_it_zyd_690 FROM public.items WHERE code = '2019690';
  SELECT id INTO v_it_zyd_020 FROM public.items WHERE code = '2075020';
  SELECT id INTO v_it_sbl_oil FROM public.items WHERE code = 'PMCBMC1160';

  UPDATE public.items SET rate = 38.50, min_stock_pcs = 500 WHERE id = v_it_alk_400;
  UPDATE public.items SET rate = 56.00, min_stock_pcs = 0   WHERE id = v_it_alk_iv;
  UPDATE public.items SET rate = 31.00, min_stock_pcs = 500 WHERE id = v_it_alk_mero;
  UPDATE public.items SET rate = 26.50, min_stock_pcs = 600 WHERE id = v_it_zyd_690;
  UPDATE public.items SET rate = 42.00, min_stock_pcs = 300 WHERE id = v_it_zyd_020;
  UPDATE public.items SET rate = 29.00, min_stock_pcs = 200 WHERE id = v_it_sbl_oil;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_alk_400, 1, p_20_180_44, 145),
    (v_it_alk_400, 2, p_18_100_42, 115),
    (v_it_alk_400, 3, p_18_120_44, 120),
    (v_it_alk_iv, 1, p_20_200_40, 220),
    (v_it_alk_iv, 2, p_20_180_40, 195),
    (v_it_alk_iv, 3, p_18_120_38, 140),
    (v_it_alk_mero, 1, p_20_150_36, 130),
    (v_it_alk_mero, 2, p_18_100_36, 105),
    (v_it_zyd_690, 1, p_20_150_42, 125),
    (v_it_zyd_690, 2, p_18_100_42, 95),
    (v_it_zyd_020, 1, p_20_200_48, 170),
    (v_it_zyd_020, 2, p_18_120_44, 130),
    (v_it_sbl_oil, 1, p_20_150_36, 120),
    (v_it_sbl_oil, 2, p_18_100_36, 95);

  -- Opening FG stock (PX10239-01 at 400 < 500 & 2075020 at 0 < 300 trigger 2 FG low alerts)
  PERFORM public.adjust_fg_stock(v_it_zyd_690, 2000, 'opening', 'Opening finished-goods stock');
  PERFORM public.adjust_fg_stock(v_it_alk_mero, 400, 'opening', 'Opening finished-goods stock');
  PERFORM public.adjust_fg_stock(v_it_sbl_oil, 600, 'opening', 'Opening finished-goods stock');

  -- Customer Orders across Alkem Health Science, Zydus Wellness, and SBL Pvt. Limited
  v_ord_zyd_old := public.create_customer_order(
    'ZYD/26-27/0860',
    v_today - 10,
    v_zydus_id,
    v_pl_zyd_u2,
    'Completed earlier dispatch lot',
    jsonb_build_array(jsonb_build_object('item_id', v_it_zyd_690, 'qty', 800))
  );

  v_ord_alk_1042 := public.create_customer_order(
    'ALK/26-27/1042',
    v_today - 4,
    v_alkem_id,
    v_pl_alk_u1,
    'Monthly Unit-1 supply — partial dispatch allowed',
    jsonb_build_array(
      jsonb_build_object('item_id', v_it_alk_400, 'qty', 1200),
      jsonb_build_object('item_id', v_it_alk_mero, 'qty', 1400)
    )
  );

  v_ord_zyd_881 := public.create_customer_order(
    'ZYD/26-27/0881',
    v_today - 3,
    v_zydus_id,
    v_pl_zyd_u1,
    'Deliver outer boxes today; 490x370x355 cartons by Friday',
    jsonb_build_array(
      jsonb_build_object('item_id', v_it_zyd_690, 'qty', 1000),
      jsonb_build_object('item_id', v_it_zyd_020, 'qty', 1500)
    )
  );

  v_ord_alk_1055 := public.create_customer_order(
    'ALK/26-27/1055',
    v_today - 2,
    v_alkem_id,
    v_pl_alk_u2_wfi,
    '7-ply printed NS IV Infusion 100ml boxes',
    jsonb_build_array(jsonb_build_object('item_id', v_it_alk_iv, 'qty', 2500))
  );

  v_ord_sbl_301 := public.create_customer_order(
    'SBL/26-27/0301',
    v_today - 1,
    v_sbl_id,
    v_pl_sbl_main,
    'Hair oil carton lot — ready in FG stock',
    jsonb_build_array(jsonb_build_object('item_id', v_it_sbl_oil, 'qty', 500))
  );

  SELECT id INTO v_ol_zyd_old FROM public.sales_order_lines WHERE order_id = v_ord_zyd_old LIMIT 1;
  SELECT id INTO v_ol_alk_1042_1 FROM public.sales_order_lines WHERE order_id = v_ord_alk_1042 AND item_id = v_it_alk_400;
  SELECT id INTO v_ol_zyd_881_2 FROM public.sales_order_lines WHERE order_id = v_ord_zyd_881 AND item_id = v_it_zyd_020;
  SELECT id INTO v_ol_alk_1055_1 FROM public.sales_order_lines WHERE order_id = v_ord_alk_1055 LIMIT 1;

  -- JC-1: Completed job (uses Corrugation counter as well!)
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (v_ol_alk_1042_1, v_it_alk_400, 1250, 'draft', auth.uid())
  RETURNING id INTO v_jc1;

  PERFORM public.start_job_card(v_jc1);
  PERFORM public.issue_recipe_paper(v_jc1);

  v_log_id := public.start_stage(v_jc1, 'corrugation', 1000);
  PERFORM public.end_stage(v_log_id, NULL, 10, 2275);
  v_log_id := public.start_stage(v_jc1, 'paper_cutting', 2200);
  PERFORM public.end_stage(v_log_id, NULL, 5, 3465);
  v_log_id := public.start_stage(v_jc1, 'pasting', 6100);
  PERFORM public.end_stage(v_log_id, NULL, 5, 7360);
  v_log_id := public.start_stage(v_jc1, 'rs4_printing', 10500);
  PERFORM public.end_stage(v_log_id, NULL, 3, 11755);
  v_log_id := public.start_stage(v_jc1, 'stitching', NULL);
  PERFORM public.end_stage(v_log_id, 1250, 2, NULL);
  v_log_id := public.start_stage(v_jc1, 'bundling', 200);
  PERFORM public.end_stage(v_log_id, NULL, 0, 325);
  PERFORM public.finish_job(v_jc1, 1250);

  PERFORM public.dispatch_order_line(v_ol_zyd_old, v_today - 7, 800, 'CH-26-109');
  PERFORM public.dispatch_order_line(v_ol_alk_1042_1, v_today - 3, 400, 'CH-26-118');

  -- JC-2: Live on RS4 & Printing right now
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (v_ol_zyd_881_2, v_it_zyd_020, 1500, 'draft', auth.uid())
  RETURNING id INTO v_jc2;

  PERFORM public.start_job_card(v_jc2);
  PERFORM public.issue_recipe_paper(v_jc2);

  v_log_id := public.start_stage(v_jc2, 'corrugation', 3000);
  PERFORM public.end_stage(v_log_id, NULL, 10, 4535);
  v_log_id := public.start_stage(v_jc2, 'paper_cutting', 4100);
  PERFORM public.end_stage(v_log_id, NULL, 5, 5625);
  v_log_id := public.start_stage(v_jc2, 'pasting', 8200);
  PERFORM public.end_stage(v_log_id, NULL, 5, 9720);
  v_log_id := public.start_stage(v_jc2, 'rotary', NULL);
  PERFORM public.end_stage(v_log_id, 1510, 5, NULL);
  PERFORM public.start_stage(v_jc2, 'rs4_printing', 12400);

  -- JC-3: Waiting for RM paper (20 BF 180 & 200 GSM short)
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (v_ol_alk_1055_1, v_it_alk_iv, 2500, 'draft', auth.uid())
  RETURNING id INTO v_jc3;

  PERFORM public.start_job_card(v_jc3);

  -- JC-4: Draft stock job
  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (NULL, v_it_alk_400, 600, 'draft', auth.uid());

  -- Real Sample Supplier PO #1: PCI/RMO/26-27/047 to KRAFT CORPORATION (65 TONNE = 46 + 11 + 8 Ton)
  INSERT INTO public.purchase_orders (supplier_id, status, po_number, created_by)
  VALUES (v_sup_kraft_corp, 'draft', 'PCI/RMO/26-27/047', auth.uid())
  RETURNING id INTO v_po1;

  -- 18BF / 120GSM lines (46 reels = 46,000 kg = 46 Ton)
  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate) VALUES
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=28.0), 3, 3000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=31.0), 4, 4000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=32.0), 3, 3000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=33.0), 3, 3000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=36.0), 4, 4000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=37.0), 3, 3000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=38.5), 5, 5000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=39.5), 4, 4000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=42.0), 6, 6000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=43.0), 4, 4000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=43.5), 3, 3000, 38.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=51.5), 4, 4000, 38.00);

  -- 20BF / 150GSM lines (11 reels = 11,000 kg = 11 Ton)
  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate) VALUES
    (v_po1, (SELECT id FROM public.papers WHERE bf=20 AND gsm=150 AND width_inch=38.5), 5, 5000, 42.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=20 AND gsm=150 AND width_inch=40.5), 3, 3000, 42.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=20 AND gsm=150 AND width_inch=47.5), 2, 2000, 42.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=20 AND gsm=150 AND width_inch=51.0), 1, 1000, 42.00);

  -- 20BF / 180GSM lines (8 reels = 8,000 kg = 8 Ton)
  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate) VALUES
    (v_po1, (SELECT id FROM public.papers WHERE bf=20 AND gsm=180 AND width_inch=38.5), 4, 4000, 45.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=20 AND gsm=180 AND width_inch=40.5), 2, 2000, 45.00),
    (v_po1, (SELECT id FROM public.papers WHERE bf=20 AND gsm=180 AND width_inch=51.0), 2, 2000, 45.00);

  SELECT id INTO v_pol_385_120 FROM public.purchase_order_lines
    WHERE po_id = v_po1 AND paper_id = (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=38.5);
  SELECT id INTO v_pol_420_120 FROM public.purchase_order_lines
    WHERE po_id = v_po1 AND paper_id = (SELECT id FROM public.papers WHERE bf=18 AND gsm=120 AND width_inch=42.0);

  UPDATE public.purchase_orders SET status = 'approved' WHERE id = v_po1;
  UPDATE public.purchase_orders SET status = 'sent' WHERE id = v_po1;

  -- Partial GRN receipt against PCI/RMO/26-27/047 (creates 1 open rate ticket)
  PERFORM public.receive_goods(
    v_po1,
    v_today - 2,
    'First truck from Kraft Corporation — balance reels arriving this week',
    jsonb_build_array(
      jsonb_build_object(
        'po_line_id', v_pol_385_120,
        'reels', 5,
        'qty', 5000,
        'status', 'rate_issue',
        'remarks', 'Billed at ₹40/kg instead of agreed ₹38/kg'
      ),
      jsonb_build_object(
        'po_line_id', v_pol_420_120,
        'reels', 3,
        'qty', 3000,
        'status', 'ok',
        'remarks', '3 reels received in good condition'
      )
    )
  );

  INSERT INTO public.supplier_invoices (po_id, invoice_no, invoice_date, due_date, amount, paid_amount, created_by)
  VALUES
    (v_po1, 'KC/26-27/412', v_today - 17, v_today - 2, 203300, 150000, auth.uid()),
    (v_po1, 'KC/26-27/429', v_today - 3, v_today + 12, 121980, 0, auth.uid());

  -- Supplier PO #2: PCI/RMO/26-27/048 to SANJEEVANI GUM UDYOG (Sent -> ready for GRN demo)
  INSERT INTO public.purchase_orders (supplier_id, status, po_number, created_by)
  VALUES (v_sup_gum, 'draft', 'PCI/RMO/26-27/048', auth.uid())
  RETURNING id INTO v_po2;

  INSERT INTO public.purchase_order_lines (po_id, loose_material_id, qty, rate) VALUES
    (v_po2, v_lm_gum, 250, 48.00);

  UPDATE public.purchase_orders SET status = 'approved' WHERE id = v_po2;
  UPDATE public.purchase_orders SET status = 'sent' WHERE id = v_po2;

  INSERT INTO public.supplier_invoices (po_id, invoice_no, invoice_date, due_date, amount, paid_amount, created_by)
  VALUES (v_po2, 'SGU/26-27/188', v_today - 12, v_today + 2, 12000, 0, auth.uid());

  -- Supplier PO #3: PCI/RMO/26-27/049 to KANHA PAPER MILL (Draft linked to JC-3 -> ready for Owner approval demo)
  INSERT INTO public.purchase_orders (supplier_id, status, job_card_id, po_number, created_by)
  VALUES (v_sup_kanha, 'draft', v_jc3, 'PCI/RMO/26-27/049', auth.uid())
  RETURNING id INTO v_po3;

  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate) VALUES
    (v_po3, p_20_200_40, 2, 2000, 47.00),
    (v_po3, p_20_180_40, 2, 2000, 45.00);

  -- Clean up any transient read notifications from hydration
  DELETE FROM public.stock_notifications WHERE is_read = true;
END;
$$;
