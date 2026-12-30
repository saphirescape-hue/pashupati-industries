-- Add 'management' role for Bina Agarwal ("looks everything", no PO approvals).
-- Must be in its own migration so the new enum value is committed before use.
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'management';
