CREATE TABLE employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  email text NOT NULL,
  code text NOT NULL,
  data jsonb NOT NULL,
  UNIQUE (company_id, email)
);
