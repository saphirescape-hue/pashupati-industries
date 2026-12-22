-- Keep payable amounts & deadline details strictly inside the supplier purchase order.
-- Remove payable alerts from global stock notifications / header bell and Today summary.

DROP TRIGGER IF EXISTS trg_supplier_invoices_notif ON public.supplier_invoices;
DROP FUNCTION IF EXISTS public.trg_sync_payable_notif();

DELETE FROM public.stock_notifications WHERE category = 'payable';

-- Header bell counts ONLY stock notifications (Paper Reels, Finished Goods, Loose Materials)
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
      SELECT COUNT(*)::integer
      FROM public.stock_notifications
      WHERE is_read = false
        AND category IN ('paper', 'fg', 'loose')
    )
  );
$$;

-- Today summary without payable amounts or payable details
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
      AND category IN ('paper', 'fg', 'loose')
  ),
  tk AS (
    SELECT COUNT(*)::integer AS open_tickets
    FROM public.tickets
    WHERE status = 'open'
  ),
  po AS (
    SELECT
      COUNT(*) FILTER (WHERE status = 'draft')::integer AS draft_pos
    FROM public.purchase_orders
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
    'running_machines', mach.running_machines
  )
  FROM ol, jc, rs, fgs, lss, al, tk, po, mach;
$$;
