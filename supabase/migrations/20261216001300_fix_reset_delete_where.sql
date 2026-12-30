-- Satisfy pg_safeupdate WHERE-clause requirement in reset_operational_data()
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
  DELETE FROM public.stock_notifications WHERE id > 0;
END;
$$;

