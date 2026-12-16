-- Pashupati Industries: Triggers, Role Guards & Atomic Operations

-- 1. Auth & Roles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_count integer;
  v_role public.user_role;
  v_name text;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.profiles;
  v_role := CASE WHEN v_count = 0 THEN 'owner'::public.user_role ELSE 'office'::public.user_role END;
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(COALESCE(NEW.email, 'Staff'), '@', 1)
  );

  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.my_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.set_role(p_user uuid, p_role public.user_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF public.my_role() IS DISTINCT FROM 'owner'::public.user_role THEN
    RAISE EXCEPTION 'Only the owner can change staff roles.';
  END IF;

  IF p_user = auth.uid() AND p_role <> 'owner'::public.user_role THEN
    RAISE EXCEPTION 'Owner cannot demote themself.';
  END IF;

  UPDATE public.profiles SET role = p_role WHERE id = p_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff user not found.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_machine_pulse(p_machine_id bigint, p_pcs_per_pulse integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF public.my_role() IS DISTINCT FROM 'owner'::public.user_role THEN
    RAISE EXCEPTION 'Only the owner can change machine counter settings.';
  END IF;

  IF p_pcs_per_pulse IS NULL OR p_pcs_per_pulse <= 0 THEN
    RAISE EXCEPTION 'Pieces per count must be greater than zero.';
  END IF;

  UPDATE public.machines SET pcs_per_pulse = p_pcs_per_pulse WHERE id = p_machine_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Machine not found.';
  END IF;
END;
$$;

-- 2. Dispatch -> Finished Goods Trigger
CREATE OR REPLACE FUNCTION public.dispatch_to_fg()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_item_id bigint;
BEGIN
  SELECT item_id INTO v_item_id
  FROM public.sales_order_lines
  WHERE id = NEW.order_line_id;

  INSERT INTO public.fg_moves (item_id, qty, reason, dispatch_id, remarks, created_by)
  VALUES (
    v_item_id,
    -NEW.qty,
    'dispatch',
    NEW.id,
    COALESCE('Challan ' || NULLIF(trim(NEW.challan_no), ''), 'Dispatch'),
    NEW.created_by
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_dispatch_to_fg
  AFTER INSERT ON public.dispatches
  FOR EACH ROW EXECUTE FUNCTION public.dispatch_to_fg();

-- 3. Purchase Order & Line Guards
CREATE OR REPLACE FUNCTION public.purchase_order_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_line_count integer;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'draft' AND NEW.status = 'approved' THEN
      IF public.my_role() IS DISTINCT FROM 'owner'::public.user_role THEN
        RAISE EXCEPTION 'Only the owner can approve a supplier PO. Switch to Owner to approve.';
      END IF;
      SELECT COUNT(*) INTO v_line_count
      FROM public.purchase_order_lines
      WHERE po_id = NEW.id;
      IF v_line_count = 0 THEN
        RAISE EXCEPTION 'Add at least one line before approving this supplier PO.';
      END IF;
      NEW.approved_by := auth.uid();
      NEW.approved_at := now();
    ELSIF OLD.status = 'approved' AND NEW.status = 'sent' THEN
      NEW.sent_at := now();
    ELSIF NEW.status = 'cancelled' THEN
      IF OLD.status NOT IN ('draft', 'approved') THEN
        RAISE EXCEPTION 'Only draft or approved supplier POs can be cancelled.';
      END IF;
    ELSIF NEW.status IN ('partially_received', 'received') THEN
      IF OLD.status NOT IN ('sent', 'partially_received') THEN
        RAISE EXCEPTION 'Mark the PO as sent before receiving goods.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Cannot change supplier PO status from % to %.', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_purchase_order_guard
  BEFORE UPDATE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.purchase_order_guard();

CREATE OR REPLACE FUNCTION public.purchase_line_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_po_id bigint;
  v_status public.purchase_status;
BEGIN
  v_po_id := COALESCE(NEW.po_id, OLD.po_id);
  SELECT status INTO v_status FROM public.purchase_orders WHERE id = v_po_id;

  IF v_status IS DISTINCT FROM 'draft'::public.purchase_status THEN
    RAISE EXCEPTION 'Supplier PO lines can only be changed while the PO is a draft.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_purchase_line_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_order_lines
  FOR EACH ROW EXECUTE FUNCTION public.purchase_line_guard();

-- 4. Goods Receipt -> Stock, Tickets & PO Status Trigger
CREATE OR REPLACE FUNCTION public.grn_line_received()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_grn public.grns%ROWTYPE;
  v_line public.purchase_order_lines%ROWTYPE;
  v_all_received boolean;
  v_any_received boolean;
BEGIN
  SELECT * INTO v_grn FROM public.grns WHERE id = NEW.grn_id;
  SELECT * INTO v_line FROM public.purchase_order_lines WHERE id = NEW.po_line_id;

  IF NEW.status IN ('ok', 'rate_issue') THEN
    IF v_line.paper_id IS NOT NULL AND (NEW.qty > 0 OR NEW.reels > 0) THEN
      INSERT INTO public.reel_moves (paper_id, direction, move_date, reels, kg, grn_line_id, remarks, created_by)
      VALUES (
        v_line.paper_id,
        'in',
        v_grn.received_date,
        NEW.reels,
        CASE WHEN NEW.qty > 0 THEN NEW.qty ELSE NULL END,
        NEW.id,
        'GRN for PP-' || v_grn.po_id || COALESCE(' · ' || NULLIF(trim(NEW.remarks), ''), ''),
        v_grn.created_by
      );
    ELSIF v_line.loose_material_id IS NOT NULL AND NEW.qty > 0 THEN
      INSERT INTO public.loose_moves (loose_material_id, direction, move_date, qty, grn_line_id, remarks, created_by)
      VALUES (
        v_line.loose_material_id,
        'in',
        v_grn.received_date,
        NEW.qty,
        NEW.id,
        'GRN for PP-' || v_grn.po_id || COALESCE(' · ' || NULLIF(trim(NEW.remarks), ''), ''),
        v_grn.created_by
      );
    END IF;
  END IF;

  IF NEW.status <> 'ok' THEN
    IF length(trim(NEW.remarks)) = 0 THEN
      RAISE EXCEPTION 'Enter a remark describing the issue for non-OK receipt lines.';
    END IF;
    INSERT INTO public.tickets (grn_line_id, issue, status, remarks)
    VALUES (NEW.id, NEW.status, 'open', NEW.remarks);
  END IF;

  WITH line_totals AS (
    SELECT
      pol.id,
      pol.qty AS ordered_qty,
      COALESCE(SUM(CASE WHEN gl.status IN ('ok', 'rate_issue') THEN gl.qty ELSE 0 END), 0) AS accepted_qty
    FROM public.purchase_order_lines pol
    LEFT JOIN public.grn_lines gl ON gl.po_line_id = pol.id
    WHERE pol.po_id = v_grn.po_id
    GROUP BY pol.id
  )
  SELECT
    BOOL_AND(accepted_qty >= ordered_qty),
    BOOL_OR(accepted_qty > 0)
  INTO v_all_received, v_any_received
  FROM line_totals;

  IF COALESCE(v_all_received, false) THEN
    UPDATE public.purchase_orders SET status = 'received' WHERE id = v_grn.po_id;
  ELSIF COALESCE(v_any_received, false) THEN
    UPDATE public.purchase_orders SET status = 'partially_received' WHERE id = v_grn.po_id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_grn_line_received
  AFTER INSERT ON public.grn_lines
  FOR EACH ROW EXECUTE FUNCTION public.grn_line_received();

-- 5. Atomic Business RPCs (preventing stock race conditions & double issues)

CREATE OR REPLACE FUNCTION public.create_customer_order(
  p_po_no text,
  p_po_date date,
  p_customer_id bigint,
  p_plant_id bigint,
  p_notes text,
  p_lines jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_order_id bigint;
  v_line jsonb;
  v_item_id bigint;
  v_qty integer;
  v_rate numeric(12, 2);
  v_plant_customer bigint;
BEGIN
  IF p_lines IS NULL OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Add at least one box item line to the customer PO.';
  END IF;

  SELECT customer_id INTO v_plant_customer FROM public.plants WHERE id = p_plant_id;
  IF v_plant_customer IS DISTINCT FROM p_customer_id THEN
    RAISE EXCEPTION 'Selected unit does not belong to the chosen customer.';
  END IF;

  INSERT INTO public.sales_orders (po_no, po_date, customer_id, plant_id, notes, created_by)
  VALUES (trim(p_po_no), p_po_date, p_customer_id, p_plant_id, COALESCE(trim(p_notes), ''), auth.uid())
  RETURNING id INTO v_order_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_item_id := (v_line ->> 'item_id')::bigint;
    v_qty := (v_line ->> 'qty')::integer;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Each order line needs a quantity greater than zero.';
    END IF;

    SELECT rate INTO v_rate FROM public.items WHERE id = v_item_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected item was not found.';
    END IF;

    INSERT INTO public.sales_order_lines (order_id, item_id, qty, rate)
    VALUES (v_order_id, v_item_id, v_qty, v_rate);
  END LOOP;

  RETURN v_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.dispatch_order_line(
  p_order_line_id bigint,
  p_dispatch_date date,
  p_qty integer,
  p_challan_no text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_line public.sales_order_lines%ROWTYPE;
  v_cancelled boolean;
  v_dispatched integer;
  v_remaining integer;
  v_fg_pcs integer;
  v_dispatch_id bigint;
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'Dispatch quantity must be greater than zero.';
  END IF;

  SELECT * INTO v_line FROM public.sales_order_lines WHERE id = p_order_line_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PO line not found.';
  END IF;

  SELECT cancelled INTO v_cancelled FROM public.sales_orders WHERE id = v_line.order_id;
  IF v_cancelled THEN
    RAISE EXCEPTION 'Cannot dispatch against a cancelled PO.';
  END IF;

  -- Serialize concurrent finished goods checks for this item
  PERFORM id FROM public.items WHERE id = v_line.item_id FOR UPDATE;

  SELECT COALESCE(SUM(qty), 0)::integer INTO v_dispatched
  FROM public.dispatches
  WHERE order_line_id = p_order_line_id;

  v_remaining := GREATEST(v_line.qty - v_dispatched, 0);
  IF p_qty > v_remaining THEN
    RAISE EXCEPTION 'Cannot dispatch % pcs — only % pcs remaining on this PO line.', p_qty, v_remaining;
  END IF;

  SELECT COALESCE(SUM(qty), 0)::integer INTO v_fg_pcs
  FROM public.fg_moves
  WHERE item_id = v_line.item_id;

  IF p_qty > v_fg_pcs THEN
    RAISE EXCEPTION 'Cannot dispatch % pcs — only % pcs in finished goods stock. Finish a job card first.', p_qty, GREATEST(v_fg_pcs, 0);
  END IF;

  INSERT INTO public.dispatches (order_line_id, dispatch_date, qty, challan_no, created_by)
  VALUES (p_order_line_id, p_dispatch_date, p_qty, NULLIF(trim(COALESCE(p_challan_no, '')), ''), auth.uid())
  RETURNING id INTO v_dispatch_id;

  RETURN v_dispatch_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_reel_move(
  p_paper_id bigint,
  p_direction public.stock_direction,
  p_move_date date,
  p_reels integer,
  p_kg numeric,
  p_remarks text DEFAULT ''
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_reels_bal integer;
  v_kg_bal numeric(12, 2);
  v_move_id bigint;
BEGIN
  IF COALESCE(p_reels, 0) <= 0 AND COALESCE(p_kg, 0) <= 0 THEN
    RAISE EXCEPTION 'Enter reels and/or kg greater than zero.';
  END IF;

  PERFORM id FROM public.papers WHERE id = p_paper_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Paper spec not found.';
  END IF;

  IF p_direction = 'used' THEN
    SELECT
      COALESCE(SUM(CASE WHEN direction = 'in' THEN reels ELSE -reels END), 0)::integer,
      ROUND(COALESCE(SUM(CASE WHEN direction = 'in' THEN COALESCE(kg, 0) ELSE -COALESCE(kg, 0) END), 0), 2)
    INTO v_reels_bal, v_kg_bal
    FROM public.reel_moves
    WHERE paper_id = p_paper_id;

    IF COALESCE(p_reels, 0) > v_reels_bal THEN
      RAISE EXCEPTION 'Cannot use % reels — only % reels in stock.', p_reels, v_reels_bal;
    END IF;
    IF COALESCE(p_kg, 0) > v_kg_bal THEN
      RAISE EXCEPTION 'Cannot use % kg — only % kg weighed stock available. Weigh opening reels first if needed.', p_kg, v_kg_bal;
    END IF;
  END IF;

  INSERT INTO public.reel_moves (paper_id, direction, move_date, reels, kg, remarks, created_by)
  VALUES (
    p_paper_id,
    p_direction,
    p_move_date,
    COALESCE(p_reels, 0),
    p_kg,
    COALESCE(trim(p_remarks), ''),
    auth.uid()
  )
  RETURNING id INTO v_move_id;

  RETURN v_move_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.weigh_unweighed_reels(
  p_paper_id bigint,
  p_total_kg numeric
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_first_id bigint;
  v_updated integer;
BEGIN
  IF p_total_kg IS NULL OR p_total_kg <= 0 THEN
    RAISE EXCEPTION 'Enter total weight in kg greater than zero.';
  END IF;

  PERFORM id FROM public.papers WHERE id = p_paper_id FOR UPDATE;

  SELECT id INTO v_first_id
  FROM public.reel_moves
  WHERE paper_id = p_paper_id AND direction = 'in' AND kg IS NULL
  ORDER BY id
  LIMIT 1;

  IF v_first_id IS NULL THEN
    RAISE EXCEPTION 'There are no unweighed reels left for this paper spec.';
  END IF;

  UPDATE public.reel_moves
  SET kg = CASE WHEN id = v_first_id THEN ROUND(p_total_kg, 2) ELSE 0 END
  WHERE paper_id = p_paper_id AND direction = 'in' AND kg IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_loose_move(
  p_loose_material_id bigint,
  p_direction public.stock_direction,
  p_move_date date,
  p_qty numeric,
  p_remarks text DEFAULT ''
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_bal numeric(12, 2);
  v_move_id bigint;
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero.';
  END IF;

  PERFORM id FROM public.loose_materials WHERE id = p_loose_material_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loose material not found.';
  END IF;

  IF p_direction = 'used' THEN
    SELECT ROUND(COALESCE(SUM(CASE WHEN direction = 'in' THEN qty ELSE -qty END), 0), 2)
    INTO v_bal
    FROM public.loose_moves
    WHERE loose_material_id = p_loose_material_id;

    IF p_qty > v_bal THEN
      RAISE EXCEPTION 'Cannot use % — only % in stock.', p_qty, v_bal;
    END IF;
  END IF;

  INSERT INTO public.loose_moves (loose_material_id, direction, move_date, qty, remarks, created_by)
  VALUES (p_loose_material_id, p_direction, p_move_date, ROUND(p_qty, 2), COALESCE(trim(p_remarks), ''), auth.uid())
  RETURNING id INTO v_move_id;

  RETURN v_move_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_fg_stock(
  p_item_id bigint,
  p_qty integer,
  p_reason public.fg_reason,
  p_remarks text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_bal integer;
  v_move_id bigint;
BEGIN
  IF p_qty IS NULL OR p_qty = 0 THEN
    RAISE EXCEPTION 'Enter a positive or negative piece adjustment (not zero).';
  END IF;

  IF length(trim(COALESCE(p_remarks, ''))) = 0 THEN
    RAISE EXCEPTION 'Enter a remark for this finished-goods stock adjustment.';
  END IF;

  PERFORM id FROM public.items WHERE id = p_item_id FOR UPDATE;
  SELECT COALESCE(SUM(qty), 0)::integer INTO v_bal FROM public.fg_moves WHERE item_id = p_item_id;

  IF v_bal + p_qty < 0 THEN
    RAISE EXCEPTION 'Adjustment would make finished-goods stock negative (% available).', v_bal;
  END IF;

  INSERT INTO public.fg_moves (item_id, qty, reason, remarks, created_by)
  VALUES (p_item_id, p_qty, p_reason, trim(p_remarks), auth.uid())
  RETURNING id INTO v_move_id;

  RETURN v_move_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_job_card(p_job_id bigint)
RETURNS public.job_status
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_job public.job_cards%ROWTYPE;
  v_short_count integer;
  v_new_status public.job_status;
BEGIN
  SELECT * INTO v_job FROM public.job_cards WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job card not found.';
  END IF;

  IF v_job.status NOT IN ('draft', 'awaiting_material') THEN
    RAISE EXCEPTION 'Only draft or waiting jobs can be started.';
  END IF;

  SELECT COUNT(*) INTO v_short_count
  FROM public.v_job_material_check
  WHERE job_card_id = p_job_id AND kg_short > 0;

  v_new_status := CASE
    WHEN v_short_count > 0 THEN 'awaiting_material'::public.job_status
    ELSE 'in_production'::public.job_status
  END;

  UPDATE public.job_cards SET status = v_new_status WHERE id = p_job_id;
  RETURN v_new_status;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_job_card(p_job_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_job public.job_cards%ROWTYPE;
  v_logs integer;
  v_issued numeric;
BEGIN
  SELECT * INTO v_job FROM public.job_cards WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job card not found.';
  END IF;

  IF v_job.status IN ('done', 'cancelled') THEN
    RAISE EXCEPTION 'This job card is already closed.';
  END IF;

  SELECT COUNT(*) INTO v_logs FROM public.job_stage_logs WHERE job_card_id = p_job_id;
  SELECT COALESCE(SUM(COALESCE(kg, 0)), 0) INTO v_issued
  FROM public.reel_moves
  WHERE job_card_id = p_job_id AND direction = 'used';

  IF v_logs > 0 OR v_issued > 0 THEN
    RAISE EXCEPTION 'Cannot cancel a job after paper has been issued or stages have run.';
  END IF;

  UPDATE public.job_cards SET status = 'cancelled' WHERE id = p_job_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.order_short_paper(p_job_id bigint, p_supplier_id bigint)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_po_id bigint;
  v_row RECORD;
  v_added integer := 0;
BEGIN
  PERFORM id FROM public.job_cards WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job card not found.';
  END IF;

  INSERT INTO public.purchase_orders (supplier_id, status, job_card_id, created_by)
  VALUES (p_supplier_id, 'draft', p_job_id, auth.uid())
  RETURNING id INTO v_po_id;

  FOR v_row IN
    SELECT paper_id, SUM(kg_short) AS short_kg
    FROM public.v_job_material_check
    WHERE job_card_id = p_job_id AND kg_short > 0
    GROUP BY paper_id
  LOOP
    INSERT INTO public.purchase_order_lines (po_id, paper_id, qty, rate)
    VALUES (v_po_id, v_row.paper_id, ROUND(v_row.short_kg, 2), 0);
    v_added := v_added + 1;
  END LOOP;

  IF v_added = 0 THEN
    RAISE EXCEPTION 'No paper is currently short for this job card.';
  END IF;

  RETURN v_po_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_recipe_paper(p_job_id bigint)
RETURNS numeric
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_job public.job_cards%ROWTYPE;
  v_already_issued numeric(12, 2);
  v_total_issued numeric(12, 2) := 0;
  v_row RECORD;
  v_avail numeric(12, 2);
BEGIN
  SELECT * INTO v_job FROM public.job_cards WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job card not found.';
  END IF;

  IF v_job.status <> 'in_production' THEN
    RAISE EXCEPTION 'Job must be In production before issuing recipe paper.';
  END IF;

  SELECT COALESCE(SUM(COALESCE(kg, 0)), 0) INTO v_already_issued
  FROM public.reel_moves
  WHERE job_card_id = p_job_id AND direction = 'used';

  IF v_already_issued > 0 THEN
    RAISE EXCEPTION 'Recipe paper was already issued (% kg) for JC-%. Record any extra paper manually on the Stock screen.', v_already_issued, p_job_id;
  END IF;

  FOR v_row IN
    SELECT ip.paper_id, ROUND(SUM((v_job.qty::numeric * ip.kg_per_1000) / 1000.0), 2) AS req_kg
    FROM public.item_papers ip
    WHERE ip.item_id = v_job.item_id
    GROUP BY ip.paper_id
  LOOP
    PERFORM id FROM public.papers WHERE id = v_row.paper_id FOR UPDATE;
    SELECT ROUND(COALESCE(SUM(CASE WHEN direction = 'in' THEN COALESCE(kg, 0) ELSE -COALESCE(kg, 0) END), 0), 2)
    INTO v_avail
    FROM public.reel_moves
    WHERE paper_id = v_row.paper_id;

    IF v_avail < v_row.req_kg THEN
      RAISE EXCEPTION 'Short paper stock while issuing: need % kg, only % kg weighed stock available.', v_row.req_kg, v_avail;
    END IF;

    INSERT INTO public.reel_moves (paper_id, direction, move_date, reels, kg, job_card_id, remarks, created_by)
    VALUES (
      v_row.paper_id,
      'used',
      CURRENT_DATE,
      0,
      v_row.req_kg,
      p_job_id,
      'Recipe issue for JC-' || p_job_id,
      auth.uid()
    );

    v_total_issued := v_total_issued + v_row.req_kg;
  END LOOP;

  IF v_total_issued = 0 THEN
    RAISE EXCEPTION 'This item has no paper recipe layers to issue.';
  END IF;

  RETURN v_total_issued;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_stage(
  p_job_id bigint,
  p_stage public.production_stage,
  p_counter_start bigint DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_job public.job_cards%ROWTYPE;
  v_machine public.machines%ROWTYPE;
  v_busy_job bigint;
  v_log_id bigint;
BEGIN
  SELECT * INTO v_job FROM public.job_cards WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job card not found.';
  END IF;

  IF v_job.status <> 'in_production' THEN
    RAISE EXCEPTION 'Start the job into production before running stages.';
  END IF;

  SELECT * INTO v_machine
  FROM public.machines
  WHERE stage = p_stage
  ORDER BY id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No machine configured for stage %.', p_stage;
  END IF;

  SELECT job_card_id INTO v_busy_job
  FROM public.job_stage_logs
  WHERE machine_id = v_machine.id AND ended_at IS NULL
  LIMIT 1;

  IF v_busy_job IS NOT NULL THEN
    RAISE EXCEPTION '% is currently running JC-%. End that stage first.', v_machine.name, v_busy_job;
  END IF;

  IF p_counter_start IS NOT NULL AND p_counter_start < 0 THEN
    RAISE EXCEPTION 'Start counter reading cannot be negative.';
  END IF;

  INSERT INTO public.job_stage_logs (job_card_id, stage, machine_id, counter_start, started_by)
  VALUES (p_job_id, p_stage, v_machine.id, p_counter_start, auth.uid())
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_stage(
  p_log_id bigint,
  p_good_qty integer DEFAULT NULL,
  p_reject_qty integer DEFAULT 0,
  p_counter_end bigint DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_log public.job_stage_logs%ROWTYPE;
  v_machine public.machines%ROWTYPE;
  v_reject integer;
  v_good integer;
BEGIN
  SELECT * INTO v_log FROM public.job_stage_logs WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stage run not found.';
  END IF;

  IF v_log.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'This stage run is already ended.';
  END IF;

  SELECT * INTO v_machine FROM public.machines WHERE id = v_log.machine_id;
  v_reject := COALESCE(p_reject_qty, 0);
  IF v_reject < 0 THEN
    RAISE EXCEPTION 'Rejected pieces cannot be negative.';
  END IF;

  IF p_counter_end IS NOT NULL THEN
    IF p_counter_end < 0 THEN
      RAISE EXCEPTION 'End reading cannot be negative.';
    END IF;
    IF v_log.counter_start IS NOT NULL AND p_counter_end < v_log.counter_start THEN
      RAISE EXCEPTION 'End reading (%) cannot be lower than start reading (%).', p_counter_end, v_log.counter_start;
    END IF;
  END IF;

  IF p_good_qty IS NOT NULL THEN
    IF p_good_qty < 0 THEN
      RAISE EXCEPTION 'Good pieces cannot be negative.';
    END IF;
    v_good := p_good_qty;
  ELSIF v_log.counter_start IS NOT NULL AND p_counter_end IS NOT NULL THEN
    v_good := ((p_counter_end - v_log.counter_start) * v_machine.pcs_per_pulse)::integer - v_reject;
    IF v_good < 0 THEN
      RAISE EXCEPTION 'Calculated good pieces (%) cannot be negative after subtracting % rejected.', v_good, v_reject;
    END IF;
  ELSE
    RAISE EXCEPTION 'Type good pieces, or enter both start and end counter readings.';
  END IF;

  UPDATE public.job_stage_logs
  SET
    counter_end = p_counter_end,
    good_qty = v_good,
    reject_qty = v_reject,
    ended_at = now(),
    ended_by = auth.uid()
  WHERE id = p_log_id;

  RETURN v_good;
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_job(p_job_id bigint, p_good_qty integer)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_job public.job_cards%ROWTYPE;
  v_open_count integer;
BEGIN
  SELECT * INTO v_job FROM public.job_cards WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job card not found.';
  END IF;

  IF v_job.status <> 'in_production' THEN
    RAISE EXCEPTION 'Only a job in production can be finished.';
  END IF;

  SELECT COUNT(*) INTO v_open_count
  FROM public.job_stage_logs
  WHERE job_card_id = p_job_id AND ended_at IS NULL;

  IF v_open_count > 0 THEN
    RAISE EXCEPTION 'End the running stage before finishing JC-%.', p_job_id;
  END IF;

  IF p_good_qty IS NULL OR p_good_qty <= 0 THEN
    RAISE EXCEPTION 'Enter finished good quantity greater than zero.';
  END IF;

  UPDATE public.job_cards
  SET status = 'done', completed_at = now()
  WHERE id = p_job_id;

  INSERT INTO public.fg_moves (item_id, qty, reason, job_card_id, remarks, created_by)
  VALUES (v_job.item_id, p_good_qty, 'production', p_job_id, 'Finished JC-' || p_job_id, auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.receive_goods(
  p_po_id bigint,
  p_received_date date,
  p_notes text,
  p_lines jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
  v_po public.purchase_orders%ROWTYPE;
  v_grn_id bigint;
  v_line jsonb;
  v_po_line_id bigint;
  v_reels integer;
  v_qty numeric(12, 2);
  v_status public.grn_line_status;
  v_remarks text;
BEGIN
  SELECT * INTO v_po FROM public.purchase_orders WHERE id = p_po_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier PO not found.';
  END IF;

  IF v_po.status NOT IN ('sent', 'partially_received') THEN
    RAISE EXCEPTION 'Goods can only be received once the supplier PO is marked sent.';
  END IF;

  IF p_lines IS NULL OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Enter at least one goods receipt line.';
  END IF;

  INSERT INTO public.grns (po_id, received_date, notes, created_by)
  VALUES (p_po_id, p_received_date, COALESCE(trim(p_notes), ''), auth.uid())
  RETURNING id INTO v_grn_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_po_line_id := (v_line ->> 'po_line_id')::bigint;
    v_reels := COALESCE((v_line ->> 'reels')::integer, 0);
    v_qty := COALESCE((v_line ->> 'qty')::numeric, 0);
    v_status := (v_line ->> 'status')::public.grn_line_status;
    v_remarks := COALESCE(trim(v_line ->> 'remarks'), '');

    IF NOT EXISTS (SELECT 1 FROM public.purchase_order_lines WHERE id = v_po_line_id AND po_id = p_po_id) THEN
      RAISE EXCEPTION 'Receipt line does not belong to PP-%.', p_po_id;
    END IF;

    INSERT INTO public.grn_lines (grn_id, po_line_id, reels, qty, status, remarks)
    VALUES (v_grn_id, v_po_line_id, v_reels, ROUND(v_qty, 2), v_status, v_remarks);
  END LOOP;

  RETURN v_grn_id;
END;
$$;
