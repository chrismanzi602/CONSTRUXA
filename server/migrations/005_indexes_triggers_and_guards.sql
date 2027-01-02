-- CONSTRUXA Database Engine — Migration 005
-- Performance Indexes, updated_at Triggers, and Append-Only Immutability Guards

-- ---------------------------------------------------------------------------
-- 1. Append-only immutability trigger function
-- Protects financial, stock, approval, and audit ledgers from silent tampering.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_row_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % operations are prohibited.', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

-- Attach immutability guards idempotently
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'audit_logs',
    'approval_actions',
    'inventory_transactions',
    'payment_transactions'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgname = 'trg_' || tbl || '_immutable'
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER trg_%I_immutable BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION prevent_row_mutation()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. updated_at triggers on core mutable tables
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'companies','company_profiles','company_settings','company_subscriptions',
    'company_branches','workspaces','users','user_profiles','user_credentials',
    'user_preferences','company_members','roles','custom_roles','custom_positions',
    'role_dashboard_configurations','projects','project_settings','project_tasks',
    'project_risks','project_issues','financial_accounts','project_budgets',
    'expenses','invoices','suppliers','procurement_requests','purchase_orders',
    'materials','inventory_items','material_requests','employees','employee_profiles',
    'documents','approval_workflows','approval_requests','conversations',
    'notification_preferences','ai_agents','ai_model_configurations','ai_conversations',
    'ai_action_proposals','professional_profiles','professional_availability',
    'engineering_estimates','subscriptions','system_settings','integration_connections'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgname = 'trg_' || tbl || '_updated_at'
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Composite & hot-path indexes (tenant isolation + scoping + pagination)
-- ---------------------------------------------------------------------------
-- Identity & RBAC
CREATE INDEX IF NOT EXISTS idx_users_company_status ON users (company_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active ON user_sessions (user_id, expires_at) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_user_sessions_prev_hash ON user_sessions (previous_token_hash) WHERE previous_token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens (token_family_id);
CREATE INDEX IF NOT EXISTS idx_auth_action_tokens_lookup ON auth_action_tokens (token_hash, purpose) WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_login_attempts_email_time ON login_attempts (lower(email), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_company_members_company ON company_members (company_id, status);
CREATE INDEX IF NOT EXISTS idx_user_roles_company_user ON user_roles (company_id, user_id);
CREATE INDEX IF NOT EXISTS idx_roles_company ON roles (company_id) WHERE is_custom = true;

-- Projects, Tasks & Ops
CREATE INDEX IF NOT EXISTS idx_projects_company_status ON projects (company_id, status) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members (user_id, company_id);
CREATE INDEX IF NOT EXISTS idx_project_milestones_project ON project_milestones (project_id, due_date);
CREATE INDEX IF NOT EXISTS idx_project_tasks_company_project ON project_tasks (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_project_tasks_assignee ON project_tasks (assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_task_comments_task ON task_comments (task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_project_risks_company_project ON project_risks (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_project_activities_project ON project_activities (project_id, created_at DESC);

-- Finance & Procurement
CREATE INDEX IF NOT EXISTS idx_expenses_company_project_status ON expenses (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_company_project_status ON invoices (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_payment_tx_company_time ON payment_transactions (company_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_cash_flow_company_period ON cash_flow_records (company_id, period);
CREATE INDEX IF NOT EXISTS idx_budget_revisions_company ON budget_revisions (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_procurement_requests_company ON procurement_requests (company_id, project_id, stage);
CREATE INDEX IF NOT EXISTS idx_rfq_campaigns_company ON rfq_campaigns (company_id, status);
CREATE INDEX IF NOT EXISTS idx_supplier_quotations_company ON supplier_quotations (company_id, request_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_company_project ON purchase_orders (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders (supplier_id, status);

-- Inventory, Workforce, Site Ops & QS
CREATE INDEX IF NOT EXISTS idx_materials_company_category ON materials (company_id, category);
CREATE INDEX IF NOT EXISTS idx_inventory_tx_company_material ON inventory_transactions (company_id, material_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_employees_company_status ON employees (company_id, status);
CREATE INDEX IF NOT EXISTS idx_employee_leave_company_status ON employee_leave_requests (company_id, status);
CREATE INDEX IF NOT EXISTS idx_payroll_company_period ON payroll_records (company_id, period);
CREATE INDEX IF NOT EXISTS idx_site_reports_company_project ON site_reports (company_id, project_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_safety_incidents_company_project ON safety_incidents (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_site_instructions_company_project ON site_instructions (company_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_boq_items_company_project ON boq_items (company_id, project_id);
CREATE INDEX IF NOT EXISTS idx_measurements_company_project ON measurements (company_id, project_id);
CREATE INDEX IF NOT EXISTS idx_valuations_company_project ON valuations (company_id, project_id);
CREATE INDEX IF NOT EXISTS idx_variation_orders_company_project ON variation_orders (company_id, project_id, status);

-- Documents, Approvals, Comms, AI, Billing & Audit
CREATE INDEX IF NOT EXISTS idx_documents_company_project ON documents (company_id, project_id, category) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_approval_requests_company_status ON approval_requests (company_id, status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_approval_actions_request ON approval_actions (approval_request_id, acted_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_messages_user_scope ON ai_messages (user_id, company_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_tool_exec_company_time ON ai_tool_executions (company_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_company_time ON ai_usage_records (company_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_engineering_estimates_user ON engineering_estimates (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_engineer_invitations_user ON engineer_invitations (engineer_user_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_company_time ON audit_logs (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_time ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_time ON security_events (severity, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_background_jobs_pending ON background_jobs (status, run_after) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_idempotency_expiry ON idempotency_records (expires_at);
