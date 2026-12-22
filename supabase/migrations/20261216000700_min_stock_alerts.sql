-- Minimum stock thresholds across all stock ledgers (Paper Reels, Finished Goods, Loose Materials)
-- plus automatic low-stock notifications table & triggers.

ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS min_stock_pcs integer NOT NULL DEFAULT 0 CHECK (min_stock_pcs >= 0);

ALTER TABLE public.loose_materials
  ADD COLUMN IF NOT EXISTS min_stock_qty numeric(12, 2) NOT NULL DEFAULT 0 CHECK (min_stock_qty >= 0);

-- Update views (appending new columns at end so existing column positions remain compatible)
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
    p.low_stock_kg > 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' AND rm.kg IS NULL THEN rm.reels ELSE 0 END), 0) = 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN COALESCE(rm.kg, 0) ELSE -COALESCE(rm.kg, 0) END), 0) < p.low_stock_kg
  ) AS is_low
FROM public.papers p
LEFT JOIN public.reel_moves rm ON rm.paper_id = p.id
GROUP BY p.id;

CREATE OR REPLACE VIEW public.v_loose_stock
WITH (security_invoker = true) AS
SELECT
  lm.id AS loose_material_id,
  lm.name,
  lm.size_inch,
  lm.unit,
  lm.active,
  ROUND(COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.qty ELSE 0 END), 0), 2) AS qty_in,
  ROUND(COALESCE(SUM(CASE WHEN m.direction = 'used' THEN m.qty ELSE 0 END), 0), 2) AS qty_used,
  ROUND(COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.qty ELSE -m.qty END), 0), 2) AS qty_balance,
  lm.min_stock_qty,
  (
    lm.min_stock_qty > 0
    AND COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.qty ELSE -m.qty END), 0) < lm.min_stock_qty
  ) AS is_low
FROM public.loose_materials lm
LEFT JOIN public.loose_moves m ON m.loose_material_id = lm.id
GROUP BY lm.id;

CREATE OR REPLACE VIEW public.v_fg_stock
WITH (security_invoker = true) AS
SELECT
  i.id AS item_id,
  i.code,
  i.description,
  i.ply,
  i.rate,
  i.bundle_size,
  i.active,
  COALESCE(SUM(fm.qty), 0)::integer AS fg_pcs,
  FLOOR(COALESCE(SUM(fm.qty), 0)::numeric / i.bundle_size)::integer AS fg_bundles,
  i.min_stock_pcs,
  (
    i.min_stock_pcs > 0
    AND COALESCE(SUM(fm.qty), 0) < i.min_stock_pcs
  ) AS is_low
FROM public.items i
LEFT JOIN public.fg_moves fm ON fm.item_id = i.id
GROUP BY i.id;

-- Unified live view of every item currently below minimum stock across all 3 ledgers
CREATE OR REPLACE VIEW public.v_low_stock_items
WITH (security_invoker = true) AS
SELECT
  'paper'::text AS category,
  rs.paper_id AS ref_id,
  (rs.bf || ' BF · ' || rs.gsm || ' GSM · ' || trim(to_char(rs.width_inch, 'FM999990.##')) || '″ ' || rs.colour) AS label,
  rs.kg_balance::numeric(12, 2) AS current_qty,
  rs.low_stock_kg::numeric(12, 2) AS min_qty,
  ROUND(GREATEST(rs.low_stock_kg - rs.kg_balance, 0), 2) AS shortfall,
  'kg'::text AS unit,
  ('/stock/paper/' || rs.paper_id)::text AS href
FROM public.v_reel_stock rs
WHERE rs.active = true AND rs.is_low = true

UNION ALL

SELECT
  'fg'::text AS category,
  fg.item_id AS ref_id,
  (fg.code || CASE WHEN length(trim(fg.description)) > 0 THEN ' · ' || fg.description ELSE '' END) AS label,
  fg.fg_pcs::numeric(12, 2) AS current_qty,
  fg.min_stock_pcs::numeric(12, 2) AS min_qty,
  GREATEST(fg.min_stock_pcs - fg.fg_pcs, 0)::numeric(12, 2) AS shortfall,
  'pcs'::text AS unit,
  ('/items/' || fg.item_id)::text AS href
FROM public.v_fg_stock fg
WHERE fg.active = true AND fg.is_low = true

UNION ALL

SELECT
  'loose'::text AS category,
  ls.loose_material_id AS ref_id,
  (ls.name || COALESCE(' (' || ls.size_inch || ')', '')) AS label,
  ls.qty_balance::numeric(12, 2) AS current_qty,
  ls.min_stock_qty::numeric(12, 2) AS min_qty,
  ROUND(GREATEST(ls.min_stock_qty - ls.qty_balance, 0), 2) AS shortfall,
  ls.unit AS unit,
  '/stock?tab=loose&filter=low'::text AS href
FROM public.v_loose_stock ls
WHERE ls.active = true AND ls.is_low = true;

-- Persistent Low-Stock Notifications table
CREATE TABLE IF NOT EXISTS public.stock_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('paper', 'fg', 'loose')),
  ref_id bigint NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  current_qty numeric(12, 2) NOT NULL,
  min_qty numeric(12, 2) NOT NULL,
  unit text NOT NULL,
  href text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_notifications_unread
  ON public.stock_notifications (is_read, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_notifications_active_item
  ON public.stock_notifications (category, ref_id)
  WHERE is_read = false;

ALTER TABLE public.stock_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_all ON public.stock_notifications;
CREATE POLICY staff_all ON public.stock_notifications
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Trigger helper to automatically create/update or auto-resolve notifications
CREATE OR REPLACE FUNCTION public.sync_stock_notification(p_category text, p_ref_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active boolean := false;
  v_is_low boolean := false;
  v_title text;
  v_message text;
  v_current numeric(12, 2);
  v_min numeric(12, 2);
  v_unit text;
  v_href text;
BEGIN
  IF p_category = 'paper' THEN
    SELECT
      rs.active,
      rs.is_low,
      rs.bf || ' BF · ' || rs.gsm || ' GSM · ' || trim(to_char(rs.width_inch, 'FM999990.##')) || '″ ' || rs.colour,
      rs.kg_balance,
      rs.low_stock_kg,
      'kg',
      '/stock/paper/' || rs.paper_id
    INTO v_active, v_is_low, v_title, v_current, v_min, v_unit, v_href
    FROM public.v_reel_stock rs
    WHERE rs.paper_id = p_ref_id;
  ELSIF p_category = 'fg' THEN
    SELECT
      fg.active,
      fg.is_low,
      fg.code || CASE WHEN length(trim(fg.description)) > 0 THEN ' · ' || fg.description ELSE '' END,
      fg.fg_pcs::numeric(12, 2),
      fg.min_stock_pcs::numeric(12, 2),
      'pcs',
      '/items/' || fg.item_id
    INTO v_active, v_is_low, v_title, v_current, v_min, v_unit, v_href
    FROM public.v_fg_stock fg
    WHERE fg.item_id = p_ref_id;
  ELSIF p_category = 'loose' THEN
    SELECT
      ls.active,
      ls.is_low,
      ls.name || COALESCE(' (' || ls.size_inch || ')', ''),
      ls.qty_balance,
      ls.min_stock_qty,
      ls.unit,
      '/stock?tab=loose&filter=low'
    INTO v_active, v_is_low, v_title, v_current, v_min, v_unit, v_href
    FROM public.v_loose_stock ls
    WHERE ls.loose_material_id = p_ref_id;
  END IF;

  IF COALESCE(v_active, false) AND COALESCE(v_is_low, false) THEN
    v_message := 'Balance is ' || trim(to_char(v_current, 'FM999999990.##')) || ' ' || v_unit
      || ' — below minimum ' || trim(to_char(v_min, 'FM999999990.##')) || ' ' || v_unit || '.';

    INSERT INTO public.stock_notifications (
      category, ref_id, title, message, current_qty, min_qty, unit, href, is_read, read_at, created_at
    )
    VALUES (
      p_category, p_ref_id, v_title, v_message, v_current, v_min, v_unit, v_href, false, NULL, now()
    )
    ON CONFLICT (category, ref_id) WHERE is_read = false
    DO UPDATE SET
      title = EXCLUDED.title,
      message = EXCLUDED.message,
      current_qty = EXCLUDED.current_qty,
      min_qty = EXCLUDED.min_qty,
      unit = EXCLUDED.unit,
      href = EXCLUDED.href,
      created_at = now();
  ELSE
    UPDATE public.stock_notifications
    SET is_read = true, read_at = now()
    WHERE category = p_category AND ref_id = p_ref_id AND is_read = false;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_reel_notif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_stock_notification('paper', NEW.paper_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_paper_notif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_stock_notification('paper', NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_fg_move_notif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_stock_notification('fg', NEW.item_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_item_notif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_stock_notification('fg', NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_loose_move_notif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_stock_notification('loose', NEW.loose_material_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_loose_item_notif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_stock_notification('loose', NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reel_moves_notif ON public.reel_moves;
CREATE TRIGGER trg_reel_moves_notif
  AFTER INSERT OR UPDATE OF kg, reels ON public.reel_moves
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_reel_notif();

DROP TRIGGER IF EXISTS trg_papers_notif ON public.papers;
CREATE TRIGGER trg_papers_notif
  AFTER UPDATE OF low_stock_kg, active ON public.papers
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_paper_notif();

DROP TRIGGER IF EXISTS trg_fg_moves_notif ON public.fg_moves;
CREATE TRIGGER trg_fg_moves_notif
  AFTER INSERT ON public.fg_moves
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_fg_move_notif();

DROP TRIGGER IF EXISTS trg_items_notif ON public.items;
CREATE TRIGGER trg_items_notif
  AFTER INSERT OR UPDATE OF min_stock_pcs, active ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_item_notif();

DROP TRIGGER IF EXISTS trg_loose_moves_notif ON public.loose_moves;
CREATE TRIGGER trg_loose_moves_notif
  AFTER INSERT ON public.loose_moves
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_loose_move_notif();

DROP TRIGGER IF EXISTS trg_loose_materials_notif ON public.loose_materials;
CREATE TRIGGER trg_loose_materials_notif
  AFTER INSERT OR UPDATE OF min_stock_qty, active ON public.loose_materials
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_loose_item_notif();

-- Single-roundtrip session helper returning caller profile + unread notification count
CREATE OR REPLACE FUNCTION public.get_my_session()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, auth
AS $$
  SELECT jsonb_build_object(
    'profile', (SELECT to_jsonb(p.*) FROM public.profiles p WHERE p.id = auth.uid()),
    'unread_alerts', (SELECT COUNT(*)::integer FROM public.stock_notifications WHERE is_read = false)
  );
$$;

-- Updated Today summary including low-stock counts across all 3 ledgers + unread alerts
CREATE OR REPLACE FUNCTION public.get_today_summary()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH ol AS (
    SELECT
      COUNT(*)::integer AS open_lines,
      COALESCE(SUM(remaining_qty), 0)::integer AS pending_pieces,
      COUNT(*) FILTER (WHERE fg_pcs > 0)::integer AS ready_lines,
      COALESCE(SUM(LEAST(remaining_qty, GREATEST(fg_pcs, 0))), 0)::integer AS ready_pieces,
      COUNT(*) FILTER (WHERE need_jc_qty > 0)::integer AS need_jc_lines,
      COALESCE(SUM(need_jc_qty), 0)::integer AS need_jc_pieces
    FROM public.v_order_lines
    WHERE cancelled = false AND remaining_qty > 0
  ),
  jc AS (
    SELECT
      COUNT(*) FILTER (WHERE status = 'in_production')::integer AS running_jobs,
      COUNT(*) FILTER (WHERE status = 'awaiting_material')::integer AS waiting_jobs
    FROM public.job_cards
    WHERE status IN ('in_production', 'awaiting_material')
  ),
  rs AS (
    SELECT
      COUNT(*) FILTER (WHERE is_low)::integer AS low_papers,
      COUNT(*) FILTER (WHERE reels_unweighed > 0)::integer AS unweighed_papers
    FROM public.v_reel_stock
    WHERE active = true
  ),
  fgs AS (
    SELECT COUNT(*) FILTER (WHERE is_low)::integer AS low_fg
    FROM public.v_fg_stock
    WHERE active = true
  ),
  lss AS (
    SELECT COUNT(*) FILTER (WHERE is_low)::integer AS low_loose
    FROM public.v_loose_stock
    WHERE active = true
  ),
  al AS (
    SELECT COUNT(*)::integer AS unread_alerts
    FROM public.stock_notifications
    WHERE is_read = false
  ),
  tk AS (
    SELECT COUNT(*)::integer AS open_tickets
    FROM public.tickets
    WHERE status = 'open'
  ),
  po AS (
    SELECT
      COUNT(*) FILTER (WHERE status = 'draft')::integer AS draft_pos,
      ROUND(COALESCE(SUM(payable_amount), 0), 2) AS total_payable
    FROM public.v_purchase_orders
  ),
  mach AS (
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'machine_id', machine_id,
          'name', name,
          'stage', stage,
          'current_job_card_id', current_job_card_id,
          'current_item_code', current_item_code,
          'job_qty', job_qty,
          'open_counter_start', open_counter_start
        )
        ORDER BY machine_id
      ),
      '[]'::jsonb
    ) AS running_machines
    FROM public.v_machine_status
    WHERE current_job_card_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'open_lines', ol.open_lines,
    'pending_pieces', ol.pending_pieces,
    'ready_lines', ol.ready_lines,
    'ready_pieces', ol.ready_pieces,
    'need_jc_lines', ol.need_jc_lines,
    'need_jc_pieces', ol.need_jc_pieces,
    'running_jobs', jc.running_jobs,
    'waiting_jobs', jc.waiting_jobs,
    'low_papers', rs.low_papers,
    'low_fg', fgs.low_fg,
    'low_loose', lss.low_loose,
    'low_total', rs.low_papers + fgs.low_fg + lss.low_loose,
    'unread_alerts', al.unread_alerts,
    'unweighed_papers', rs.unweighed_papers,
    'open_tickets', tk.open_tickets,
    'draft_pos', po.draft_pos,
    'total_payable', po.total_payable,
    'running_machines', mach.running_machines
  )
  FROM ol, jc, rs, fgs, lss, al, tk, po, mach;
$$;

-- Update reset_operational_data() to also clear stock_notifications cleanly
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

-- Update seed_demo_data() so all 3 stock ledgers showcase realistic minimum thresholds & alerts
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
  v_lm_ink bigint;

  v_sup_shree bigint;
  v_sup_navrang bigint;
  v_sup_gujpack bigint;

  v_it_alk_100 bigint;
  v_it_alk_wfi bigint;
  v_it_alk_beta bigint;
  v_it_zyd_tab bigint;
  v_it_zyd_syr bigint;

  v_ord_zyd_old bigint;
  v_ord_alk_1042 bigint;
  v_ord_zyd_881 bigint;
  v_ord_alk_1055 bigint;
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
  v_pol1_1 bigint;
  v_pol1_2 bigint;
BEGIN
  IF public.my_role() IS DISTINCT FROM 'owner'::public.user_role THEN
    RAISE EXCEPTION 'Only the owner can load sample demo data.';
  END IF;

  PERFORM public.reset_operational_data();
  UPDATE public.machines SET pcs_per_pulse = 50 WHERE stage = 'bundling';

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

  PERFORM public.record_reel_move(p_20_180_40, 'used', '2026-12-18', 3, 1200, 'Prior week W.F.I heavy carton run');
  PERFORM public.record_reel_move(p_20_200_40, 'used', '2026-12-19', 4, 1350, 'Prior week export shipper run');

  -- Loose materials with realistic minimum thresholds (Flexo Ink ends at 14 < 15 -> triggers alert!)
  INSERT INTO public.loose_materials (name, size_inch, unit, min_stock_qty)
  VALUES ('Stitching Wire', '20 SWG', 'kg', 40) RETURNING id INTO v_lm_wire;
  INSERT INTO public.loose_materials (name, size_inch, unit, min_stock_qty)
  VALUES ('Corrugation Gum Powder', NULL, 'kg', 100) RETURNING id INTO v_lm_gum;
  INSERT INTO public.loose_materials (name, size_inch, unit, min_stock_qty)
  VALUES ('Flexo Printing Ink (Black)', NULL, 'nos', 15) RETURNING id INTO v_lm_ink;

  PERFORM public.record_loose_move(v_lm_wire, 'in', '2026-12-16', 85, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_wire, 'used', '2026-12-19', 25, 'Stitching line issue');
  PERFORM public.record_loose_move(v_lm_gum, 'in', '2026-12-16', 250, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_gum, 'used', '2026-12-20', 90, 'Corrugation & pasting batch');
  PERFORM public.record_loose_move(v_lm_ink, 'in', '2026-12-16', 20, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_ink, 'used', '2026-12-20', 6, 'RS4 printing runs');

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Shree Krishna Kraft Mills', 'sales@shreekrishnakraft.in', '98250 41209', '18 BF & 20 BF Kraft paper reels')
  RETURNING id INTO v_sup_shree;

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Navrang Paper & Board Co.', 'orders@navrangpaper.in', '98241 77810', 'High-GSM 180/200 Kraft reels')
  RETURNING id INTO v_sup_navrang;

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Gujarat Packaging Consumables', 'dispatch@gujpack.in', '97260 33194', 'Stitching wire, gum powder, flexo ink')
  RETURNING id INTO v_sup_gujpack;

  -- Box items with realistic Finished Goods minimum stock levels
  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size, min_stock_pcs)
  VALUES ('ALK-100ML-5P', 'Alkem 100 ml Bottle Shipper', 5, 420, 310, 240, 34.50, 50, 500)
  RETURNING id INTO v_it_alk_100;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_alk_100, 1, p_20_180_44, 145),
    (v_it_alk_100, 2, p_18_100_42, 115),
    (v_it_alk_100, 3, p_18_120_44, 120);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size, min_stock_pcs)
  VALUES ('ALK-WFI-10L', 'Alkem W.F.I 10L Heavy Shipper', 5, 480, 360, 320, 52.00, 10, 0)
  RETURNING id INTO v_it_alk_wfi;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_alk_wfi, 1, p_20_200_40, 220),
    (v_it_alk_wfi, 2, p_20_180_40, 195),
    (v_it_alk_wfi, 3, p_18_120_38, 140);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size, min_stock_pcs)
  VALUES ('ALK-BETA-500', 'Alkem Beta Capsule Master Carton', 5, 390, 290, 220, 29.00, 50, 500)
  RETURNING id INTO v_it_alk_beta;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_alk_beta, 1, p_20_150_36, 130),
    (v_it_alk_beta, 2, p_18_100_36, 105);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size, min_stock_pcs)
  VALUES ('ZYD-TAB-500', 'Zydus Tablet Strip Shipper', 3, 360, 260, 210, 22.50, 50, 600)
  RETURNING id INTO v_it_zyd_tab;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_zyd_tab, 1, p_20_150_42, 125),
    (v_it_zyd_tab, 2, p_18_100_42, 95);

  INSERT INTO public.items (code, description, ply, length_mm, width_mm, height_mm, rate, bundle_size, min_stock_pcs)
  VALUES ('ZYD-SYR-200', 'Zydus 200 ml Syrup Carton', 5, 450, 340, 270, 38.00, 50, 300)
  RETURNING id INTO v_it_zyd_syr;

  INSERT INTO public.item_papers (item_id, layer, paper_id, kg_per_1000) VALUES
    (v_it_zyd_syr, 1, p_20_200_48, 170),
    (v_it_zyd_syr, 2, p_18_120_44, 130);

  PERFORM public.adjust_fg_stock(v_it_zyd_tab, 2000, 'opening', 'Opening finished-goods stock');
  PERFORM public.adjust_fg_stock(v_it_alk_beta, 400, 'opening', 'Opening finished-goods stock');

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

  PERFORM public.dispatch_order_line(v_ol_zyd_old, '2026-12-15', 800, 'CH-2026-109');
  PERFORM public.dispatch_order_line(v_ol_alk_1042_1, '2026-12-19', 400, 'CH-2026-118');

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
  PERFORM public.start_stage(v_jc2, 'rs4_printing', 12400);

  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (v_ol_alk_1055_1, v_it_alk_wfi, 2500, 'draft', auth.uid())
  RETURNING id INTO v_jc3;

  PERFORM public.start_job_card(v_jc3);

  INSERT INTO public.job_cards (order_line_id, item_id, qty, status, created_by)
  VALUES (NULL, v_it_alk_100, 600, 'draft', auth.uid());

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

  INSERT INTO public.purchase_orders (supplier_id, status, created_by)
  VALUES (v_sup_gujpack, 'draft', auth.uid())
  RETURNING id INTO v_po2;

  INSERT INTO public.purchase_order_lines (po_id, loose_material_id, qty, rate) VALUES
    (v_po2, v_lm_wire, 50, 115.00),
    (v_po2, v_lm_gum, 150, 48.00);

  UPDATE public.purchase_orders SET status = 'approved' WHERE id = v_po2;
  UPDATE public.purchase_orders SET status = 'sent' WHERE id = v_po2;

  INSERT INTO public.purchase_orders (supplier_id, status, job_card_id, created_by)
  VALUES (v_sup_navrang, 'draft', v_jc3, auth.uid())
  RETURNING id INTO v_po3;

  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate) VALUES
    (v_po3, p_20_200_40, 2, 500, 47.00),
    (v_po3, p_20_180_40, 1, 400, 45.00);

  -- Remove transient read alerts generated while hydrating opening demo balances
  DELETE FROM public.stock_notifications WHERE is_read = true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seed_demo_data() FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_my_session() FROM anon;
