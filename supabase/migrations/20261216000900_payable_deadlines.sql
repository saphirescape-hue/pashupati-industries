-- Add payment deadlines (due_date) to supplier_invoices, live v_payables view,
-- automatic deadline alerts (overdue or <= 3 days left), and Today front-screen payables.

ALTER TABLE public.supplier_invoices
  ADD COLUMN IF NOT EXISTS due_date date;

UPDATE public.supplier_invoices
SET due_date = (invoice_date + 30)
WHERE due_date IS NULL;

ALTER TABLE public.supplier_invoices
  ALTER COLUMN due_date SET DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date + 30),
  ALTER COLUMN due_date SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_supplier_invoices_due_open
  ON public.supplier_invoices (due_date)
  WHERE amount > paid_amount;

-- Live view of every open (unpaid / partially paid) supplier payable with deadline countdown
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
  (si.due_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date + 3) AS is_alert
FROM public.supplier_invoices si
JOIN public.purchase_orders po ON po.id = si.po_id
JOIN public.suppliers s ON s.id = po.supplier_id
WHERE ROUND(si.amount - si.paid_amount, 2) > 0;

-- Append payable deadline summary columns at the end of v_purchase_orders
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
  COALESCE(ia.due_soon_invoices, 0)::integer AS due_soon_invoices
FROM public.purchase_orders po
JOIN public.suppliers s ON s.id = po.supplier_id
LEFT JOIN lines_agg la ON la.po_id = po.id
LEFT JOIN inv_agg ia ON ia.po_id = po.id
LEFT JOIN tkt_agg ta ON ta.po_id = po.id;

-- Widen stock_notifications.category to include 'payable'
ALTER TABLE public.stock_notifications
  DROP CONSTRAINT IF EXISTS stock_notifications_category_check;

ALTER TABLE public.stock_notifications
  ADD CONSTRAINT stock_notifications_category_check
  CHECK (category IN ('paper', 'fg', 'loose', 'payable'));

-- Update notification sync helper to also manage payable deadline alerts
CREATE OR REPLACE FUNCTION public.sync_stock_notification(p_category text, p_ref_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active boolean := false;
  v_is_low boolean := false;
  v_is_low_kg boolean := false;
  v_is_low_reels boolean := false;
  v_reels integer := 0;
  v_min_reels integer := 0;
  v_unweighed integer := 0;
  v_days_left integer := 0;
  v_due_date date;
  v_payable numeric(14, 2) := 0;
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
      rs.is_low_kg,
      rs.is_low_reels,
      rs.reels_balance,
      rs.low_stock_reels,
      rs.reels_unweighed,
      rs.bf || ' BF · ' || rs.gsm || ' GSM · ' || trim(to_char(rs.width_inch, 'FM999990.##')) || '″ ' || rs.colour,
      rs.kg_balance,
      rs.low_stock_kg,
      '/stock/paper/' || rs.paper_id
    INTO
      v_active,
      v_is_low,
      v_is_low_kg,
      v_is_low_reels,
      v_reels,
      v_min_reels,
      v_unweighed,
      v_title,
      v_current,
      v_min,
      v_href
    FROM public.v_reel_stock rs
    WHERE rs.paper_id = p_ref_id;

    IF COALESCE(v_active, false) AND COALESCE(v_is_low, false) THEN
      IF v_is_low_reels AND v_is_low_kg THEN
        v_unit := 'kg';
        v_message := 'Balance is '
          || v_reels || ' ' || CASE WHEN v_reels = 1 THEN 'reel' ELSE 'reels' END
          || ' (' || trim(to_char(v_current, 'FM999999990.##')) || ' kg) — below minimum '
          || v_min_reels || ' reels & ' || trim(to_char(v_min, 'FM999999990.##')) || ' kg.';
      ELSIF v_is_low_reels THEN
        v_message := 'Balance is '
          || v_reels || ' ' || CASE WHEN v_reels = 1 THEN 'reel' ELSE 'reels' END
          || CASE WHEN v_unweighed = 0 THEN ' (' || trim(to_char(v_current, 'FM999999990.##')) || ' kg)' ELSE '' END
          || ' — below minimum ' || v_min_reels || ' reels.';
        v_current := v_reels::numeric(12, 2);
        v_min := v_min_reels::numeric(12, 2);
        v_unit := 'reels';
      ELSE
        v_unit := 'kg';
        v_message := 'Balance is '
          || trim(to_char(v_current, 'FM999999990.##')) || ' kg ('
          || v_reels || ' ' || CASE WHEN v_reels = 1 THEN 'reel' ELSE 'reels' END
          || ') — below minimum ' || trim(to_char(v_min, 'FM999999990.##')) || ' kg.';
      END IF;
    END IF;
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

    IF COALESCE(v_active, false) AND COALESCE(v_is_low, false) THEN
      v_message := 'Balance is ' || trim(to_char(v_current, 'FM999999990.##')) || ' ' || v_unit
        || ' — below minimum ' || trim(to_char(v_min, 'FM999999990.##')) || ' ' || v_unit || '.';
    END IF;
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

    IF COALESCE(v_active, false) AND COALESCE(v_is_low, false) THEN
      v_message := 'Balance is ' || trim(to_char(v_current, 'FM999999990.##')) || ' ' || v_unit
        || ' — below minimum ' || trim(to_char(v_min, 'FM999999990.##')) || ' ' || v_unit || '.';
    END IF;
  ELSIF p_category = 'payable' THEN
    SELECT
      true,
      vp.is_alert,
      vp.supplier_name || ' · ' || vp.invoice_no || ' (PP-' || vp.po_id || ')',
      vp.payable_amount,
      vp.days_left,
      vp.due_date,
      '/purchase/' || vp.po_id
    INTO v_active, v_is_low, v_title, v_payable, v_days_left, v_due_date, v_href
    FROM public.v_payables vp
    WHERE vp.invoice_id = p_ref_id;

    IF COALESCE(v_active, false) AND COALESCE(v_is_low, false) THEN
      v_current := v_days_left::numeric(12, 2);
      v_min := 3::numeric(12, 2);
      v_unit := 'days';
      IF v_days_left < 0 THEN
        v_message := 'Payable ₹' || trim(to_char(v_payable, 'FM999,999,990.##'))
          || ' is ' || ABS(v_days_left) || ' ' || CASE WHEN ABS(v_days_left) = 1 THEN 'day' ELSE 'days' END
          || ' overdue (deadline ' || to_char(v_due_date, 'DD Mon YYYY') || ').';
      ELSIF v_days_left = 0 THEN
        v_message := 'Payable ₹' || trim(to_char(v_payable, 'FM999,999,990.##'))
          || ' is due today (' || to_char(v_due_date, 'DD Mon YYYY') || ').';
      ELSE
        v_message := 'Payable ₹' || trim(to_char(v_payable, 'FM999,999,990.##'))
          || ' due in ' || v_days_left || ' ' || CASE WHEN v_days_left = 1 THEN 'day' ELSE 'days' END
          || ' (deadline ' || to_char(v_due_date, 'DD Mon YYYY') || ').';
      END IF;
    END IF;
  END IF;

  IF COALESCE(v_active, false) AND COALESCE(v_is_low, false) THEN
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

CREATE OR REPLACE FUNCTION public.trg_sync_payable_notif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.sync_stock_notification('payable', OLD.id);
    RETURN OLD;
  END IF;
  PERFORM public.sync_stock_notification('payable', NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_supplier_invoices_notif ON public.supplier_invoices;
CREATE TRIGGER trg_supplier_invoices_notif
  AFTER INSERT OR UPDATE OF due_date, amount, paid_amount OR DELETE ON public.supplier_invoices
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_payable_notif();

-- Include newly-urgent payables (as calendar days advance) in header unread bell count
CREATE OR REPLACE FUNCTION public.get_my_session()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, auth
AS $$
  SELECT jsonb_build_object(
    'profile', (SELECT to_jsonb(p.*) FROM public.profiles p WHERE p.id = auth.uid()),
    'unread_alerts', (
      (SELECT COUNT(*)::integer FROM public.stock_notifications WHERE is_read = false)
      + (
        SELECT COUNT(*)::integer
        FROM public.v_payables vp
        WHERE vp.is_alert = true
          AND NOT EXISTS (
            SELECT 1 FROM public.stock_notifications sn
            WHERE sn.category = 'payable' AND sn.ref_id = vp.invoice_id
          )
      )
    )
  );
$$;

-- Include payable deadline counts & open payables list in Today's single-roundtrip RPC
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
  pay AS (
    SELECT
      COUNT(*) FILTER (WHERE days_left < 0)::integer AS overdue_payables,
      COUNT(*) FILTER (WHERE days_left BETWEEN 0 AND 3)::integer AS due_soon_payables,
      COUNT(*) FILTER (WHERE is_alert)::integer AS alert_payables,
      MIN(days_left) AS next_payable_days,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'invoice_id', invoice_id,
            'po_id', po_id,
            'supplier_name', supplier_name,
            'invoice_no', invoice_no,
            'due_date', due_date,
            'payable_amount', payable_amount,
            'days_left', days_left,
            'urgency', urgency,
            'is_alert', is_alert
          )
          ORDER BY due_date ASC, invoice_id ASC
        ),
        '[]'::jsonb
      ) AS payables
    FROM public.v_payables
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
    'overdue_payables', pay.overdue_payables,
    'due_soon_payables', pay.due_soon_payables,
    'alert_payables', pay.alert_payables,
    'next_payable_days', pay.next_payable_days,
    'payables', pay.payables,
    'running_machines', mach.running_machines
  )
  FROM ol, jc, rs, fgs, lss, al, tk, po, pay, mach;
$$;

-- Update seed_demo_data() with realistic relative payable deadlines (1 overdue, 1 due in 2 days, 1 on track)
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

  PERFORM public.record_reel_move(p_20_180_40, 'used', v_today - 4, 3, 1200, 'Prior week W.F.I heavy carton run');
  PERFORM public.record_reel_move(p_20_200_40, 'used', v_today - 3, 4, 1350, 'Prior week export shipper run');

  INSERT INTO public.loose_materials (name, size_inch, unit, min_stock_qty)
  VALUES ('Stitching Wire', '20 SWG', 'kg', 40) RETURNING id INTO v_lm_wire;
  INSERT INTO public.loose_materials (name, size_inch, unit, min_stock_qty)
  VALUES ('Corrugation Gum Powder', NULL, 'kg', 100) RETURNING id INTO v_lm_gum;
  INSERT INTO public.loose_materials (name, size_inch, unit, min_stock_qty)
  VALUES ('Flexo Printing Ink (Black)', NULL, 'nos', 15) RETURNING id INTO v_lm_ink;

  PERFORM public.record_loose_move(v_lm_wire, 'in', v_today - 6, 85, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_wire, 'used', v_today - 3, 25, 'Stitching line issue');
  PERFORM public.record_loose_move(v_lm_gum, 'in', v_today - 6, 250, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_gum, 'used', v_today - 2, 90, 'Corrugation & pasting batch');
  PERFORM public.record_loose_move(v_lm_ink, 'in', v_today - 6, 20, 'Opening store count');
  PERFORM public.record_loose_move(v_lm_ink, 'used', v_today - 2, 6, 'RS4 printing runs');

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Shree Krishna Kraft Mills', 'sales@shreekrishnakraft.in', '98250 41209', '18 BF & 20 BF Kraft paper reels')
  RETURNING id INTO v_sup_shree;

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Navrang Paper & Board Co.', 'orders@navrangpaper.in', '98241 77810', 'High-GSM 180/200 Kraft reels')
  RETURNING id INTO v_sup_navrang;

  INSERT INTO public.suppliers (name, email, phone, supplies)
  VALUES ('Gujarat Packaging Consumables', 'dispatch@gujpack.in', '97260 33194', 'Stitching wire, gum powder, flexo ink')
  RETURNING id INTO v_sup_gujpack;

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
    v_today - 10,
    v_zydus_id,
    v_pl_zyd_u2,
    'Completed earlier dispatch lot',
    jsonb_build_array(jsonb_build_object('item_id', v_it_zyd_tab, 'qty', 800))
  );

  v_ord_alk_1042 := public.create_customer_order(
    'ALK/2026/1042',
    v_today - 4,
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
    v_today - 3,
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
    v_today - 2,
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

  PERFORM public.dispatch_order_line(v_ol_zyd_old, v_today - 7, 800, 'CH-2026-109');
  PERFORM public.dispatch_order_line(v_ol_alk_1042_1, v_today - 3, 400, 'CH-2026-118');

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
    v_today - 2,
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

  -- Supplier invoices with payment deadlines (1 overdue, 1 due in 2 days, 1 on track in 12 days)
  INSERT INTO public.supplier_invoices (po_id, invoice_no, invoice_date, due_date, amount, paid_amount, created_by)
  VALUES
    (v_po1, 'SKKM/26-27/412', v_today - 17, v_today - 2, 58400, 25000, auth.uid()),
    (v_po1, 'SKKM/26-27/429', v_today - 3, v_today + 12, 11400, 0, auth.uid());

  INSERT INTO public.purchase_orders (supplier_id, status, created_by)
  VALUES (v_sup_gujpack, 'draft', auth.uid())
  RETURNING id INTO v_po2;

  INSERT INTO public.purchase_order_lines (po_id, loose_material_id, qty, rate) VALUES
    (v_po2, v_lm_wire, 50, 115.00),
    (v_po2, v_lm_gum, 150, 48.00);

  UPDATE public.purchase_orders SET status = 'approved' WHERE id = v_po2;
  UPDATE public.purchase_orders SET status = 'sent' WHERE id = v_po2;

  INSERT INTO public.supplier_invoices (po_id, invoice_no, invoice_date, due_date, amount, paid_amount, created_by)
  VALUES (v_po2, 'GPC/26-27/188', v_today - 12, v_today + 2, 12950, 0, auth.uid());

  INSERT INTO public.purchase_orders (supplier_id, status, job_card_id, created_by)
  VALUES (v_sup_navrang, 'draft', v_jc3, auth.uid())
  RETURNING id INTO v_po3;

  INSERT INTO public.purchase_order_lines (po_id, paper_id, reels, qty, rate) VALUES
    (v_po3, p_20_200_40, 2, 500, 47.00),
    (v_po3, p_20_180_40, 1, 400, 45.00);

  DELETE FROM public.stock_notifications WHERE is_read = true;
END;
$$;

-- Sync notifications for any existing supplier invoices
DO $$
DECLARE
  v_id bigint;
BEGIN
  FOR v_id IN SELECT id FROM public.supplier_invoices LOOP
    PERFORM public.sync_stock_notification('payable', v_id);
  END LOOP;
END;
$$;
