-- CONSTRUXA Database Engine — Migration 002
-- Domains: D (Projects & Construction Operations), E (Financial Management),
--          F (Procurement & Supplier Management)
-- Monetary columns strictly use NUMERIC(18,2); quantities use NUMERIC(18,4).

-- ---------------------------------------------------------------------------
-- D. Projects & Construction Operations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  client text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  classification text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  manager_id uuid REFERENCES users(id) ON DELETE SET NULL,
  manager_name text NOT NULL DEFAULT '',
  team_member_ids text[] NOT NULL DEFAULT '{}',
  currency char(3) NOT NULL DEFAULT 'USD',
  budget numeric(18,2) NOT NULL DEFAULT 0 CHECK (budget >= 0),
  spent numeric(18,2) NOT NULL DEFAULT 0 CHECK (spent >= 0),
  committed numeric(18,2) NOT NULL DEFAULT 0 CHECK (committed >= 0),
  revenue numeric(18,2) NOT NULL DEFAULT 0 CHECK (revenue >= 0),
  material_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (material_cost >= 0),
  labor_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (labor_cost >= 0),
  equipment_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (equipment_cost >= 0),
  subcontractor_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (subcontractor_cost >= 0),
  status text NOT NULL DEFAULT 'planning' CHECK (status IN ('planning','active','at_risk','delayed','completed','archived')),
  progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  planned_progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (planned_progress BETWEEN 0 AND 100),
  start_date text NOT NULL DEFAULT '',
  expected_completion text NOT NULL DEFAULT '',
  risk_level text NOT NULL DEFAULT 'low' CHECK (risk_level IN ('low','moderate','high')),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS project_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  permissions text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, name)
);

CREATE TABLE IF NOT EXISTS project_members (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_role_id uuid REFERENCES project_roles(id) ON DELETE SET NULL,
  project_role text NOT NULL DEFAULT 'member',
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS project_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_alert_threshold_pct numeric(5,2) NOT NULL DEFAULT 85.00,
  require_daily_reports boolean NOT NULL DEFAULT true,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_phases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  sequence_order integer NOT NULL DEFAULT 1,
  start_date text,
  end_date text,
  progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming','in_progress','completed','delayed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  phase_id uuid REFERENCES project_phases(id) ON DELETE SET NULL,
  title text NOT NULL,
  phase text NOT NULL DEFAULT '',
  start_date text NOT NULL DEFAULT '',
  due_date text NOT NULL DEFAULT '',
  progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('completed','in_progress','delayed','upcoming')),
  owner text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  milestone_id uuid REFERENCES project_milestones(id) ON DELETE SET NULL,
  code text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  assignee_name text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','under_review','completed','delayed','cancelled')),
  start_date text NOT NULL DEFAULT '',
  due_date text NOT NULL DEFAULT '',
  progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  attachments text[] NOT NULL DEFAULT '{}',
  dependencies text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS task_assignments (
  task_id uuid NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);

CREATE TABLE IF NOT EXISTS task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  author text NOT NULL,
  role text NOT NULL DEFAULT '',
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS task_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  storage_key text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  activity_type text NOT NULL,
  summary text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_progress_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reported_by uuid REFERENCES users(id) ON DELETE SET NULL,
  progress numeric(5,2) NOT NULL CHECK (progress BETWEEN 0 AND 100),
  notes text NOT NULL DEFAULT '',
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_risks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  code text NOT NULL,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Technical',
  probability text NOT NULL DEFAULT 'moderate' CHECK (probability IN ('low','moderate','high')),
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
  likelihood text NOT NULL DEFAULT 'medium',
  impact text NOT NULL DEFAULT 'moderate',
  mitigation text NOT NULL DEFAULT '',
  mitigation_plan text NOT NULL DEFAULT '',
  owner text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','mitigating','monitoring','closed')),
  identified_date text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  reported_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  inspector_id uuid REFERENCES users(id) ON DELETE SET NULL,
  inspection_type text NOT NULL,
  result text NOT NULL CHECK (result IN ('passed','failed','conditional','pending')),
  notes text NOT NULL DEFAULT '',
  inspected_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  approval_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','changes_requested')),
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

-- ---------------------------------------------------------------------------
-- E. Financial Management (strict NUMERIC(18,2) precision)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS financial_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  account_name text NOT NULL,
  bank_name text NOT NULL DEFAULT '',
  account_number_masked text NOT NULL DEFAULT '',
  currency char(3) NOT NULL DEFAULT 'USD',
  balance numeric(18,2) NOT NULL DEFAULT 0,
  account_type text NOT NULL DEFAULT 'operating',
  last_reconciled text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS budget_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  fiscal_year integer NOT NULL DEFAULT EXTRACT(YEAR FROM now())::integer,
  currency char(3) NOT NULL DEFAULT 'USD',
  total_budget numeric(18,2) NOT NULL DEFAULT 0 CHECK (total_budget >= 0),
  committed_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (committed_amount >= 0),
  spent_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (spent_amount >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','frozen','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS budget_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_id uuid NOT NULL REFERENCES project_budgets(id) ON DELETE CASCADE,
  category_id uuid REFERENCES budget_categories(id) ON DELETE SET NULL,
  allocated_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (allocated_amount >= 0),
  spent_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (spent_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS budget_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  previous_budget numeric(18,2) NOT NULL DEFAULT 0,
  proposed_budget numeric(18,2) NOT NULL DEFAULT 0 CHECK (proposed_budget >= 0),
  delta numeric(18,2) NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  requested_by text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  reference text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'USD',
  expense_date text NOT NULL,
  submitted_by text NOT NULL,
  receipt_name text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('draft','submitted','approved','rejected','changes_requested','paid')),
  payment_recorded boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, reference)
);

CREATE TABLE IF NOT EXISTS expense_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  expense_id uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  storage_key text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expense_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  expense_id uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  approver_id uuid REFERENCES users(id) ON DELETE SET NULL,
  decision text NOT NULL CHECK (decision IN ('approved','rejected','changes_requested')),
  comment text NOT NULL DEFAULT '',
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  expense_id uuid REFERENCES expenses(id) ON DELETE SET NULL,
  account_id uuid REFERENCES financial_accounts(id) ON DELETE SET NULL,
  reference text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'USD',
  method text NOT NULL DEFAULT 'bank_transfer',
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('pending','processing','completed','failed','reversed')),
  paid_by uuid REFERENCES users(id) ON DELETE SET NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, reference)
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  payment_id uuid REFERENCES payments(id) ON DELETE SET NULL,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  direction text NOT NULL CHECK (direction IN ('inflow','outflow')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'USD',
  reference text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  invoice_number text NOT NULL,
  type text NOT NULL CHECK (type IN ('receivable','payable')),
  counterparty text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  paid_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  currency char(3) NOT NULL DEFAULT 'USD',
  issue_date text NOT NULL,
  due_date text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','partially_paid','paid','overdue')),
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric(18,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(18,2) NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS financial_forecasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  period text NOT NULL,
  projected_inflow numeric(18,2) NOT NULL DEFAULT 0,
  projected_outflow numeric(18,2) NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cash_flow_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period text NOT NULL,
  budget numeric(18,2) NOT NULL DEFAULT 0,
  actual numeric(18,2) NOT NULL DEFAULT 0,
  inflow numeric(18,2) NOT NULL DEFAULT 0,
  outflow numeric(18,2) NOT NULL DEFAULT 0,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  amount numeric(18,2) NOT NULL,
  reason text NOT NULL,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS financial_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  report_type text NOT NULL,
  period_start date,
  period_end date,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  generated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- F. Procurement & Supplier Management
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS supplier_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  business_name text NOT NULL,
  registration_number text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  categories text[] NOT NULL DEFAULT '{}',
  delivery_capability text NOT NULL DEFAULT '',
  verification_status text NOT NULL DEFAULT 'pending_review'
    CHECK (verification_status IN ('pending_review','unverified_demo','documents_submitted','verified')),
  products jsonb NOT NULL DEFAULT '[]'::jsonb,
  documents text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supplier_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  is_primary boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS supplier_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  name text NOT NULL,
  specification text NOT NULL DEFAULT '',
  unit text NOT NULL,
  indicative_price numeric(18,2) NOT NULL DEFAULT 0 CHECK (indicative_price >= 0),
  stock_status text NOT NULL DEFAULT 'in_stock'
);

CREATE TABLE IF NOT EXISTS procurement_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  code text NOT NULL,
  requested_by text NOT NULL,
  material_name text NOT NULL,
  specification text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  needed_by text NOT NULL,
  estimated_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (estimated_total >= 0),
  stage text NOT NULL DEFAULT 'submitted',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS procurement_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES procurement_requests(id) ON DELETE CASCADE,
  material_name text NOT NULL,
  specification text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  estimated_unit_price numeric(18,2) NOT NULL DEFAULT 0 CHECK (estimated_unit_price >= 0)
);

CREATE TABLE IF NOT EXISTS rfq_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  rfq_number text NOT NULL,
  request_id text NOT NULL,
  material_name text NOT NULL,
  specification text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  due_date text NOT NULL DEFAULT '',
  supplier_ids text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','awarded')),
  created_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supplier_quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  rfq_id uuid REFERENCES rfq_campaigns(id) ON DELETE SET NULL,
  supplier_id text NOT NULL,
  supplier_name text NOT NULL,
  material_name text NOT NULL,
  specification_match text NOT NULL CHECK (specification_match IN ('exact','equivalent','partial_diff')),
  spec_notes text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  delivery_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (delivery_cost >= 0),
  total_price numeric(18,2) NOT NULL CHECK (total_price >= 0),
  delivery_days integer NOT NULL DEFAULT 0 CHECK (delivery_days >= 0),
  availability text NOT NULL DEFAULT 'in_stock',
  valid_until text NOT NULL DEFAULT '',
  quality_certification text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'submitted',
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quotation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id uuid NOT NULL REFERENCES supplier_quotations(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  total_price numeric(18,2) NOT NULL CHECK (total_price >= 0)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  request_id text NOT NULL DEFAULT '',
  po_number text NOT NULL,
  supplier_id text NOT NULL DEFAULT '',
  supplier_name text NOT NULL,
  material_summary text NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  delivery_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (delivery_cost >= 0),
  total_amount numeric(18,2) NOT NULL CHECK (total_amount >= 0),
  delivery_location text NOT NULL DEFAULT '',
  expected_delivery text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending_approval',
  delivery_progress integer NOT NULL DEFAULT 0 CHECK (delivery_progress BETWEEN 0 AND 100),
  created_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, po_number)
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(18,2) NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS supplier_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES suppliers(id) ON DELETE SET NULL,
  reference text NOT NULL,
  title text NOT NULL,
  value numeric(18,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  start_date date,
  end_date date,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS goods_received_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  grn_number text NOT NULL,
  received_by uuid REFERENCES users(id) ON DELETE SET NULL,
  received_qty numeric(18,4) NOT NULL CHECK (received_qty > 0),
  condition_notes text NOT NULL DEFAULT '',
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS procurement_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  purchase_order_id uuid REFERENCES purchase_orders(id) ON DELETE CASCADE,
  approver_id uuid REFERENCES users(id) ON DELETE SET NULL,
  decision text NOT NULL CHECK (decision IN ('approved','rejected','changes_requested')),
  comment text NOT NULL DEFAULT '',
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supplier_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  quality_score numeric(4,2) CHECK (quality_score BETWEEN 0 AND 10),
  delivery_score numeric(4,2) CHECK (delivery_score BETWEEN 0 AND 10),
  pricing_score numeric(4,2) CHECK (pricing_score BETWEEN 0 AND 10),
  notes text NOT NULL DEFAULT '',
  evaluated_at timestamptz NOT NULL DEFAULT now()
);
