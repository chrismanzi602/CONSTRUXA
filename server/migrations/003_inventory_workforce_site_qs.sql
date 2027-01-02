-- CONSTRUXA Database Engine — Migration 003
-- Domains: G (Materials, Inventory & Equipment), H (Workforce & HR),
--          plus Site Operations, Quantity Surveying, and Commercial Contracts.

-- ---------------------------------------------------------------------------
-- G. Materials, Inventory & Equipment
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS material_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS material_units (
  code text PRIMARY KEY,
  label text NOT NULL,
  dimension text NOT NULL DEFAULT 'count'
);

CREATE TABLE IF NOT EXISTS inventory_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  location text NOT NULL DEFAULT '',
  manager text NOT NULL DEFAULT '',
  capacity_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (capacity_percent BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'operational' CHECK (status IN ('operational','near_capacity','maintenance')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  sku text NOT NULL,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'General',
  specification text NOT NULL DEFAULT '',
  unit text NOT NULL,
  available_qty numeric(18,4) NOT NULL DEFAULT 0 CHECK (available_qty >= 0),
  required_qty numeric(18,4) NOT NULL DEFAULT 0 CHECK (required_qty >= 0),
  reorder_level numeric(18,4) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  unit_estimate numeric(18,2) NOT NULL DEFAULT 0 CHECK (unit_estimate >= 0),
  location text NOT NULL DEFAULT '',
  last_movement text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, sku)
);

CREATE TABLE IF NOT EXISTS material_price_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  source_name text NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('supplier_quote','purchase_order','user_provided','verified_market','estimate')),
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  currency char(3) NOT NULL DEFAULT 'USD',
  effective_date date NOT NULL DEFAULT CURRENT_DATE,
  uncertainty_note text NOT NULL DEFAULT '',
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES inventory_locations(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  quantity numeric(18,4) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (location_id, material_id)
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  material_name text NOT NULL DEFAULT '',
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('receipt','issuance','transfer','consumption')),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT '',
  from_location text NOT NULL DEFAULT '',
  to_location text NOT NULL DEFAULT '',
  recorded_by text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  tx_date text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  previous_qty numeric(18,4) NOT NULL,
  new_qty numeric(18,4) NOT NULL CHECK (new_qty >= 0),
  reason text NOT NULL,
  adjusted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS material_requests (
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
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS material_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_request_id uuid NOT NULL REFERENCES material_requests(id) ON DELETE CASCADE,
  material_name text NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL
);

CREATE TABLE IF NOT EXISTS material_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  allocated_qty numeric(18,4) NOT NULL CHECK (allocated_qty > 0),
  allocated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  allocated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS material_usage_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  used_qty numeric(18,4) NOT NULL CHECK (used_qty > 0),
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  notes text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS material_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  returned_qty numeric(18,4) NOT NULL CHECK (returned_qty > 0),
  condition text NOT NULL DEFAULT 'good',
  returned_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS damaged_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  material_name text NOT NULL,
  sku text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT '',
  warehouse text NOT NULL DEFAULT '',
  cause text NOT NULL DEFAULT '',
  reported_by text NOT NULL DEFAULT '',
  reported_date text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending_review',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  category text NOT NULL DEFAULT '',
  assigned_project text NOT NULL DEFAULT '',
  operator text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'operational',
  utilization_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (utilization_percent BETWEEN 0 AND 100),
  last_maintenance text NOT NULL DEFAULT '',
  next_maintenance text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS equipment_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  equipment_id uuid NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  assigned_from date NOT NULL DEFAULT CURRENT_DATE,
  assigned_until date,
  notes text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS equipment_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  equipment_id uuid NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  maintenance_type text NOT NULL,
  cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  performed_at date,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- H. Workforce & HR
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  role_ids text[] NOT NULL DEFAULT '{}',
  assigned_projects text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('active','invited','suspended','on_leave')),
  employment_type text NOT NULL DEFAULT 'Full-time',
  joined_date text NOT NULL DEFAULT '',
  attendance_rate numeric(5,2) NOT NULL DEFAULT 100 CHECK (attendance_rate BETWEEN 0 AND 100),
  shift text NOT NULL DEFAULT 'Day',
  documents text[] NOT NULL DEFAULT '{}',
  monthly_salary numeric(18,2) CHECK (monthly_salary IS NULL OR monthly_salary >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS employee_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
  national_id_masked text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  emergency_contact jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  contract_type text NOT NULL,
  start_date date NOT NULL,
  end_date date,
  compensation numeric(18,2) NOT NULL DEFAULT 0 CHECK (compensation >= 0),
  currency char(3) NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  title text NOT NULL,
  storage_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  attendance_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('present','absent','late','on_leave')),
  hours_worked numeric(5,2) NOT NULL DEFAULT 0 CHECK (hours_worked >= 0),
  UNIQUE (employee_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS employee_leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_name text NOT NULL,
  employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  department text NOT NULL DEFAULT '',
  type text NOT NULL,
  start_date text NOT NULL,
  end_date text NOT NULL,
  days integer NOT NULL CHECK (days > 0),
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_leave_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  year integer NOT NULL,
  leave_type text NOT NULL,
  entitled_days numeric(6,2) NOT NULL DEFAULT 0,
  used_days numeric(6,2) NOT NULL DEFAULT 0,
  UNIQUE (employee_id, year, leave_type)
);

CREATE TABLE IF NOT EXISTS employee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role_title text NOT NULL DEFAULT '',
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date
);

CREATE TABLE IF NOT EXISTS employee_skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  skill_name text NOT NULL,
  proficiency text NOT NULL DEFAULT 'intermediate'
);

CREATE TABLE IF NOT EXISTS employee_certifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  title text NOT NULL,
  issuer text NOT NULL DEFAULT '',
  valid_until date
);

CREATE TABLE IF NOT EXISTS payroll_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period text NOT NULL,
  department text NOT NULL DEFAULT '',
  headcount integer NOT NULL DEFAULT 0,
  gross_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (gross_total >= 0),
  deductions numeric(18,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  net_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (net_total >= 0),
  status text NOT NULL DEFAULT 'draft',
  prepared_date text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workforce_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  report_period text NOT NULL,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_performance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_name text NOT NULL,
  employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  role text NOT NULL DEFAULT '',
  period text NOT NULL,
  rating numeric(4,2) NOT NULL CHECK (rating BETWEEN 0 AND 10),
  rating_label text NOT NULL DEFAULT 'Meets Expectations',
  reviewer text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  goals_met text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','in_review')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS recruitment_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  position text NOT NULL,
  department text NOT NULL DEFAULT '',
  experience text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  stage text NOT NULL DEFAULT 'applied',
  applied_date text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS training_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL DEFAULT '',
  attendees integer NOT NULL DEFAULT 0,
  provider text NOT NULL DEFAULT '',
  scheduled_date text NOT NULL DEFAULT '',
  completed_date text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'scheduled',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Site Operations, Quantity Surveying & Governance Contracts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS site_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  code text NOT NULL DEFAULT '',
  report_type text NOT NULL DEFAULT 'Daily' CHECK (report_type IN ('Daily','Weekly','Monthly')),
  report_date text NOT NULL,
  author text NOT NULL,
  weather text NOT NULL DEFAULT '',
  workers_present integer NOT NULL DEFAULT 0,
  progress_summary text NOT NULL DEFAULT '',
  work_remaining text NOT NULL DEFAULT '',
  delays text NOT NULL DEFAULT '',
  safety_notes text NOT NULL DEFAULT '',
  materials_used text NOT NULL DEFAULT '',
  inspection_status text NOT NULL DEFAULT 'pending' CHECK (inspection_status IN ('passed','attention_needed','pending')),
  photo_labels text[] NOT NULL DEFAULT '{}',
  manager_feedback text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS safety_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  code text NOT NULL,
  type text NOT NULL DEFAULT 'Inspection Finding',
  title text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('low','moderate','medium','high','critical')),
  incident_date text NOT NULL,
  reported_by text NOT NULL,
  description text NOT NULL DEFAULT '',
  corrective_action text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS site_instructions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  reference text NOT NULL,
  title text NOT NULL,
  issued_by text NOT NULL,
  assigned_to text NOT NULL DEFAULT '',
  issued_date text NOT NULL,
  due_date text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'issued',
  details text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS boq_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  code text NOT NULL,
  section text NOT NULL DEFAULT '',
  description text NOT NULL,
  unit text NOT NULL,
  planned_qty numeric(18,4) NOT NULL DEFAULT 0 CHECK (planned_qty >= 0),
  executed_qty numeric(18,4) NOT NULL DEFAULT 0 CHECK (executed_qty >= 0),
  unit_rate numeric(18,2) NOT NULL DEFAULT 0 CHECK (unit_rate >= 0),
  planned_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (planned_total >= 0),
  actual_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (actual_total >= 0),
  status text NOT NULL DEFAULT 'on_track',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  boq_code text NOT NULL DEFAULT '',
  description text NOT NULL,
  dimension_spec text NOT NULL DEFAULT '',
  measured_qty numeric(18,4) NOT NULL CHECK (measured_qty >= 0),
  unit text NOT NULL,
  measured_by text NOT NULL,
  measured_date text NOT NULL,
  location text NOT NULL DEFAULT '',
  verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','verified','submitted')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rate_analysis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  item_code text NOT NULL,
  trade text NOT NULL DEFAULT '',
  description text NOT NULL,
  unit text NOT NULL,
  material_cost numeric(18,2) NOT NULL DEFAULT 0,
  labor_cost numeric(18,2) NOT NULL DEFAULT 0,
  equipment_cost numeric(18,2) NOT NULL DEFAULT 0,
  overhead_percent numeric(5,2) NOT NULL DEFAULT 0,
  total_rate numeric(18,2) NOT NULL DEFAULT 0,
  last_updated text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS valuations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  certificate_no text NOT NULL,
  period text NOT NULL,
  gross_work_done numeric(18,2) NOT NULL DEFAULT 0,
  retention_amount numeric(18,2) NOT NULL DEFAULT 0,
  previous_certified numeric(18,2) NOT NULL DEFAULT 0,
  net_certified numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'submitted',
  submitted_date text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS variation_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name text NOT NULL DEFAULT '',
  reference text NOT NULL,
  title text NOT NULL,
  reason text NOT NULL DEFAULT '',
  cost_impact numeric(18,2) NOT NULL DEFAULT 0,
  schedule_impact_days integer NOT NULL DEFAULT 0,
  requested_by text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending_review',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  reference text NOT NULL,
  title text NOT NULL,
  counterparty text NOT NULL,
  project_name text NOT NULL DEFAULT '',
  type text NOT NULL,
  value numeric(18,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  start_date text NOT NULL DEFAULT '',
  end_date text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);
