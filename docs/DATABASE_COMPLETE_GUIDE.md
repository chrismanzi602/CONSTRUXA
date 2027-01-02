# CONSTRUXA — Complete PostgreSQL Database Guide (`construxa_db`)

This guide documents the from-scratch PostgreSQL database engine built for CONSTRUXA and wired into the single canonical `/api/v1/*` backend.

---

## 1. Architecture Overview

- **Engine:** PostgreSQL 14+ (`pgcrypto` extension enabled for `gen_random_uuid()`).
- **Driver:** `pg` (node-postgres) with pooled connections, timeouts, TLS auto-detection, and redacted error logging.
- **Canonical Backend:** `server.ts` → `server/app.ts` (`/api/v1/*`).
- **Persistence Boundary:** `server/repositories/contracts.ts` implemented by `server/repositories/postgres/*`.
- **Fail-Safe Behavior:** When `DATABASE_URL` is absent or unreachable, `server.ts` keeps `unconfiguredDatabaseAdapter` active and data-dependent `/api/v1/*` endpoints return `503 DATABASE_NOT_CONNECTED`. It **never** silently falls back to fake in-memory persistence.
- **Financial & Quantity Precision:** All monetary columns use `NUMERIC(18,2)`; all quantities use `NUMERIC(18,4)`. No `FLOAT`, `REAL`, or `DOUBLE PRECISION` columns are used for financial values.
- **Append-Only Ledgers:** `audit_logs`, `approval_actions`, `inventory_transactions`, and `payment_transactions` are protected by the `prevent_row_mutation()` PostgreSQL trigger (raises `SQLSTATE 55000` on `UPDATE`/`DELETE`).

---

## 2. Where to Put Your Credentials (`.env`)

Open the root `/.env` file (which is excluded from Git by `.gitignore` — **never commit `.env`**) and fill in these values:

| Variable | Required? | Where to Get It / Format |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** (for DB) | Local: `postgresql://postgres:YOUR_PASSWORD@localhost:5432/construxa_db`<br>Hosted (Neon/Supabase/RDS/Cloud SQL): copy the PostgreSQL URI from the provider dashboard and append `?sslmode=require`. |
| `DATABASE_SSL` | Optional | Leave blank for local PostgreSQL. Set `true` for hosted DBs requiring TLS. |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Optional | Default `true`. |
| `DB_POOL_MAX` | Optional | Default `10` (clamped 1–50). |
| `DB_CONNECTION_TIMEOUT_MS` | Optional | Default `5000`. |
| `DB_IDLE_TIMEOUT_MS` | Optional | Default `30000`. |
| `JWT_ACCESS_SECRET` | **Yes** (prod) | Generate a strong 32+ byte random string: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_REFRESH_SECRET` | Optional | Optional dedicated 32+ byte secret for refresh token signing. |
| `GEMINI_API_KEY` | **Yes** (for AI) | Google AI Studio API key (server-side only; never prefixed with `VITE_`). |
| `GEMINI_MODEL` | Optional | Set `gemini-3.5-flash-lite` (verified live on `/api/v1/ai/query`). |
| `AI_TIMEOUT_MS` | Optional | Default `30000`. |
| `APP_URL` / `CORS_ALLOWED_ORIGINS` | Prod | Your deployed origin(s), comma-separated. |

**Security rule:** Keep secrets strictly in `.env` or your hosting provider's secret manager. Never put `DATABASE_URL`, `JWT_*`, or `GEMINI_API_KEY` in `VITE_*` variables or frontend code.

---

## 3. Core Entity-Relationship Diagram

```mermaid
erDiagram
  companies ||--o{ company_members : has
  companies ||--o{ projects : owns
  companies ||--o{ roles : customizes
  companies ||--o{ expenses : records
  companies ||--o{ invoices : bills
  companies ||--o{ purchase_orders : issues
  companies ||--o{ documents : stores
  companies ||--o{ approval_requests : governs
  companies ||--o{ audit_logs : logs

  users ||--|| user_credentials : secures
  users ||--o{ user_sessions : opens
  users ||--o{ user_roles : holds
  users ||--o{ company_members : joins
  users ||--o{ ai_messages : asks
  users ||--o{ engineering_estimates : authors

  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : mapped

  projects ||--o{ project_milestones : tracks
  projects ||--o{ project_tasks : contains
  projects ||--o{ expenses : incurs
  projects ||--o{ boq_items : quantifies
  projects ||--o{ site_reports : logs
  projects ||--o{ purchase_orders : receives

  materials ||--o{ inventory_transactions : moves
  suppliers ||--o{ supplier_quotations : quotes
  approval_requests ||--o{ approval_actions : records
  conversations ||--o{ messages : contains
```

---

## 4. Migration Files & Table Inventory (Domains A–O)

| Migration File | Domains Covered | Key Tables |
| --- | --- | --- |
| `001_identity_companies_rbac.sql` | **A.** Identity & Auth<br>**B.** Companies & Workspaces<br>**C.** Roles & Permissions | `schema_migrations`, `companies`, `company_profiles`, `company_settings`, `company_subscriptions`, `company_branches`, `workspaces`, `users`, `user_profiles`, `user_credentials`, `user_sessions`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `auth_action_tokens`, `login_attempts`, `user_security_events`, `user_preferences`, `company_members`, `company_invitations`, `workspace_members`, `permissions`, `roles`, `role_permissions`, `company_roles`, `custom_roles`, `custom_role_permissions`, `user_roles`, `user_permission_overrides`, `position_templates`, `custom_positions`, `role_dashboard_configurations`, `leads` |
| `002_projects_finance_procurement.sql` | **D.** Projects & Operations<br>**E.** Financial Management<br>**F.** Procurement & Suppliers | `projects`, `project_roles`, `project_members`, `project_settings`, `project_phases`, `project_milestones`, `project_tasks`, `task_assignments`, `task_comments`, `task_attachments`, `project_activities`, `project_progress_updates`, `project_risks`, `project_issues`, `project_inspections`, `project_approvals`, `financial_accounts`, `budget_categories`, `project_budgets`, `budget_allocations`, `budget_revisions`, `expense_categories`, `expenses`, `expense_receipts`, `expense_approvals`, `payments`, `payment_transactions` (immutable), `invoices`, `invoice_items`, `financial_forecasts`, `cash_flow_records`, `financial_adjustments`, `financial_reports`, `supplier_categories`, `suppliers`, `supplier_contacts`, `supplier_products`, `procurement_requests`, `procurement_request_items`, `rfq_campaigns`, `supplier_quotations`, `quotation_items`, `purchase_orders`, `purchase_order_items`, `supplier_contracts`, `goods_received_notes`, `procurement_approvals`, `supplier_evaluations` |
| `003_inventory_workforce_site_qs.sql` | **G.** Materials, Inventory & Equipment<br>**H.** Workforce & HR<br>+ Site Ops, QS & Contracts | `material_categories`, `material_units`, `inventory_locations`, `materials`, `material_price_records`, `inventory_items`, `inventory_transactions` (immutable), `stock_adjustments`, `material_requests`, `material_request_items`, `material_allocations`, `material_usage_records`, `material_returns`, `damaged_materials`, `equipment`, `equipment_assignments`, `equipment_maintenance`, `employees`, `employee_profiles`, `employee_contracts`, `employee_documents`, `employee_attendance`, `employee_leave_requests`, `employee_leave_balances`, `employee_assignments`, `employee_skills`, `employee_certifications`, `payroll_records`, `workforce_reports`, `employee_performance_records`, `recruitment_candidates`, `training_records`, `site_reports`, `safety_incidents`, `site_instructions`, `boq_items`, `measurements`, `rate_analysis`, `valuations`, `variation_orders`, `contracts` |
| `004_documents_approvals_comms_ai_billing_audit.sql` | **I.** Documents<br>**J.** Approvals<br>**K.** Notifications & Comms<br>**L.** CONSTRUXA AI<br>**M.** Private Engineers<br>**N.** Subscriptions & Billing<br>**O.** Audit & System Security | `document_categories`, `documents`, `document_versions`, `document_permissions`, `document_shares`, `document_processing_jobs`, `document_extracted_data`, `document_audit_events`, `approval_workflows`, `approval_steps`, `approval_requests`, `approval_actions` (immutable), `approval_delegations`, `authorization_rules`, `notifications`, `notification_preferences`, `notification_deliveries`, `announcements`, `conversations`, `conversation_members`, `messages`, `message_attachments`, `comments`, `mentions`, `ai_agents`, `ai_agent_modules`, `ai_model_configurations`, `ai_conversations`, `ai_messages`, `ai_memory_records`, `ai_analysis_jobs`, `ai_analysis_results`, `ai_recommendations`, `ai_detected_anomalies`, `ai_risk_assessments`, `ai_document_analysis`, `ai_tool_executions`, `ai_action_proposals`, `ai_action_approvals`, `ai_execution_logs`, `ai_usage_records`, `ai_feedback`, `professional_profiles`, `professional_specializations`, `professional_qualifications`, `professional_experience`, `professional_portfolios`, `professional_verifications`, `professional_availability`, `professional_project_engagements`, `engineering_estimates`, `engineer_invitations`, `subscription_plans`, `subscription_features`, `subscriptions`, `payment_providers`, `subscription_invoices`, `subscription_payments`, `payment_webhooks`, `usage_limits`, `usage_records`, `subscription_events`, `audit_logs` (immutable), `security_events`, `system_settings`, `system_notifications`, `api_keys`, `integration_connections`, `webhook_events`, `background_jobs`, `scheduled_jobs`, `failed_jobs`, `idempotency_records` |
| `005_indexes_triggers_and_guards.sql` | Indexes, Triggers & Immutability | `prevent_row_mutation()` trigger guards, `set_updated_at()` triggers, composite tenant/project/time indexes |

---

## 5. Reference-Only Seeder (`server/db/seed.ts`)

Running `npm run db:seed` safely and idempotently populates **only structural platform catalogs**:
- RBAC `permissions` derived directly from `src/config/roles.ts`
- All 11 built-in `roles`, `role_permissions`, and `position_templates`
- Standard `material_units`, `material_categories`, `supplier_categories`, `budget_categories`, `expense_categories`, and `document_categories`
- `subscription_plans` (`starter`, `growth`, `enterprise`), `subscription_features`, and `usage_limits`
- `payment_providers` registry (`manual_invoice` enabled, `stripe` disabled until configured)
- `ai_agents` (`construxa_central_agent`), 12 `ai_agent_modules`, and `ai_model_configurations` (`gemini-3.5-flash-lite`)

It inserts **zero fake companies, users, employees, projects, invoices, or market prices**.

---

## 6. Setup Commands

### Option A — Local PostgreSQL on Windows (PowerShell)

1. Ensure PostgreSQL 14+ service is running (`Get-Service postgresql*`).
2. Put your real `DATABASE_URL` in `.env` (using your local password for user `postgres`):
   ```env
   DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/construxa_db
   ```
3. Run the one-command bootstrap (creates `construxa_db` if absent, applies migrations 001–005, runs the reference seeder, and verifies all core tables):
   ```powershell
   npm run db:setup
   ```
4. Individual commands when iterating later:
   ```powershell
   npm run db:migrate
   npm run db:seed
   npm run db:verify
   ```
5. Start the server (`npm run dev`). Watch for:
   - `PostgreSQL startup connectivity probe completed` (`connected: true`)
   - `PostgreSQL DatabaseAdapter registered as the active persistence layer.`
   - Verify `GET http://localhost:3000/api/v1/health` reports `database.connected: true`.

### Option B — Hosted PostgreSQL (Neon, Supabase, AWS RDS, Cloud SQL)

1. Provision a PostgreSQL 14+ database named `construxa_db` (or copy the provided DB URI).
2. Set in `.env` / host environment secrets:
   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/construxa_db?sslmode=require
   DATABASE_SSL=true
   ```
3. Run:
   ```bash
   npm run db:migrate
   npm run db:seed
   npm run db:verify
   ```
   *(On managed hosts that restrict access to the `/postgres` maintenance DB, `npm run db:setup` gracefully skips `CREATE DATABASE` and proceeds straight to migrations.)*

---

## 7. Backup & Restore

```bash
# Backup (custom compressed format)
pg_dump "$DATABASE_URL" -Fc -f construxa_backup_$(date +%Y%m%d).dump

# Restore into an empty target database
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" construxa_backup_YYYYMMDD.dump
```
