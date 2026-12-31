CREATE TABLE IF NOT EXISTS rfqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES material_requests(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'sent',
  quote jsonb,
  UNIQUE (request_id, supplier_id)
);
