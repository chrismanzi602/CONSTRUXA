CREATE TABLE IF NOT EXISTS invitations (
  employee_id uuid PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
