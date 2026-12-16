-- Pashupati Industries Local Prototype: Core Schema, Views & RLS

-- Enums
CREATE TYPE public.user_role AS ENUM ('owner', 'office', 'store', 'floor');

CREATE TYPE public.production_stage AS ENUM (
  'corrugation',
  'paper_cutting',
  'pasting',
  'rotary',
  'rs4_printing',
  'stitching',
  'bundling'
);

CREATE TYPE public.job_status AS ENUM (
  'draft',
  'awaiting_material',
  'in_production',
  'done',
  'cancelled'
);

CREATE TYPE public.purchase_status AS ENUM (
  'draft',
  'approved',
  'sent',
  'partially_received',
  'received',
  'cancelled'
);

CREATE TYPE public.grn_line_status AS ENUM (
  'ok',
  'not_received',
  'defect',
  'rate_issue'
);

CREATE TYPE public.ticket_status AS ENUM ('open', 'resolved');

CREATE TYPE public.fg_reason AS ENUM (
  'opening',
  'production',
  'dispatch',
  'adjustment'
);

CREATE TYPE public.stock_direction AS ENUM ('in', 'used');

-- People & Masters
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL DEFAULT '',
  full_name text NOT NULL DEFAULT '',
  role public.user_role NOT NULL DEFAULT 'office',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.customers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.plants (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  unit text NOT NULL CHECK (length(trim(unit)) > 0),
  section text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX plants_unique_idx
  ON public.plants (customer_id, unit, COALESCE(section, ''));

CREATE TABLE public.items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code = upper(code) AND length(trim(code)) > 0),
  description text NOT NULL DEFAULT '',
  ply integer NOT NULL DEFAULT 3 CHECK (ply >= 1),
  length_mm numeric(10, 2) CHECK (length_mm IS NULL OR length_mm > 0),
  width_mm numeric(10, 2) CHECK (width_mm IS NULL OR width_mm > 0),
  height_mm numeric(10, 2) CHECK (height_mm IS NULL OR height_mm > 0),
  rate numeric(12, 2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  bundle_size integer NOT NULL DEFAULT 50 CHECK (bundle_size > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.papers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bf integer NOT NULL CHECK (bf > 0),
  gsm integer NOT NULL CHECK (gsm > 0),
  width_inch numeric(8, 2) NOT NULL CHECK (width_inch > 0),
  width_mm numeric(10, 1) GENERATED ALWAYS AS (round(width_inch * 25.4, 1)) STORED,
  colour text NOT NULL DEFAULT 'Kraft' CHECK (length(trim(colour)) > 0),
  low_stock_kg numeric(12, 2) NOT NULL DEFAULT 500 CHECK (low_stock_kg >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bf, gsm, width_inch, colour)
);

CREATE TABLE public.loose_materials (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  size_inch text,
  unit text NOT NULL DEFAULT 'nos' CHECK (length(trim(unit)) > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX loose_materials_unique_idx
  ON public.loose_materials (lower(name), COALESCE(lower(size_inch), ''), lower(unit));

CREATE TABLE public.item_papers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id bigint NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  layer integer NOT NULL CHECK (layer >= 1),
  paper_id bigint NOT NULL REFERENCES public.papers(id) ON DELETE RESTRICT,
  kg_per_1000 numeric(12, 3) NOT NULL CHECK (kg_per_1000 > 0),
  UNIQUE (item_id, layer)
);

CREATE TABLE public.suppliers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
  email text,
  phone text,
  supplies text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.machines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  stage public.production_stage NOT NULL,
  has_counter boolean NOT NULL DEFAULT false,
  pcs_per_pulse integer NOT NULL DEFAULT 1 CHECK (pcs_per_pulse > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Sales
CREATE TABLE public.sales_orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  po_no text NOT NULL CHECK (length(trim(po_no)) > 0),
  po_date date NOT NULL,
  customer_id bigint NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  plant_id bigint NOT NULL REFERENCES public.plants(id) ON DELETE RESTRICT,
  notes text NOT NULL DEFAULT '',
  cancelled boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, po_no)
);

CREATE TABLE public.sales_order_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  item_id bigint NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
  qty integer NOT NULL CHECK (qty > 0),
  rate numeric(12, 2) NOT NULL CHECK (rate >= 0),
  UNIQUE (order_id, item_id)
);

CREATE TABLE public.dispatches (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_line_id bigint NOT NULL REFERENCES public.sales_order_lines(id) ON DELETE RESTRICT,
  dispatch_date date NOT NULL,
  qty integer NOT NULL CHECK (qty > 0),
  challan_no text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Manufacturing
CREATE TABLE public.job_cards (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_line_id bigint REFERENCES public.sales_order_lines(id) ON DELETE RESTRICT,
  item_id bigint NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
  qty integer NOT NULL CHECK (qty > 0),
  status public.job_status NOT NULL DEFAULT 'draft',
  completed_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.job_stage_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_card_id bigint NOT NULL REFERENCES public.job_cards(id) ON DELETE CASCADE,
  stage public.production_stage NOT NULL,
  machine_id bigint NOT NULL REFERENCES public.machines(id) ON DELETE RESTRICT,
  counter_start bigint CHECK (counter_start IS NULL OR counter_start >= 0),
  counter_end bigint CHECK (counter_end IS NULL OR counter_end >= 0),
  good_qty integer NOT NULL DEFAULT 0 CHECK (good_qty >= 0),
  reject_qty integer NOT NULL DEFAULT 0 CHECK (reject_qty >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  started_by uuid REFERENCES auth.users(id),
  ended_by uuid REFERENCES auth.users(id)
);

CREATE UNIQUE INDEX job_stage_logs_one_open_per_machine
  ON public.job_stage_logs (machine_id)
  WHERE ended_at IS NULL;

-- Purchase
CREATE TABLE public.purchase_orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  supplier_id bigint NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  status public.purchase_status NOT NULL DEFAULT 'draft',
  job_card_id bigint REFERENCES public.job_cards(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  sent_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.purchase_order_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  po_id bigint NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  paper_id bigint REFERENCES public.papers(id) ON DELETE RESTRICT,
  loose_material_id bigint REFERENCES public.loose_materials(id) ON DELETE RESTRICT,
  reels integer CHECK (reels IS NULL OR reels >= 0),
  qty numeric(12, 2) NOT NULL CHECK (qty > 0),
  rate numeric(12, 2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  CHECK (
    (paper_id IS NOT NULL AND loose_material_id IS NULL)
    OR (paper_id IS NULL AND loose_material_id IS NOT NULL)
  )
);

CREATE TABLE public.supplier_invoices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  po_id bigint NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  invoice_no text NOT NULL CHECK (length(trim(invoice_no)) > 0),
  invoice_date date NOT NULL,
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  paid_amount numeric(14, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0 AND paid_amount <= amount),
  file_path text,
  file_name text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.grns (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  po_id bigint NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  received_date date NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.grn_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grn_id bigint NOT NULL REFERENCES public.grns(id) ON DELETE CASCADE,
  po_line_id bigint NOT NULL REFERENCES public.purchase_order_lines(id) ON DELETE RESTRICT,
  reels integer NOT NULL DEFAULT 0 CHECK (reels >= 0),
  qty numeric(12, 2) NOT NULL DEFAULT 0 CHECK (qty >= 0),
  status public.grn_line_status NOT NULL DEFAULT 'ok',
  remarks text NOT NULL DEFAULT ''
);

CREATE TABLE public.tickets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grn_line_id bigint NOT NULL UNIQUE REFERENCES public.grn_lines(id) ON DELETE CASCADE,
  issue public.grn_line_status NOT NULL CHECK (issue <> 'ok'),
  status public.ticket_status NOT NULL DEFAULT 'open',
  remarks text NOT NULL DEFAULT '',
  resolution_remarks text,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Stock Ledgers (never store balances directly)
CREATE TABLE public.reel_moves (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  paper_id bigint NOT NULL REFERENCES public.papers(id) ON DELETE RESTRICT,
  direction public.stock_direction NOT NULL,
  move_date date NOT NULL,
  reels integer NOT NULL DEFAULT 0 CHECK (reels >= 0),
  kg numeric(12, 2) CHECK (kg IS NULL OR kg >= 0),
  job_card_id bigint REFERENCES public.job_cards(id) ON DELETE SET NULL,
  grn_line_id bigint REFERENCES public.grn_lines(id) ON DELETE SET NULL,
  remarks text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.loose_moves (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  loose_material_id bigint NOT NULL REFERENCES public.loose_materials(id) ON DELETE RESTRICT,
  direction public.stock_direction NOT NULL,
  move_date date NOT NULL,
  qty numeric(12, 2) NOT NULL CHECK (qty > 0),
  job_card_id bigint REFERENCES public.job_cards(id) ON DELETE SET NULL,
  grn_line_id bigint REFERENCES public.grn_lines(id) ON DELETE SET NULL,
  remarks text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.fg_moves (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id bigint NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
  qty integer NOT NULL CHECK (qty <> 0),
  reason public.fg_reason NOT NULL,
  job_card_id bigint REFERENCES public.job_cards(id) ON DELETE SET NULL,
  dispatch_id bigint REFERENCES public.dispatches(id) ON DELETE SET NULL,
  remarks text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Views (security_invoker = true so caller RLS applies)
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
    COALESCE(SUM(CASE WHEN rm.direction = 'in' AND rm.kg IS NULL THEN rm.reels ELSE 0 END), 0) = 0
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
  ROUND(COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.qty ELSE -m.qty END), 0), 2) AS qty_balance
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
  FLOOR(COALESCE(SUM(fm.qty), 0)::numeric / i.bundle_size)::integer AS fg_bundles
FROM public.items i
LEFT JOIN public.fg_moves fm ON fm.item_id = i.id
GROUP BY i.id;

CREATE OR REPLACE VIEW public.v_order_lines
WITH (security_invoker = true) AS
WITH disp AS (
  SELECT order_line_id, COALESCE(SUM(qty), 0)::integer AS dispatched_qty
  FROM public.dispatches
  GROUP BY order_line_id
),
prod AS (
  SELECT order_line_id, COALESCE(SUM(qty), 0)::integer AS in_production_qty
  FROM public.job_cards
  WHERE order_line_id IS NOT NULL
    AND status IN ('draft', 'awaiting_material', 'in_production')
  GROUP BY order_line_id
)
SELECT
  sol.id AS order_line_id,
  so.id AS order_id,
  so.po_no,
  so.po_date,
  so.customer_id,
  c.name AS customer_name,
  so.plant_id,
  pl.unit,
  pl.section,
  so.notes,
  so.cancelled,
  sol.item_id,
  i.code AS item_code,
  i.description AS item_description,
  i.bundle_size,
  sol.qty,
  sol.rate,
  COALESCE(d.dispatched_qty, 0)::integer AS dispatched_qty,
  GREATEST(sol.qty - COALESCE(d.dispatched_qty, 0), 0)::integer AS remaining_qty,
  COALESCE(pr.in_production_qty, 0)::integer AS in_production_qty,
  COALESCE(fg.fg_pcs, 0)::integer AS fg_pcs,
  GREATEST(
    GREATEST(sol.qty - COALESCE(d.dispatched_qty, 0), 0)
    - GREATEST(COALESCE(fg.fg_pcs, 0), 0)
    - COALESCE(pr.in_production_qty, 0),
    0
  )::integer AS need_jc_qty
FROM public.sales_order_lines sol
JOIN public.sales_orders so ON so.id = sol.order_id
JOIN public.customers c ON c.id = so.customer_id
JOIN public.plants pl ON pl.id = so.plant_id
JOIN public.items i ON i.id = sol.item_id
LEFT JOIN disp d ON d.order_line_id = sol.id
LEFT JOIN prod pr ON pr.order_line_id = sol.id
LEFT JOIN public.v_fg_stock fg ON fg.item_id = sol.item_id;

CREATE OR REPLACE VIEW public.v_job_material_check
WITH (security_invoker = true) AS
SELECT
  jc.id AS job_card_id,
  ip.layer,
  p.id AS paper_id,
  p.bf,
  p.gsm,
  p.width_inch,
  p.colour,
  ip.kg_per_1000,
  ROUND((jc.qty::numeric * ip.kg_per_1000) / 1000.0, 2) AS kg_required,
  COALESCE(rs.kg_balance, 0) AS kg_available,
  GREATEST(ROUND((jc.qty::numeric * ip.kg_per_1000) / 1000.0, 2) - COALESCE(rs.kg_balance, 0), 0) AS kg_short
FROM public.job_cards jc
JOIN public.item_papers ip ON ip.item_id = jc.item_id
JOIN public.papers p ON p.id = ip.paper_id
LEFT JOIN public.v_reel_stock rs ON rs.paper_id = ip.paper_id;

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
  COALESCE(sl.short_layers_count, 0)::integer AS short_layers_count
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

CREATE OR REPLACE VIEW public.v_job_stages
WITH (security_invoker = true) AS
WITH stage_list AS (
  SELECT * FROM unnest(
    ARRAY[
      'corrugation',
      'paper_cutting',
      'pasting',
      'rotary',
      'rs4_printing',
      'stitching',
      'bundling'
    ]::public.production_stage[]
  ) WITH ORDINALITY AS t(stage, stage_order)
),
stage_machine AS (
  SELECT DISTINCT ON (stage)
    id AS machine_id,
    name AS machine_name,
    stage,
    has_counter,
    pcs_per_pulse
  FROM public.machines
  ORDER BY stage, id
),
agg AS (
  SELECT
    job_card_id,
    stage,
    COUNT(*)::integer AS runs_count,
    COALESCE(SUM(good_qty), 0)::integer AS good_total,
    COALESCE(SUM(reject_qty), 0)::integer AS reject_total
  FROM public.job_stage_logs
  GROUP BY job_card_id, stage
),
open_log AS (
  SELECT
    id AS open_log_id,
    job_card_id,
    stage,
    counter_start AS open_counter_start,
    started_at AS open_started_at
  FROM public.job_stage_logs
  WHERE ended_at IS NULL
)
SELECT
  jc.id AS job_card_id,
  sl.stage,
  sl.stage_order::integer AS stage_order,
  sm.machine_id,
  sm.machine_name,
  sm.has_counter,
  sm.pcs_per_pulse,
  COALESCE(a.runs_count, 0)::integer AS runs_count,
  COALESCE(a.good_total, 0)::integer AS good_total,
  COALESCE(a.reject_total, 0)::integer AS reject_total,
  ol.open_log_id,
  ol.open_counter_start,
  ol.open_started_at,
  CASE
    WHEN ol.open_log_id IS NOT NULL THEN 'running'
    WHEN COALESCE(a.runs_count, 0) > 0 THEN 'completed'
    ELSE 'not_started'
  END AS stage_state
FROM public.job_cards jc
CROSS JOIN stage_list sl
JOIN stage_machine sm ON sm.stage = sl.stage
LEFT JOIN agg a ON a.job_card_id = jc.id AND a.stage = sl.stage
LEFT JOIN open_log ol ON ol.job_card_id = jc.id AND ol.stage = sl.stage;

CREATE OR REPLACE VIEW public.v_machine_status
WITH (security_invoker = true) AS
SELECT
  m.id AS machine_id,
  m.name,
  m.stage,
  m.has_counter,
  m.pcs_per_pulse,
  ol.id AS open_log_id,
  ol.job_card_id AS current_job_card_id,
  i.code AS current_item_code,
  jc.qty AS job_qty,
  ol.counter_start AS open_counter_start,
  ol.started_at AS open_started_at
FROM public.machines m
LEFT JOIN public.job_stage_logs ol ON ol.machine_id = m.id AND ol.ended_at IS NULL
LEFT JOIN public.job_cards jc ON jc.id = ol.job_card_id
LEFT JOIN public.items i ON i.id = jc.item_id;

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
  COALESCE(r.received_reels, 0)::integer AS received_reels
FROM public.purchase_order_lines pol
LEFT JOIN public.papers p ON p.id = pol.paper_id
LEFT JOIN public.loose_materials lm ON lm.id = pol.loose_material_id
LEFT JOIN rec r ON r.po_line_id = pol.id;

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
    ROUND(COALESCE(SUM(paid_amount), 0), 2) AS paid_amount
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
  COALESCE(ta.open_tickets, 0)::integer AS open_tickets
FROM public.purchase_orders po
JOIN public.suppliers s ON s.id = po.supplier_id
LEFT JOIN lines_agg la ON la.po_id = po.id
LEFT JOIN inv_agg ia ON ia.po_id = po.id
LEFT JOIN tkt_agg ta ON ta.po_id = po.id;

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
  t.created_at
FROM public.tickets t
JOIN public.grn_lines gl ON gl.id = t.grn_line_id
JOIN public.grns g ON g.id = gl.grn_id
JOIN public.purchase_orders po ON po.id = g.po_id
JOIN public.suppliers s ON s.id = po.supplier_id
JOIN public.v_purchase_lines pl ON pl.id = gl.po_line_id
LEFT JOIN public.profiles pr ON pr.id = t.resolved_by;

-- Enable RLS on every table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loose_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_stage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grn_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reel_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loose_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fg_moves ENABLE ROW LEVEL SECURITY;

-- Profiles policies: authenticated users can read all, update own full_name only
CREATE POLICY profiles_select_auth ON public.profiles
  FOR SELECT TO authenticated USING (true);

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

-- Operational & master tables: authenticated staff access
CREATE POLICY staff_all ON public.customers FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.plants FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.papers FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.loose_materials FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.item_papers FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.suppliers FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.machines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.sales_orders FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.sales_order_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.dispatches FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.job_cards FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.job_stage_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.purchase_orders FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.purchase_order_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.supplier_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.grns FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.grn_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.tickets FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.reel_moves FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.loose_moves FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY staff_all ON public.fg_moves FOR ALL TO authenticated USING (true) WITH CHECK (true);
