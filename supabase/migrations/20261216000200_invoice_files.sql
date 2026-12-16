-- Pashupati Industries: Private Storage Bucket for Supplier Invoices

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('invoices', 'invoices', false, 10485760)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY invoices_select_auth
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'invoices');

CREATE POLICY invoices_insert_auth
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'invoices');
