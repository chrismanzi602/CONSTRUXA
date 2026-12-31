# CONSTRUXA — PostgreSQL Database Integration Specification

**Status:** Proposed schema & repository contract (NO database is currently connected to this repository).  
**API Version:** `/api/v1/`  
**Target RDBMS:** PostgreSQL 15+ (compatible with Cloud SQL PostgreSQL, RDS, or self-hosted Postgres).  
**Separation Rule:** Controllers and services never execute raw SQL or import a DB driver directly. Connect PostgreSQL strictly by implementing `DatabaseAdapter` in `server/repositories/contracts.ts` and registering it via `registerDatabaseAdapter()` in `server/repositories/registry.ts` during server bootstrap.

---

## 1. Verified Existing Schema vs. Proposed Schema

- **Verified existing database schema:** **None.** No ORM, SQL migrations, tables, or `DATABASE_URL` exist in this repository.
- **Proposed schema below:** Derived directly from the existing frontend domain contracts in `src/types/construxa.ts`, `src/config/roles.ts`, and `src/services/apiAdapter.ts`, plus the central backend requirements (multi-company isolation, session rotation, audit immutability, project-level access control).

---

## 2. Global Schema Conventions

- **Primary Keys:** `UUID` generated server-side (`gen_random_uuid()`).
- **Timestamps:** `TIMESTAMPTZ NOT NULL DEFAULT NOW()` (`created_at`, `updated_at`, optional `deleted_at` / `archived_at` for soft delete or archiving).
- **Monetary Values:** `NUMERIC(18, 2) NOT NULL DEFAULT 0` (never floating-point `REAL`/`DOUBLE PRECISION`). Always pair with ISO 4217 currency code (`CHAR(3)`, e.g., `USD`).
- **Quantities:** `NUMERIC(18, 4) NOT NULL DEFAULT 0` for BOQ, inventory, and requisition quantities.
- **Multi-Company Isolation:** Every company-owned table includes `company_id UUID NOT NULL REFERENCES companies(id)` and **every query MUST filter by `company_id`** derived from the authenticated session — never from untrusted client input.
- **Project Ownership:** Every project-scoped table includes `project_id UUID NOT NULL REFERENCES projects(id)`. Users with `project_scope = 'assigned'` must be checked against `project_members`.
- **Soft Delete / Immutability:**
  - `audit_logs`, `approval_history`, `stock_movements`, and `financial_transactions` are **append-only** (enforce via DB triggers or revoked `UPDATE`/`DELETE` grants on app DB role).
  - Never physically delete financial records, purchase orders, or approved documents.
- **Parameterized Queries:** All SQL must use parameterized placeholders (`$1, $2, ...`). Never interpolate user input into SQL strings.

---

## 3. Core Entities & Proposed Tables

### 3.1 Identity, Auth & Sessions

#### `users`
- **PK:** `id UUID`
- **Columns:**
  - `company_id UUID NULL REFERENCES companies(id)` *(NULL for standalone `private_engineer` or `supplier` prior to linking)*
  - `name VARCHAR(160) NOT NULL`
  - `email VARCHAR(255) NOT NULL`
  - `phone VARCHAR(40) NOT NULL DEFAULT ''`
  - `password_hash TEXT NOT NULL` *(format: `scrypt$N$r$p$<saltHex>$<hashHex>`)*
  - `title VARCHAR(120) NOT NULL DEFAULT ''`
  - `account_type VARCHAR(20) NOT NULL CHECK (account_type IN ('company','professional','supplier'))`
  - `department VARCHAR(120) NOT NULL DEFAULT ''`
  - `avatar_initials VARCHAR(4) NOT NULL`
  - `status VARCHAR(20) NOT NULL DEFAULT 'invited' CHECK (status IN ('active','invited','suspended'))`
  - `email_verified BOOLEAN NOT NULL DEFAULT FALSE`
  - `two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE`
  - `two_factor_secret_enc TEXT NULL`
  - `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`
- **Constraints / Indexes:** `UNIQUE (LOWER(email))`, `INDEX (company_id, status)`.

#### `auth_sessions`
- **PK:** `id UUID`
- **Columns:**
  - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `company_id UUID NULL REFERENCES companies(id) ON DELETE CASCADE`
  - `refresh_token_hash CHAR(64) NOT NULL` *(SHA-256 hex digest — never store raw refresh tokens)*
  - `token_family_id UUID NOT NULL` *(for refresh-token reuse detection)*
  - `previous_token_hash CHAR(64) NULL`
  - `device VARCHAR(255) NOT NULL DEFAULT 'Unknown device'`
  - `ip_address INET NULL`
  - `user_agent TEXT NULL`
  - `expires_at TIMESTAMPTZ NOT NULL`
  - `revoked_at TIMESTAMPTZ NULL`
  - `revoke_reason VARCHAR(80) NULL`
  - `last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Constraints / Indexes:** `UNIQUE (refresh_token_hash)`, `INDEX (user_id, revoked_at)`, `INDEX (token_family_id)`, `INDEX (expires_at)`.

#### `auth_action_tokens` *(password reset, email verification, invite activation)*
- **PK:** `id UUID`
- **Columns:**
  - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `purpose VARCHAR(32) NOT NULL CHECK (purpose IN ('email_verify','password_reset','account_activate'))`
  - `token_hash CHAR(64) NOT NULL`
  - `expires_at TIMESTAMPTZ NOT NULL`
  - `consumed_at TIMESTAMPTZ NULL`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Constraints / Indexes:** `UNIQUE (token_hash)`, `INDEX (user_id, purpose, consumed_at)`.

---

### 3.2 Companies, Departments & Subscriptions

#### `companies`
- **PK:** `id UUID`
- **Columns:** `name VARCHAR(200) NOT NULL`, `registration_number VARCHAR(100)`, `company_type VARCHAR(100)`, `industry VARCHAR(100)`, `location VARCHAR(200)`, `country VARCHAR(100)`, `email VARCHAR(255)`, `phone VARCHAR(40)`, `website VARCHAR(255)`, `description TEXT`, `size VARCHAR(60)`, `currency CHAR(3) NOT NULL DEFAULT 'USD'`, `date_format VARCHAR(30) DEFAULT 'YYYY-MM-DD'`, `language VARCHAR(40) DEFAULT 'English'`, `fiscal_year_start VARCHAR(20) DEFAULT 'January'`, `logo_text VARCHAR(8) DEFAULT 'CX'`, `onboarding_complete BOOLEAN NOT NULL DEFAULT FALSE`, `onboarding_checklist JSONB NOT NULL DEFAULT '{}'`, `created_at`, `updated_at`.
- **Indexes:** `INDEX (LOWER(name))`, `UNIQUE (registration_number) WHERE registration_number <> ''`.

#### `departments`
- **PK:** `id UUID`
- **FK:** `company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE`
- **Columns:** `name VARCHAR(120) NOT NULL`, `head_user_id UUID NULL REFERENCES users(id)`, `head_name VARCHAR(160)`, `head_role VARCHAR(120)`, `budget_allocation NUMERIC(18,2) DEFAULT 0`, `created_at`, `updated_at`.
- **Constraints:** `UNIQUE (company_id, LOWER(name))`.

#### `company_memberships`
- **PK:** `id UUID`
- **FKs:** `company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE`, `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- **Columns:** `department_id UUID NULL REFERENCES departments(id)`, `job_title VARCHAR(120)`, `status VARCHAR(20) NOT NULL DEFAULT 'active'`, `joined_at TIMESTAMPTZ`.
- **Constraints:** `UNIQUE (company_id, user_id)`.

#### `subscriptions`
- **PK:** `id UUID`
- **FK:** `company_id UUID NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE`
- **Columns:** `plan_id VARCHAR(30) NOT NULL CHECK (plan_id IN ('starter','growth','enterprise'))`, `plan_name VARCHAR(80) NOT NULL`, `status VARCHAR(40) NOT NULL CHECK (status IN ('trial_demo','pending_backend_billing','active'))`, `billing_cycle VARCHAR(20) NOT NULL CHECK (billing_cycle IN ('monthly','annual'))`, `renewal_date DATE NULL`, `seats_limit INT NOT NULL DEFAULT 0`, `projects_limit INT NOT NULL DEFAULT 0`, `storage_limit_gb NUMERIC(10,2) NOT NULL DEFAULT 0`, `updated_at`.

---

### 3.3 Roles & Permissions (Multi-Role RBAC)

#### `roles`
- **PK:** `id VARCHAR(80)` *(built-in slugs like `'ceo'`, `'project_manager'`, or UUID text for custom roles)* — alternatively use `id UUID` + `slug VARCHAR(80)` with `company_id NULL` for built-in system templates. **Recommended:** `id UUID PK`, `company_id UUID NULL REFERENCES companies(id) ON DELETE CASCADE`, `slug VARCHAR(80) NOT NULL`, `name VARCHAR(120) NOT NULL`, `description TEXT`, `is_custom BOOLEAN NOT NULL DEFAULT FALSE`, `department VARCHAR(120)`, `project_scope VARCHAR(20) NOT NULL DEFAULT 'assigned' CHECK (project_scope IN ('all','assigned'))`, `created_at`, `updated_at`.
- **Constraints:** `UNIQUE (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), slug)`.

#### `role_permissions`
- **PK:** `(role_id, permission_key)`
- **FK:** `role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE`
- **Columns:** `permission_key VARCHAR(80) NOT NULL` *(validated against the 55 canonical `PermissionKey` values in `src/types/construxa.ts`)*.

#### `role_modules`
- **PK:** `(role_id, module_id)`
- **FK:** `role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE`
- **Columns:** `module_id VARCHAR(40) NOT NULL` *(validated against the 16 canonical `ModuleId` values)*.

#### `user_roles`
- **PK:** `(user_id, role_id)`
- **FKs:** `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE`, `company_id UUID NULL REFERENCES companies(id) ON DELETE CASCADE`, `granted_by UUID NULL REFERENCES users(id)`
- **Columns:** `granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- **Note:** Effective permissions for a user = UNION of `role_permissions` across all assigned roles inside the active `company_id`. Project scope = `'all'` if ANY assigned role has `'all'`, else `'assigned'`.

---

### 3.4 Projects & Tasks

#### `projects`
- **PK:** `id UUID`
- **FKs:** `company_id UUID NOT NULL REFERENCES companies(id)`, `manager_id UUID NULL REFERENCES users(id)`
- **Columns:** `code VARCHAR(40) NOT NULL`, `name VARCHAR(200) NOT NULL`, `client VARCHAR(200)`, `location VARCHAR(200)`, `classification VARCHAR(120)`, `description TEXT`, `currency CHAR(3) DEFAULT 'USD'`, `budget NUMERIC(18,2) NOT NULL DEFAULT 0`, `spent NUMERIC(18,2) NOT NULL DEFAULT 0`, `committed NUMERIC(18,2) NOT NULL DEFAULT 0`, `revenue NUMERIC(18,2) NOT NULL DEFAULT 0`, `material_cost NUMERIC(18,2) DEFAULT 0`, `labor_cost NUMERIC(18,2) DEFAULT 0`, `equipment_cost NUMERIC(18,2) DEFAULT 0`, `subcontractor_cost NUMERIC(18,2) DEFAULT 0`, `status VARCHAR(20) NOT NULL CHECK (status IN ('planning','active','at_risk','delayed','completed'))`, `progress NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100)`, `planned_progress NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (planned_progress BETWEEN 0 AND 100)`, `risk_level VARCHAR(20) NOT NULL DEFAULT 'low' CHECK (risk_level IN ('low','moderate','high'))`, `start_date DATE`, `expected_completion DATE`, `actual_completion DATE NULL`, `archived_at TIMESTAMPTZ NULL`, `created_at`, `updated_at`.
- **Constraints / Indexes:** `UNIQUE (company_id, code)`, `INDEX (company_id, status, archived_at)`, `INDEX (company_id, manager_id)`.

#### `project_members`
- **PK:** `(project_id, user_id)`
- **FKs:** `project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`, `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `company_id UUID NOT NULL REFERENCES companies(id)`
- **Columns:** `project_role VARCHAR(80)`, `assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- **Indexes:** `INDEX (company_id, user_id)`.

#### `project_milestones`
- **PK:** `id UUID`
- **FKs:** `company_id UUID NOT NULL`, `project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`, `owner_user_id UUID NULL REFERENCES users(id)`
- **Columns:** `title VARCHAR(200) NOT NULL`, `phase VARCHAR(100)`, `start_date DATE`, `due_date DATE`, `progress NUMERIC(5,2) DEFAULT 0`, `status VARCHAR(20) CHECK (status IN ('completed','in_progress','delayed','upcoming'))`, `created_at`, `updated_at`.

#### `tasks` & `task_comments`
- `tasks`: `id UUID PK`, `company_id`, `project_id`, `code`, `title`, `description`, `assignee_id NULL REFERENCES users(id)`, `created_by UUID REFERENCES users(id)`, `priority CHECK ('low','medium','high','critical')`, `status CHECK ('not_started','in_progress','under_review','completed','delayed','cancelled')`, `start_date`, `due_date`, `progress NUMERIC(5,2)`, `created_at`, `updated_at`.
- `task_comments`: `id UUID PK`, `company_id`, `task_id REFERENCES tasks(id) ON DELETE CASCADE`, `author_id REFERENCES users(id)`, `body TEXT NOT NULL`, `created_at`.
- **Constraints:** `UNIQUE (company_id, code)`, `INDEX (company_id, project_id, status)`, `INDEX (company_id, assignee_id, status)`.

---

### 3.5 Finance & Accounting (Strict Transaction Integrity)

- **`bank_accounts`**: `id UUID PK`, `company_id`, `account_name`, `bank_name`, `account_number_masked` *(never store full account numbers)*, `currency CHAR(3)`, `balance NUMERIC(18,2)`, `account_type`, `last_reconciled_at`.
- **`budget_revisions`**: `id UUID PK`, `company_id`, `project_id`, `previous_budget NUMERIC(18,2)`, `proposed_budget NUMERIC(18,2)`, `delta_amount NUMERIC(18,2)`, `reason TEXT`, `requested_by UUID`, `approved_by UUID NULL`, `status`, `created_at`, `decided_at`.
- **`expenses`**: `id UUID PK`, `company_id`, `project_id`, `reference`, `category`, `description`, `amount NUMERIC(18,2) CHECK (amount > 0)`, `currency CHAR(3)`, `expense_date DATE`, `submitted_by UUID`, `receipt_document_id UUID NULL REFERENCES documents(id)`, `status CHECK ('draft','submitted','approved','rejected','changes_requested','paid')`, `payment_recorded BOOLEAN NOT NULL DEFAULT FALSE`, `notes TEXT`, `created_at`, `updated_at`.
  - **Rule:** Creating an expense sets `status = 'submitted'`, `payment_recorded = FALSE`. Payment requires separate authorized payment execution inside a DB transaction.
- **`financial_transactions`** *(append-only ledger)*: `id UUID PK`, `company_id`, `project_id`, `bank_account_id NULL`, `expense_id NULL`, `invoice_id NULL`, `direction CHECK ('inflow','outflow')`, `amount NUMERIC(18,2) CHECK (amount > 0)`, `currency CHAR(3)`, `reference`, `recorded_by UUID`, `occurred_at TIMESTAMPTZ`, `created_at`.
- **`invoices`**: `id UUID PK`, `company_id`, `project_id`, `invoice_number`, `type CHECK ('receivable','payable')`, `counterparty`, `amount NUMERIC(18,2) CHECK (amount >= 0)`, `paid_amount NUMERIC(18,2) CHECK (paid_amount >= 0 AND paid_amount <= amount)`, `issue_date DATE`, `due_date DATE`, `status CHECK ('draft','sent','partially_paid','paid','overdue')`, `description TEXT`.
- **Constraints:** `UNIQUE (company_id, reference)` on expenses, `UNIQUE (company_id, invoice_number)` on invoices.

---

### 3.6 Procurement, Suppliers & Inventory

- **`suppliers`**: `id UUID PK`, `owner_user_id UUID NULL REFERENCES users(id)`, `business_name`, `registration_number`, `location`, `contact_name`, `email`, `phone`, `categories TEXT[]`, `delivery_capability TEXT`, `verification_status CHECK ('pending_review','unverified_demo','documents_submitted','verified')`, `created_at`, `updated_at`.
- **`supplier_products`**: `id UUID PK`, `supplier_id REFERENCES suppliers(id) ON DELETE CASCADE`, `name`, `specification`, `unit`, `indicative_price NUMERIC(18,2)`, `stock_status`.
- **`material_requests`**: `id UUID PK`, `company_id`, `project_id`, `code`, `requested_by UUID`, `material_name`, `specification`, `quantity NUMERIC(18,4) CHECK (quantity > 0)`, `unit`, `needed_by DATE`, `estimated_total NUMERIC(18,2)`, `stage`, `notes`, `created_at`, `updated_at`.
- **`rfqs`**: `id UUID PK`, `company_id`, `request_id REFERENCES material_requests(id)`, `reference`, `issued_by UUID`, `due_date DATE`, `status`, `created_at`.
- **`supplier_quotations`**: `id UUID PK`, `company_id`, `rfq_id NULL REFERENCES rfqs(id)`, `request_id REFERENCES material_requests(id)`, `supplier_id REFERENCES suppliers(id)`, `specification_match CHECK ('exact','equivalent','partial_diff')`, `spec_notes`, `quantity NUMERIC(18,4)`, `unit`, `unit_price NUMERIC(18,2)`, `delivery_cost NUMERIC(18,2)`, `total_price NUMERIC(18,2)` *(server-computed)*, `delivery_days INT`, `availability`, `valid_until DATE`, `quality_certification`, `status`, `submitted_at`.
- **`purchase_orders`**: `id UUID PK`, `company_id`, `project_id`, `request_id`, `quotation_id NULL`, `supplier_id`, `po_number`, `material_summary`, `quantity NUMERIC(18,4)`, `unit`, `unit_price NUMERIC(18,2)`, `delivery_cost NUMERIC(18,2)`, `total_amount NUMERIC(18,2)` *(server-computed)*, `delivery_location`, `expected_delivery DATE`, `status`, `delivery_progress INT CHECK (delivery_progress BETWEEN 0 AND 100)`, `created_by UUID`, `approved_by UUID NULL`, `created_at`, `updated_at`.
- **`warehouses`**: `id UUID PK`, `company_id`, `name`, `location`, `manager_id NULL`, `capacity_percent NUMERIC(5,2)`, `status`.
- **`materials`**: `id UUID PK`, `company_id`, `warehouse_id NULL`, `sku`, `name`, `category`, `specification`, `unit`, `available_qty NUMERIC(18,4)`, `required_qty NUMERIC(18,4)`, `reorder_level NUMERIC(18,4)`, `unit_estimate NUMERIC(18,2)`, `location`. `UNIQUE (company_id, sku)`.
- **`stock_movements`** *(append-only)*: `id UUID PK`, `company_id`, `material_id REFERENCES materials(id)`, `project_id NULL`, `type CHECK ('receipt','issuance','transfer','consumption')`, `quantity NUMERIC(18,4) CHECK (quantity > 0)`, `from_location`, `to_location`, `recorded_by UUID`, `reference`, `occurred_at TIMESTAMPTZ`.
- **`damaged_materials`**: `id UUID PK`, `company_id`, `material_id NULL`, `sku`, `quantity NUMERIC(18,4)`, `warehouse_id NULL`, `cause`, `reported_by UUID`, `reported_date DATE`, `status`.

---

### 3.7 Workforce, Site Operations, QS, Governance

- **Workforce / HR:** `employees`, `attendance_records`, `leave_requests`, `recruitment_candidates`, `performance_reviews`, `training_records`, `payroll_records` *(all company-scoped with strict HR/finance permission checks).*
- **Site Operations:** `site_reports`, `equipment`, `safety_incidents`, `site_instructions` *(all company + project scoped).*
- **Quantity Surveying:** `boq_items`, `measurements`, `rate_analysis`, `valuations`, `variation_orders` *(all company + project scoped; monetary totals server-computed).*
- **Governance:** `risks`, `contracts`.
- **Private Engineer:** `engineering_estimates` (`status CHECK ('verified_by_engineer','ai_draft_needs_review')`), `engineer_invitations`.

---

### 3.8 Documents, Communication, Notifications, Approvals, AI & Audit

- **`documents`**: `id UUID PK`, `company_id NULL`, `owner_user_id UUID`, `project_id NULL`, `title`, `category`, `version VARCHAR(20)`, `file_size_bytes BIGINT`, `mime_type VARCHAR(120)`, `storage_key TEXT NOT NULL` *(private object storage path — never a raw user-supplied filesystem path)*, `checksum_sha256 CHAR(64)`, `access_level CHECK ('Executive','Project Team','Finance Only','Public Client')`, `approval_status`, `created_at`, `updated_at`.
- **`document_versions`**: `id UUID PK`, `document_id REFERENCES documents(id) ON DELETE CASCADE`, `version`, `storage_key`, `author_id`, `note`, `created_at`.
- **`message_threads`**, **`messages`**: Scoped to participants / company / project.
- **`notifications`**: `id UUID PK`, `company_id NULL`, `user_id NOT NULL REFERENCES users(id)`, `title`, `message`, `category`, `target_route`, `read_at TIMESTAMPTZ NULL`, `created_at`. `INDEX (user_id, read_at, created_at DESC)`.
- **`approvals`** & **`approval_history`** *(append-only)*: `id UUID PK`, `company_id`, `project_id NULL`, `reference`, `entity_type`, `linked_entity_id`, `requester_id`, `required_approver_role`, `amount NUMERIC(18,2) NULL`, `status CHECK ('pending','approved','rejected','changes_requested')`, `supporting_docs JSONB`, `created_at`, `decided_at`.
- **`ai_messages`** & **`ai_proposed_actions`**: `id UUID PK`, `company_id NULL`, `user_id`, `project_id NULL`, `role CHECK ('user','assistant')`, `content`, `findings JSONB`, `claims JSONB`, `proposed_action JSONB`, `model_provider`, `model_name`, `created_at`.
- **`audit_logs`** *(append-only)*: `id UUID PK`, `company_id NULL`, `actor_user_id NULL`, `actor_email`, `actor_role_snapshot`, `module`, `action`, `target_type`, `target_id`, `severity CHECK ('info','warning','critical')`, `metadata JSONB` *(must redact passwords, tokens, keys)*, `ip_address INET NULL`, `request_id VARCHAR(64)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
  - `INDEX (company_id, created_at DESC)`, `INDEX (actor_user_id, created_at DESC)`, `INDEX (module, action)`.
- **`leads`**: `id UUID PK`, `kind CHECK ('demo_request','contact')`, `name`, `email`, `company_name`, `phone`, `team_size`, `message`, `created_at`.

---

## 4. Mandatory Atomic Transaction Boundaries (`UnitOfWork`)

The PostgreSQL adapter must execute the following inside a single `BEGIN ... COMMIT` transaction (with `ROLLBACK` on any failure):

1. **Company Onboarding:** Create `company` + default `departments` + admin `user` + `company_membership` + assign `ceo` role in `user_roles` + initial `subscription` + `auth_session` + `audit_logs` entry.
2. **Refresh Token Rotation:** Lock session row (`SELECT ... FOR UPDATE`), verify hash matches active token (if previously rotated token is replayed, revoke entire `token_family_id`!), issue new hash, update `last_active_at`, commit.
3. **Expense Payment Execution:** Verify expense is `approved` and `payment_recorded = FALSE`, lock expense row, insert `financial_transactions` outflow, decrement `bank_accounts.balance` (if specified), increment `projects.spent`, set `expenses.status = 'paid'` & `payment_recorded = TRUE`, write `audit_logs`.
4. **Purchase Order Authorization & Commitment:** Lock PO & project, verify budget ceiling / approval status, update `projects.committed`, update `approvals`, write `audit_logs`.
5. **Stock Movement Receipt / Issuance / Consumption:** Lock `materials` row, validate sufficient quantity for outbound movements (prevent negative stock), insert `stock_movements`, update `materials.available_qty`, trigger reorder notification when `available_qty <= reorder_level`.
6. **Approval Decision:** Lock `approvals` row, verify caller permission & not already decided, append `approval_history`, update `approvals.status` and linked entity status atomically, write `audit_logs`, create requester notification.
7. **AI Proposed Action Approval:** Never executes mutation silently — queues or transitions action via the exact same authorized service & approval boundary.

---

## 5. Migration & Connection Checklist for the Database Developer

1. Provision PostgreSQL 15+ and enable `pgcrypto` extension (`CREATE EXTENSION IF NOT EXISTS pgcrypto;`).
2. Create versioned SQL migrations (e.g., `migrations/001_identity_rbac.sql`, `002_companies_projects.sql`, etc.).
3. Configure least-privilege database user grants (revoke `UPDATE`/`DELETE` on `audit_logs`, `approval_history`, `stock_movements`, `financial_transactions`).
4. Implement every repository interface in `server/repositories/contracts.ts` using parameterized SQL.
5. Implement `UnitOfWork.withTransaction(fn)` wrapping `pool.connect()` + `BEGIN`/`COMMIT`/`ROLLBACK` + `client.release()`.
6. Wire `registerDatabaseAdapter(postgresAdapter)` during startup in `server.ts` when `process.env.DATABASE_URL` is configured.
7. Consider enabling PostgreSQL Row-Level Security (RLS) on `company_id` as defense-in-depth alongside backend middleware enforcement.
8. Run the automated contract test suite (`npm test`) against a dedicated test PostgreSQL database.
