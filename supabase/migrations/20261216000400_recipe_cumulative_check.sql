-- Ensure multi-layer recipes that reuse the same paper spec compute cumulative shortfall accurately

CREATE OR REPLACE VIEW public.v_job_material_check
WITH (security_invoker = true) AS
WITH req AS (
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
    COALESCE(rs.kg_balance, 0) AS kg_available
  FROM public.job_cards jc
  JOIN public.item_papers ip ON ip.item_id = jc.item_id
  JOIN public.papers p ON p.id = ip.paper_id
  LEFT JOIN public.v_reel_stock rs ON rs.paper_id = ip.paper_id
),
cum AS (
  SELECT
    *,
    SUM(kg_required) OVER (PARTITION BY job_card_id, paper_id ORDER BY layer) AS cum_required,
    COALESCE(
      SUM(kg_required) OVER (
        PARTITION BY job_card_id, paper_id
        ORDER BY layer
        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ),
      0
    ) AS prev_required
  FROM req
)
SELECT
  job_card_id,
  layer,
  paper_id,
  bf,
  gsm,
  width_inch,
  colour,
  kg_per_1000,
  kg_required,
  kg_available,
  GREATEST(cum_required - kg_available, 0) - GREATEST(prev_required - kg_available, 0) AS kg_short
FROM cum;
