-- Owner-only helper to reset the prototype back to the exact PRD baseline seed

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

  INSERT INTO public.customers (name)
  VALUES ('Alkem'), ('Zydus');

  WITH cust AS (
    SELECT id, name FROM public.customers
  )
  INSERT INTO public.plants (customer_id, unit, section)
  VALUES
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit 1', NULL),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit 2', 'General'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit 2', 'W.F.I'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit 2', 'Beta'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit 3', 'General'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit 3', 'W.F.I'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit 3', 'Beta'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit V', 'General'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit V', 'W.F.I'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'Unit V', 'Beta'),
    ((SELECT id FROM cust WHERE name = 'Alkem'), 'SBL-1', NULL),
    ((SELECT id FROM cust WHERE name = 'Zydus'), 'Unit 1', NULL),
    ((SELECT id FROM cust WHERE name = 'Zydus'), 'Unit 2', NULL);

  WITH specs (bf, gsm, width_inch, reels) AS (
    VALUES
      (18, 100, 28.0, 4), (18, 100, 30.0, 5), (18, 100, 32.0, 4), (18, 100, 34.0, 4),
      (18, 100, 36.0, 5), (18, 100, 38.0, 4), (18, 100, 40.0, 5), (18, 100, 42.0, 4),
      (18, 100, 46.0, 4), (18, 100, 50.0, 4), (18, 100, 56.0, 3),
      (18, 120, 27.0, 4), (18, 120, 29.0, 4), (18, 120, 32.0, 5), (18, 120, 35.0, 4),
      (18, 120, 38.0, 5), (18, 120, 40.0, 5), (18, 120, 44.0, 5), (18, 120, 48.0, 4),
      (18, 120, 52.0, 4), (18, 120, 56.0, 4), (18, 120, 60.0, 4),
      (20, 150, 28.0, 4), (20, 150, 31.0, 4), (20, 150, 34.0, 4), (20, 150, 36.0, 5),
      (20, 150, 39.0, 4), (20, 150, 42.0, 5), (20, 150, 45.0, 4), (20, 150, 48.0, 4),
      (20, 150, 52.0, 4), (20, 150, 58.0, 4), (20, 150, 62.0, 3),
      (20, 180, 27.0, 4), (20, 180, 30.0, 4), (20, 180, 33.0, 4), (20, 180, 36.0, 4),
      (20, 180, 40.0, 5), (20, 180, 44.0, 4), (20, 180, 47.0, 4), (20, 180, 50.0, 4),
      (20, 180, 54.0, 4), (20, 180, 58.0, 4), (20, 180, 62.0, 3),
      (20, 200, 28.0, 4), (20, 200, 32.0, 4), (20, 200, 36.0, 5), (20, 200, 40.0, 5),
      (20, 200, 44.0, 4), (20, 200, 48.0, 4), (20, 200, 52.0, 4), (20, 200, 56.0, 4),
      (20, 200, 60.0, 4), (20, 200, 62.0, 4)
  ),
  ins_papers AS (
    INSERT INTO public.papers (bf, gsm, width_inch, colour)
    SELECT bf, gsm, width_inch, 'Kraft' FROM specs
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
    AND s.width_inch = ip.width_inch;
END;
$$;
