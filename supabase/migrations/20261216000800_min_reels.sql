-- Add minimum reel count threshold (default 3 reels) to paper specs
-- and include reel count in low-stock views & automatic notifications.

ALTER TABLE public.papers
  ADD COLUMN IF NOT EXISTS low_stock_reels integer NOT NULL DEFAULT 3 CHECK (low_stock_reels >= 0);

-- Append new columns at the end of v_reel_stock to stay compatible with existing column positions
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
      p.low_stock_kg > 0
      AND COALESCE(SUM(CASE WHEN rm.direction = 'in' AND rm.kg IS NULL THEN rm.reels ELSE 0 END), 0) = 0
      AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN COALESCE(rm.kg, 0) ELSE -COALESCE(rm.kg, 0) END), 0) < p.low_stock_kg
    )
    OR (
      p.low_stock_reels > 0
      AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE -rm.reels END), 0) < p.low_stock_reels
    )
  ) AS is_low,
  p.low_stock_reels,
  (
    p.low_stock_kg > 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' AND rm.kg IS NULL THEN rm.reels ELSE 0 END), 0) = 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN COALESCE(rm.kg, 0) ELSE -COALESCE(rm.kg, 0) END), 0) < p.low_stock_kg
  ) AS is_low_kg,
  (
    p.low_stock_reels > 0
    AND COALESCE(SUM(CASE WHEN rm.direction = 'in' THEN rm.reels ELSE -rm.reels END), 0) < p.low_stock_reels
  ) AS is_low_reels
FROM public.papers p
LEFT JOIN public.reel_moves rm ON rm.paper_id = p.id
GROUP BY p.id;

-- Append detail and shortfall_label to v_low_stock_items so reel & kg thresholds display clearly
CREATE OR REPLACE VIEW public.v_low_stock_items
WITH (security_invoker = true) AS
SELECT
  'paper'::text AS category,
  rs.paper_id AS ref_id,
  (rs.bf || ' BF · ' || rs.gsm || ' GSM · ' || trim(to_char(rs.width_inch, 'FM999990.##')) || '″ ' || rs.colour) AS label,
  CASE
    WHEN rs.is_low_reels AND NOT rs.is_low_kg THEN rs.reels_balance::numeric(12, 2)
    ELSE rs.kg_balance::numeric(12, 2)
  END AS current_qty,
  CASE
    WHEN rs.is_low_reels AND NOT rs.is_low_kg THEN rs.low_stock_reels::numeric(12, 2)
    ELSE rs.low_stock_kg::numeric(12, 2)
  END AS min_qty,
  CASE
    WHEN rs.is_low_reels AND NOT rs.is_low_kg THEN GREATEST(rs.low_stock_reels - rs.reels_balance, 0)::numeric(12, 2)
    ELSE ROUND(GREATEST(rs.low_stock_kg - rs.kg_balance, 0), 2)
  END AS shortfall,
  CASE
    WHEN rs.is_low_reels AND NOT rs.is_low_kg THEN 'reels'::text
    ELSE 'kg'::text
  END AS unit,
  ('/stock/paper/' || rs.paper_id)::text AS href,
  (
    rs.reels_balance || ' ' || CASE WHEN rs.reels_balance = 1 THEN 'reel' ELSE 'reels' END
    || CASE
         WHEN rs.reels_unweighed = 0 THEN ' · ' || trim(to_char(rs.kg_balance, 'FM999999990.##')) || ' kg'
         ELSE ' (unweighed)'
       END
    || ' · Min '
    || CASE
         WHEN rs.low_stock_reels > 0 AND rs.low_stock_kg > 0
           THEN rs.low_stock_reels || ' reels / ' || trim(to_char(rs.low_stock_kg, 'FM999999990.##')) || ' kg'
         WHEN rs.low_stock_reels > 0
           THEN rs.low_stock_reels || ' reels'
         ELSE trim(to_char(rs.low_stock_kg, 'FM999999990.##')) || ' kg'
       END
  ) AS detail,
  (
    CASE
      WHEN rs.is_low_reels AND rs.is_low_kg THEN
        '−' || GREATEST(rs.low_stock_reels - rs.reels_balance, 0)
        || ' ' || CASE WHEN GREATEST(rs.low_stock_reels - rs.reels_balance, 0) = 1 THEN 'reel' ELSE 'reels' END
        || ' · −' || trim(to_char(ROUND(GREATEST(rs.low_stock_kg - rs.kg_balance, 0), 2), 'FM999999990.##')) || ' kg'
      WHEN rs.is_low_reels THEN
        '−' || GREATEST(rs.low_stock_reels - rs.reels_balance, 0)
        || ' ' || CASE WHEN GREATEST(rs.low_stock_reels - rs.reels_balance, 0) = 1 THEN 'reel' ELSE 'reels' END
      ELSE
        '−' || trim(to_char(ROUND(GREATEST(rs.low_stock_kg - rs.kg_balance, 0), 2), 'FM999999990.##')) || ' kg'
    END
  ) AS shortfall_label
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
  ('/items/' || fg.item_id)::text AS href,
  ('Current: ' || fg.fg_pcs || ' pcs · Min: ' || fg.min_stock_pcs || ' pcs') AS detail,
  ('−' || GREATEST(fg.min_stock_pcs - fg.fg_pcs, 0) || ' pcs') AS shortfall_label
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
  '/stock?tab=loose&filter=low'::text AS href,
  (
    'Current: ' || trim(to_char(ls.qty_balance, 'FM999999990.##')) || ' ' || ls.unit
    || ' · Min: ' || trim(to_char(ls.min_stock_qty, 'FM999999990.##')) || ' ' || ls.unit
  ) AS detail,
  ('−' || trim(to_char(ROUND(GREATEST(ls.min_stock_qty - ls.qty_balance, 0), 2), 'FM999999990.##')) || ' ' || ls.unit) AS shortfall_label
FROM public.v_loose_stock ls
WHERE ls.active = true AND ls.is_low = true;

-- Update notification sync helper to check both reel count and weight for papers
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

DROP TRIGGER IF EXISTS trg_papers_notif ON public.papers;
CREATE TRIGGER trg_papers_notif
  AFTER UPDATE OF low_stock_kg, low_stock_reels, active ON public.papers
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_paper_notif();

-- Refresh notifications for existing paper specs so low-reel wording is immediately in sync
DO $$
DECLARE
  v_id bigint;
BEGIN
  FOR v_id IN SELECT id FROM public.papers LOOP
    PERFORM public.sync_stock_notification('paper', v_id);
  END LOOP;
END;
$$;
