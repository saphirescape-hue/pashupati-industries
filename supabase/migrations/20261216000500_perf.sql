-- Performance indexes and single-roundtrip Today summary RPC

CREATE INDEX IF NOT EXISTS idx_plants_customer ON public.plants (customer_id);
CREATE INDEX IF NOT EXISTS idx_item_papers_item ON public.item_papers (item_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_customer_date ON public.sales_orders (customer_id, po_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_order_lines_order ON public.sales_order_lines (order_id);
CREATE INDEX IF NOT EXISTS idx_dispatches_order_line ON public.dispatches (order_line_id);
CREATE INDEX IF NOT EXISTS idx_job_cards_order_line ON public.job_cards (order_line_id);
CREATE INDEX IF NOT EXISTS idx_job_cards_status ON public.job_cards (status);
CREATE INDEX IF NOT EXISTS idx_job_stage_logs_job ON public.job_stage_logs (job_card_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON public.purchase_orders (supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchase_order_lines_po ON public.purchase_order_lines (po_id);
CREATE INDEX IF NOT EXISTS idx_supplier_invoices_po ON public.supplier_invoices (po_id);
CREATE INDEX IF NOT EXISTS idx_grns_po ON public.grns (po_id);
CREATE INDEX IF NOT EXISTS idx_grn_lines_grn ON public.grn_lines (grn_id);
CREATE INDEX IF NOT EXISTS idx_grn_lines_po_line ON public.grn_lines (po_line_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.tickets (status);
CREATE INDEX IF NOT EXISTS idx_reel_moves_paper ON public.reel_moves (paper_id);
CREATE INDEX IF NOT EXISTS idx_reel_moves_job ON public.reel_moves (job_card_id) WHERE job_card_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_loose_moves_mat ON public.loose_moves (loose_material_id);
CREATE INDEX IF NOT EXISTS idx_fg_moves_item ON public.fg_moves (item_id);
CREATE INDEX IF NOT EXISTS idx_fg_moves_job ON public.fg_moves (job_card_id) WHERE job_card_id IS NOT NULL;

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
    'unweighed_papers', rs.unweighed_papers,
    'open_tickets', tk.open_tickets,
    'draft_pos', po.draft_pos,
    'total_payable', po.total_payable,
    'running_machines', mach.running_machines
  )
  FROM ol, jc, rs, tk, po, mach;
$$;
