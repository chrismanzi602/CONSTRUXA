CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  profile jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  phone text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  account_type text NOT NULL CHECK (account_type IN ('company','professional','supplier')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','invited','suspended'))
);
CREATE TABLE roles (
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  id text,
  name text NOT NULL,
  permissions text[] NOT NULL,
  modules text[] NOT NULL,
  PRIMARY KEY (company_id, id)
);
CREATE TABLE user_roles (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  role_id text,
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
