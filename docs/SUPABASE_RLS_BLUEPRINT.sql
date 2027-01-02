-- =============================================================================
-- CONSTRUXA — Supabase PostgreSQL Row Level Security (RLS) Production Blueprint
-- =============================================================================
-- STATUS: REVIEW ONLY — DO NOT AUTO-APPLY WITHOUT EXPLICIT APPROVAL.
--         Intentionally placed in docs/ (NOT server/migrations/) so it is
--         never executed automatically by npm run db:migrate.
--
-- Target Environment:
--   - Supabase Project Ref : wokhztwuymgglatcubbg
--   - PostgreSQL Version   : 17.6.1
--   - Runtime Pooler       : Supavisor / PgBouncer Transaction Pooler (port 6543)
--   - Migration Connection : Direct / Session connection (port 5432)
--
-- Audit Hardening Scope:
--   1. Dedicated least-privilege roles (construxa_app, construxa_migrator)
--   2. Complete lockdown of PUBLIC, anon, authenticated, and schema app
--   3. Safe UUID-validated transaction-local GUC helpers (schema app)
--   4. Non-recursive SECURITY DEFINER helpers owned by BYPASSRLS/SUPERUSER role
--      (with runtime assertion preventing 42P17 FORCE RLS recursion)
--   5. Fixed search_path on existing trigger functions (set_updated_at,
--      prevent_row_mutation) + immutability triggers on login_attempts and
--      user_security_events
--   6. Column-level mutation guard triggers on users and user_credentials to
--      prevent self-update privilege escalation
--   7. ENABLE + FORCE ROW LEVEL SECURITY + strict non-permissive policies for
--      ALL 33 tables created by 001_identity_companies_rbac.sql (aligned with
--      real backend permission keys, including workforce.manage)
--   8. Idempotent PostgreSQL 17.6.1 additive migration for multi-company
--      user_roles (UNIQUE NULLS NOT DISTINCT (user_id, role_id, company_id))
--   9. Deployment ordering & Migration 002–005 rollout checklist
--
-- IMPORTANT RESTRICTIONS PRESERVED:
--   - CONSTRUXA keeps its custom users table + HS256 JWT + HttpOnly refresh cookie.
--   - No migration to Supabase Auth (auth.uid() is NOT used anywhere).
--   - Zero unrestricted USING (true) or WITH CHECK (true) policies.
--   - Every policy fails closed when app.auth_mode or identity GUCs are absent.
--   - Safe for PgBouncer / Supavisor transaction pooling (port 6543): every GUC
--     is written with set_config(..., true) inside explicit BEGIN/COMMIT blocks.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. DATABASE ROLES (Run as postgres / database owner in Supabase SQL Editor)
-- -----------------------------------------------------------------------------
-- Replace <STRONG_MIGRATOR_PASSWORD> and <STRONG_APP_PASSWORD> out-of-band.
-- Store ONLY construxa_app in runtime DATABASE_URL (port 6543, ?sslmode=require).
-- Store construxa_migrator in CLI-only MIGRATION_DATABASE_URL (port 5432).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'construxa_migrator') THEN
    CREATE ROLE construxa_migrator
      LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
      PASSWORD '<STRONG_MIGRATOR_PASSWORD>';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'construxa_app') THEN
    CREATE ROLE construxa_app
      LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
      PASSWORD '<STRONG_APP_PASSWORD>';
  END IF;
END
$$;

-- Hard safety enforcement: runtime role can NEVER bypass RLS or inherit privileges
ALTER ROLE construxa_app
  LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

ALTER ROLE construxa_migrator
  LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

-- Connection timeouts and deterministic search_path for runtime safety
ALTER ROLE construxa_app SET statement_timeout = '15s';
ALTER ROLE construxa_app SET idle_in_transaction_session_timeout = '10s';
ALTER ROLE construxa_app SET lock_timeout = '5s';
ALTER ROLE construxa_app SET search_path = public, pg_catalog;

-- Explicit assertion that construxa_app cannot bypass RLS directly or inherit it
DO $$
DECLARE
  v_priv boolean;
BEGIN
  SELECT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit)
    INTO v_priv
    FROM pg_roles r
   WHERE r.rolname = 'construxa_app';

  IF COALESCE(v_priv, true) THEN
    RAISE EXCEPTION 'SECURITY ASSERTION FAILED: construxa_app carries forbidden role attributes.';
  END IF;
END
$$;

-- Verify the role executing Sections 3–4 (SECURITY DEFINER helper owner) holds
-- SUPERUSER or BYPASSRLS so FORCE ROW LEVEL SECURITY does NOT cause 42P17
-- infinite recursion inside app.is_company_member() / app.has_company_permission().
-- NEVER assign ownership of app.* SECURITY DEFINER helpers to construxa_migrator.
DO $$
DECLARE
  v_can_bypass boolean;
BEGIN
  SELECT (r.rolsuper OR r.rolbypassrls)
    INTO v_can_bypass
    FROM pg_roles r
   WHERE r.rolname = current_user;

  IF NOT COALESCE(v_can_bypass, false) THEN
    RAISE EXCEPTION
      'SECURITY ASSERTION FAILED: Executing role "%" lacks SUPERUSER/BYPASSRLS. Run this blueprint as postgres (or a dedicated NOLOGIN BYPASSRLS owner role) so SECURITY DEFINER helpers do not recurse under FORCE ROW LEVEL SECURITY.',
      current_user;
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- 2. LOCK DOWN DEFAULT PRIVILEGES (PUBLIC, anon, authenticated) & GRANT DML
-- -----------------------------------------------------------------------------
-- CONSTRUXA does NOT expose PostgREST / Supabase Data API directly to browsers.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

DO $$
DECLARE
  r_name text;
BEGIN
  FOREACH r_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA public FROM %I', r_name);
      EXECUTE format('REVOKE CREATE ON SCHEMA public FROM %I', r_name);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r_name);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r_name);
    END IF;
  END LOOP;
END
$$;

-- Lock down future objects created by either the current admin role or construxa_migrator
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE construxa_migrator IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE construxa_migrator IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE construxa_migrator IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- Allow runtime role ONLY schema USAGE and explicit DML (NO CREATE, NO TRUNCATE, NO DDL)
REVOKE CREATE ON SCHEMA public FROM construxa_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM construxa_app;
GRANT USAGE ON SCHEMA public TO construxa_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO construxa_app;

-- Per-table least-privilege DML grants for all 33 Migration 001 tables
-- (No TRUNCATE anywhere; no DELETE on identity/append-only/reference/billing tables;
--  no UPDATE on append-only or catalog tables; no runtime access to schema_migrations.)

-- [01] schema_migrations: CLI migrator only (zero runtime privileges)
REVOKE ALL ON TABLE public.schema_migrations FROM construxa_app;

-- [02] companies (no DELETE; onboarding inserts without RETURNING)
GRANT SELECT, INSERT, UPDATE ON TABLE public.companies TO construxa_app;

-- [03..07] tenant company & workspace configuration tables
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_profiles TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_settings TO construxa_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.company_subscriptions TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_branches TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workspaces TO construxa_app;

-- [08..11] identity, profiles, credentials, sessions (no DELETE)
GRANT SELECT, INSERT, UPDATE ON TABLE public.users TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_profiles TO construxa_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_credentials TO construxa_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_sessions TO construxa_app;

-- [12..15] token tables (no DELETE; invalidated via revoked_at / consumed_at)
GRANT SELECT, INSERT, UPDATE ON TABLE public.refresh_tokens TO construxa_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.email_verification_tokens TO construxa_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.password_reset_tokens TO construxa_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.auth_action_tokens TO construxa_app;

-- [16..17] append-only security audit tables (SELECT + INSERT only)
GRANT SELECT, INSERT ON TABLE public.login_attempts TO construxa_app;
GRANT SELECT, INSERT ON TABLE public.user_security_events TO construxa_app;

-- [18..21] user preferences & memberships
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_preferences TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_members TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_invitations TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workspace_members TO construxa_app;

-- [22, 30] global read-only reference catalogs
GRANT SELECT ON TABLE public.permissions TO construxa_app;
GRANT SELECT ON TABLE public.position_templates TO construxa_app;

-- [23..29, 31..32] RBAC & dashboard configuration
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.roles TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.role_permissions TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_roles TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.custom_roles TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.custom_role_permissions TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_roles TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_permission_overrides TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.custom_positions TO construxa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.role_dashboard_configurations TO construxa_app;

-- [33] leads: strictly INSERT-only (backend leads.create uses client UUID, no RETURNING)
REVOKE SELECT, UPDATE, DELETE, TRUNCATE ON TABLE public.leads FROM construxa_app;
GRANT INSERT ON TABLE public.leads TO construxa_app;

-- -----------------------------------------------------------------------------
-- 3. HARDEN EXISTING TRIGGER FUNCTIONS & APPEND-ONLY IMMUTABILITY GUARDS
-- -----------------------------------------------------------------------------
-- Fix search_path on Migration 001/005 trigger functions (idempotent check).
DO $$
BEGIN
  IF to_regprocedure('public.set_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.set_updated_at() SET search_path = pg_catalog;
  END IF;
  IF to_regprocedure('public.prevent_row_mutation()') IS NOT NULL THEN
    ALTER FUNCTION public.prevent_row_mutation() SET search_path = pg_catalog;
  END IF;
END
$$;

-- Defense-in-depth immutability triggers on append-only Migration 001 tables
-- (if prevent_row_mutation() from Migration 005 is installed).
DO $$
DECLARE
  tbl text;
BEGIN
  IF to_regprocedure('public.prevent_row_mutation()') IS NOT NULL THEN
    FOREACH tbl IN ARRAY ARRAY['login_attempts', 'user_security_events'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_' || tbl || '_immutable'
      ) THEN
        EXECUTE format(
          'CREATE TRIGGER trg_%I_immutable BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.prevent_row_mutation()',
          tbl, tbl
        );
      END IF;
    END LOOP;
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- 4. TRANSACTION-SCOPED CONTEXT SCHEMA & SAFE HELPER FUNCTIONS
-- -----------------------------------------------------------------------------
-- Matches server/db/context.ts SET_TX_CONTEXT_SQL keys verbatim:
--   app.auth_mode            ('tenant' | 'user' | 'auth_lookup' | 'public_lead')
--   app.current_user_id      (uuid string or '')
--   app.current_company_id   (uuid string or '')
--   app.current_workspace_id (uuid string or '')
--   app.current_account_type ('company' | 'professional' | 'supplier' or '')
--   app.current_session_id   (uuid string or '')
--   app.request_id           (text or '')

CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
REVOKE CREATE ON SCHEMA app FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

DO $$
DECLARE
  r_name text;
BEGIN
  FOREACH r_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', r_name);
    END IF;
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA app TO construxa_app;

-- Safe UUID parser: malformed strings fail closed to NULL instead of raising 22P02
CREATE OR REPLACE FUNCTION app.try_parse_uuid(val text)
RETURNS uuid
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE
    WHEN val ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN val::uuid
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION app.auth_mode()
RETURNS text
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
  SELECT NULLIF(current_setting('app.auth_mode', true), '');
$$;

CREATE OR REPLACE FUNCTION app.current_user_id()
RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, app
AS $$
  SELECT app.try_parse_uuid(NULLIF(current_setting('app.current_user_id', true), ''));
$$;

CREATE OR REPLACE FUNCTION app.current_company_id()
RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, app
AS $$
  SELECT app.try_parse_uuid(NULLIF(current_setting('app.current_company_id', true), ''));
$$;

CREATE OR REPLACE FUNCTION app.current_workspace_id()
RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, app
AS $$
  SELECT app.try_parse_uuid(NULLIF(current_setting('app.current_workspace_id', true), ''));
$$;

CREATE OR REPLACE FUNCTION app.current_account_type()
RETURNS text
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
  SELECT NULLIF(current_setting('app.current_account_type', true), '');
$$;

CREATE OR REPLACE FUNCTION app.current_session_id()
RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, app
AS $$
  SELECT app.try_parse_uuid(NULLIF(current_setting('app.current_session_id', true), ''));
$$;

CREATE OR REPLACE FUNCTION app.is_auth_lookup()
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, app
AS $$
  SELECT app.auth_mode() = 'auth_lookup';
$$;

CREATE OR REPLACE FUNCTION app.is_public_lead()
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, app
AS $$
  SELECT app.auth_mode() = 'public_lead';
$$;

-- -----------------------------------------------------------------------------
-- 5. NON-RECURSIVE SECURITY DEFINER MEMBERSHIP & ESCALATION GUARD HELPERS
-- -----------------------------------------------------------------------------
-- Owned by the executing BYPASSRLS/SUPERUSER role (verified in Section 1).
-- Fixed search_path = pg_catalog, public, app prevents search_path hijacking.

CREATE OR REPLACE FUNCTION app.is_company_member(target_company_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    target_company_id IS NOT NULL
    AND app.auth_mode() = 'tenant'
    AND app.current_user_id() IS NOT NULL
    AND app.current_company_id() = target_company_id
    AND EXISTS (
      SELECT 1
      FROM public.company_members cm
      WHERE cm.company_id = target_company_id
        AND cm.user_id = app.current_user_id()
        AND cm.status = 'active'
    );
$$;

CREATE OR REPLACE FUNCTION app.is_workspace_member(target_company_id uuid, target_workspace_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    target_workspace_id IS NOT NULL
    AND app.is_company_member(target_company_id)
    AND EXISTS (
      SELECT 1
      FROM public.workspace_members wm
      JOIN public.workspaces w ON w.id = wm.workspace_id AND w.company_id = target_company_id
      WHERE wm.company_id = target_company_id
        AND wm.workspace_id = target_workspace_id
        AND wm.user_id = app.current_user_id()
    );
$$;

CREATE OR REPLACE FUNCTION app.has_company_permission(target_company_id uuid, perm_key text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    app.is_company_member(target_company_id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_permission_overrides upo
      WHERE upo.company_id = target_company_id
        AND upo.user_id = app.current_user_id()
        AND upo.permission_key = perm_key
        AND upo.effect = 'revoke'
        AND (upo.expires_at IS NULL OR upo.expires_at > now())
    )
    AND (
      EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.role_permissions rp ON rp.role_id = ur.role_id
        WHERE ur.user_id = app.current_user_id()
          AND ur.company_id = target_company_id
          AND rp.permission_key = perm_key
      )
      OR EXISTS (
        SELECT 1
        FROM public.user_permission_overrides upo
        WHERE upo.company_id = target_company_id
          AND upo.user_id = app.current_user_id()
          AND upo.permission_key = perm_key
          AND upo.effect = 'grant'
          AND (upo.expires_at IS NULL OR upo.expires_at > now())
      )
    );
$$;

CREATE OR REPLACE FUNCTION app.shares_company_with_user(target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    target_user_id IS NOT NULL
    AND app.auth_mode() = 'tenant'
    AND app.current_company_id() IS NOT NULL
    AND app.is_company_member(app.current_company_id())
    AND EXISTS (
      SELECT 1
      FROM public.company_members cm
      WHERE cm.company_id = app.current_company_id()
        AND cm.user_id = target_user_id
    );
$$;

-- Narrow helper exclusively for tenant-mode employee invitations (POST /employees/invite).
-- Allows creating placeholder credentials, account_activate token, and initial roles
-- ONLY for a status='invited' user inside the caller's own company with workforce.manage.
CREATE OR REPLACE FUNCTION app.is_invited_company_user(target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    target_user_id IS NOT NULL
    AND app.auth_mode() = 'tenant'
    AND app.current_company_id() IS NOT NULL
    AND app.has_company_permission(app.current_company_id(), 'workforce.manage')
    AND EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = target_user_id
        AND u.company_id = app.current_company_id()
        AND u.status = 'invited'
    );
$$;

-- Column-level privilege escalation guards on users and user_credentials
CREATE OR REPLACE FUNCTION app.guard_users_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, app
AS $$
BEGIN
  IF current_user <> 'construxa_app' OR app.is_auth_lookup() THEN
    RETURN NEW;
  END IF;

  -- Prevent any non-auth_lookup update from changing account_type or moving across companies
  IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
    RAISE EXCEPTION 'Forbidden: account_type cannot be changed in tenant/user context.' USING ERRCODE = '42501';
  END IF;

  IF NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'Forbidden: company_id cannot be changed in tenant/user context.' USING ERRCODE = '42501';
  END IF;

  -- Self-update cannot alter privileged lifecycle/scoping columns unless caller holds workforce.manage
  IF OLD.id = app.current_user_id()
     AND NOT (OLD.company_id IS NOT NULL AND app.has_company_permission(OLD.company_id, 'workforce.manage')) THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
       OR NEW.assigned_project_ids IS DISTINCT FROM OLD.assigned_project_ids
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      RAISE EXCEPTION 'Forbidden: users cannot modify status, email_verified, assigned_project_ids, or deleted_at.' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION app.guard_user_credentials_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, app
AS $$
BEGIN
  IF current_user <> 'construxa_app' OR app.is_auth_lookup() THEN
    RETURN NEW;
  END IF;

  -- In user/tenant mode, callers may only change password_hash/password_changed_at on their own row.
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.failed_attempts IS DISTINCT FROM OLD.failed_attempts
     OR NEW.locked_until IS DISTINCT FROM OLD.locked_until
     OR NEW.two_factor_secret_enc IS DISTINCT FROM OLD.two_factor_secret_enc THEN
    RAISE EXCEPTION 'Forbidden: lockout counters and 2FA secrets may only be updated in auth_lookup context.' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_guard_update ON public.users;
CREATE TRIGGER trg_users_guard_update
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION app.guard_users_update();

DROP TRIGGER IF EXISTS trg_user_credentials_guard_update ON public.user_credentials;
CREATE TRIGGER trg_user_credentials_guard_update
  BEFORE UPDATE ON public.user_credentials
  FOR EACH ROW EXECUTE FUNCTION app.guard_user_credentials_update();

-- Explicitly revoke EXECUTE from PUBLIC, anon, authenticated BEFORE granting to construxa_app
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
DO $$
DECLARE
  r_name text;
BEGIN
  FOREACH r_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM %I', r_name);
    END IF;
  END LOOP;
END
$$;

GRANT EXECUTE ON FUNCTION app.try_parse_uuid(text) TO construxa_app;
GRANT EXECUTE ON FUNCTION app.auth_mode() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.current_user_id() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.current_company_id() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.current_workspace_id() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.current_account_type() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.current_session_id() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.is_auth_lookup() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.is_public_lead() TO construxa_app;
GRANT EXECUTE ON FUNCTION app.is_company_member(uuid) TO construxa_app;
GRANT EXECUTE ON FUNCTION app.is_workspace_member(uuid, uuid) TO construxa_app;
GRANT EXECUTE ON FUNCTION app.has_company_permission(uuid, text) TO construxa_app;
GRANT EXECUTE ON FUNCTION app.shares_company_with_user(uuid) TO construxa_app;
GRANT EXECUTE ON FUNCTION app.is_invited_company_user(uuid) TO construxa_app;

-- -----------------------------------------------------------------------------
-- 6. ENABLE & FORCE ROW LEVEL SECURITY ON ALL 33 MIGRATION 001 TABLES
-- -----------------------------------------------------------------------------
-- FORCE ROW LEVEL SECURITY ensures table owners without BYPASSRLS cannot bypass RLS.

-- [01] schema_migrations (PK: version) — zero policies for construxa_app (deny all)
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schema_migrations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_schema_migrations_select ON public.schema_migrations;

-- [02] companies (PK: id)
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_companies_select ON public.companies;
DROP POLICY IF EXISTS p_companies_insert ON public.companies;
DROP POLICY IF EXISTS p_companies_update ON public.companies;
CREATE POLICY p_companies_select ON public.companies
  FOR SELECT TO construxa_app
  USING (app.is_company_member(id));
CREATE POLICY p_companies_insert ON public.companies
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_auth_lookup()); -- onboarding inserts with client-generated UUID, no RETURNING
CREATE POLICY p_companies_update ON public.companies
  FOR UPDATE TO construxa_app
  USING (app.is_company_member(id) AND app.has_company_permission(id, 'settings.company'))
  WITH CHECK (app.is_company_member(id) AND app.has_company_permission(id, 'settings.company'));

-- [03] company_profiles (PK: id, UNIQUE: company_id)
ALTER TABLE public.company_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_company_profiles_select ON public.company_profiles;
DROP POLICY IF EXISTS p_company_profiles_write ON public.company_profiles;
CREATE POLICY p_company_profiles_select ON public.company_profiles
  FOR SELECT TO construxa_app
  USING (app.is_company_member(company_id));
CREATE POLICY p_company_profiles_write ON public.company_profiles
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'));

-- [04] company_settings (PK: id, UNIQUE: company_id)
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_company_settings_select ON public.company_settings;
DROP POLICY IF EXISTS p_company_settings_write ON public.company_settings;
CREATE POLICY p_company_settings_select ON public.company_settings
  FOR SELECT TO construxa_app
  USING (app.is_company_member(company_id));
CREATE POLICY p_company_settings_write ON public.company_settings
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'));

-- [05] company_subscriptions (PK: id, UNIQUE: company_id)
ALTER TABLE public.company_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_subscriptions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_company_subscriptions_select ON public.company_subscriptions;
DROP POLICY IF EXISTS p_company_subscriptions_insert ON public.company_subscriptions;
DROP POLICY IF EXISTS p_company_subscriptions_update ON public.company_subscriptions;
CREATE POLICY p_company_subscriptions_select ON public.company_subscriptions
  FOR SELECT TO construxa_app
  USING (app.is_company_member(company_id));
CREATE POLICY p_company_subscriptions_insert ON public.company_subscriptions
  FOR INSERT TO construxa_app
  WITH CHECK (
    app.is_auth_lookup()
    OR (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'subscription.manage'))
  );
CREATE POLICY p_company_subscriptions_update ON public.company_subscriptions
  FOR UPDATE TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'subscription.manage'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'subscription.manage'));

-- [06] company_branches (PK: id, UNIQUE: (company_id, code))
ALTER TABLE public.company_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_branches FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_company_branches_select ON public.company_branches;
DROP POLICY IF EXISTS p_company_branches_write ON public.company_branches;
CREATE POLICY p_company_branches_select ON public.company_branches
  FOR SELECT TO construxa_app
  USING (app.is_company_member(company_id));
CREATE POLICY p_company_branches_write ON public.company_branches
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'));

-- [07] workspaces (PK: id, UNIQUE: (company_id, slug))
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_workspaces_select ON public.workspaces;
DROP POLICY IF EXISTS p_workspaces_write ON public.workspaces;
CREATE POLICY p_workspaces_select ON public.workspaces
  FOR SELECT TO construxa_app
  USING (
    app.is_company_member(company_id)
    AND (
      app.current_workspace_id() IS NULL
      OR id = app.current_workspace_id()
      OR app.is_workspace_member(company_id, id)
    )
  );
CREATE POLICY p_workspaces_write ON public.workspaces
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'));

-- [08] users (PK: id, UNIQUE INDEX: lower(email))
-- Note: backend users.create generates id client-side with NO RETURNING id so tenant-mode
-- invitations succeed before company_members is inserted.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_users_select ON public.users;
DROP POLICY IF EXISTS p_users_insert ON public.users;
DROP POLICY IF EXISTS p_users_update ON public.users;
CREATE POLICY p_users_select ON public.users
  FOR SELECT TO construxa_app
  USING (
    app.is_auth_lookup()
    OR id = app.current_user_id()
    OR app.shares_company_with_user(id)
  );
CREATE POLICY p_users_insert ON public.users
  FOR INSERT TO construxa_app
  WITH CHECK (
    app.is_auth_lookup()
    OR (
      company_id IS NOT NULL
      AND account_type = 'company'
      AND app.is_company_member(company_id)
      AND app.has_company_permission(company_id, 'workforce.manage')
    )
  );
CREATE POLICY p_users_update ON public.users
  FOR UPDATE TO construxa_app
  USING (
    app.is_auth_lookup()
    OR id = app.current_user_id()
    OR (
      company_id IS NOT NULL
      AND app.is_company_member(company_id)
      AND app.has_company_permission(company_id, 'workforce.manage')
    )
  )
  WITH CHECK (
    app.is_auth_lookup()
    OR id = app.current_user_id()
    OR (
      company_id IS NOT NULL
      AND account_type = 'company'
      AND app.is_company_member(company_id)
      AND app.has_company_permission(company_id, 'workforce.manage')
    )
  );

-- [09] user_profiles (PK: id, UNIQUE: user_id)
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_user_profiles_select ON public.user_profiles;
DROP POLICY IF EXISTS p_user_profiles_write ON public.user_profiles;
CREATE POLICY p_user_profiles_select ON public.user_profiles
  FOR SELECT TO construxa_app
  USING (user_id = app.current_user_id() OR app.shares_company_with_user(user_id));
CREATE POLICY p_user_profiles_write ON public.user_profiles
  FOR ALL TO construxa_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id());

-- [10] user_credentials (PK: id, UNIQUE: user_id) — SENSITIVE
ALTER TABLE public.user_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_credentials FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_user_credentials_select ON public.user_credentials;
DROP POLICY IF EXISTS p_user_credentials_insert ON public.user_credentials;
DROP POLICY IF EXISTS p_user_credentials_update ON public.user_credentials;
CREATE POLICY p_user_credentials_select ON public.user_credentials
  FOR SELECT TO construxa_app
  USING (app.is_auth_lookup());
CREATE POLICY p_user_credentials_insert ON public.user_credentials
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_auth_lookup() OR app.is_invited_company_user(user_id));
CREATE POLICY p_user_credentials_update ON public.user_credentials
  FOR UPDATE TO construxa_app
  USING (app.is_auth_lookup() OR user_id = app.current_user_id())
  WITH CHECK (app.is_auth_lookup() OR user_id = app.current_user_id());

-- [11] user_sessions (PK: id, UNIQUE: refresh_token_hash)
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_user_sessions_select ON public.user_sessions;
DROP POLICY IF EXISTS p_user_sessions_insert ON public.user_sessions;
DROP POLICY IF EXISTS p_user_sessions_update ON public.user_sessions;
CREATE POLICY p_user_sessions_select ON public.user_sessions
  FOR SELECT TO construxa_app
  USING (app.is_auth_lookup() OR user_id = app.current_user_id());
CREATE POLICY p_user_sessions_insert ON public.user_sessions
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_auth_lookup() OR user_id = app.current_user_id());
CREATE POLICY p_user_sessions_update ON public.user_sessions
  FOR UPDATE TO construxa_app
  USING (app.is_auth_lookup() OR user_id = app.current_user_id())
  WITH CHECK (app.is_auth_lookup() OR user_id = app.current_user_id());

-- [12] refresh_tokens (PK: id, UNIQUE: token_hash) — split explicit policies (no DELETE)
ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_refresh_tokens_select ON public.refresh_tokens;
DROP POLICY IF EXISTS p_refresh_tokens_write ON public.refresh_tokens;
DROP POLICY IF EXISTS p_refresh_tokens_insert ON public.refresh_tokens;
DROP POLICY IF EXISTS p_refresh_tokens_update ON public.refresh_tokens;
CREATE POLICY p_refresh_tokens_select ON public.refresh_tokens
  FOR SELECT TO construxa_app
  USING (app.is_auth_lookup() OR user_id = app.current_user_id());
CREATE POLICY p_refresh_tokens_insert ON public.refresh_tokens
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_auth_lookup() OR user_id = app.current_user_id());
CREATE POLICY p_refresh_tokens_update ON public.refresh_tokens
  FOR UPDATE TO construxa_app
  USING (app.is_auth_lookup() OR user_id = app.current_user_id())
  WITH CHECK (app.is_auth_lookup() OR user_id = app.current_user_id());

-- [13] email_verification_tokens (PK: id, UNIQUE: token_hash) — split explicit policies
ALTER TABLE public.email_verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verification_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_email_verify_tokens_auth ON public.email_verification_tokens;
DROP POLICY IF EXISTS p_email_verify_tokens_select ON public.email_verification_tokens;
DROP POLICY IF EXISTS p_email_verify_tokens_insert ON public.email_verification_tokens;
DROP POLICY IF EXISTS p_email_verify_tokens_update ON public.email_verification_tokens;
CREATE POLICY p_email_verify_tokens_select ON public.email_verification_tokens
  FOR SELECT TO construxa_app
  USING (app.is_auth_lookup() OR user_id = app.current_user_id());
CREATE POLICY p_email_verify_tokens_insert ON public.email_verification_tokens
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_auth_lookup() OR user_id = app.current_user_id());
CREATE POLICY p_email_verify_tokens_update ON public.email_verification_tokens
  FOR UPDATE TO construxa_app
  USING (app.is_auth_lookup() OR user_id = app.current_user_id())
  WITH CHECK (app.is_auth_lookup() OR user_id = app.current_user_id());

-- [14] password_reset_tokens (PK: id, UNIQUE: token_hash) — strictly auth_lookup
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_password_reset_tokens_auth ON public.password_reset_tokens;
DROP POLICY IF EXISTS p_password_reset_tokens_select ON public.password_reset_tokens;
DROP POLICY IF EXISTS p_password_reset_tokens_insert ON public.password_reset_tokens;
DROP POLICY IF EXISTS p_password_reset_tokens_update ON public.password_reset_tokens;
CREATE POLICY p_password_reset_tokens_select ON public.password_reset_tokens
  FOR SELECT TO construxa_app
  USING (app.is_auth_lookup());
CREATE POLICY p_password_reset_tokens_insert ON public.password_reset_tokens
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_auth_lookup());
CREATE POLICY p_password_reset_tokens_update ON public.password_reset_tokens
  FOR UPDATE TO construxa_app
  USING (app.is_auth_lookup())
  WITH CHECK (app.is_auth_lookup());

-- [15] auth_action_tokens (PK: id, UNIQUE: token_hash) — supports employee invite activation
ALTER TABLE public.auth_action_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_action_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_auth_action_tokens_select ON public.auth_action_tokens;
DROP POLICY IF EXISTS p_auth_action_tokens_write ON public.auth_action_tokens;
DROP POLICY IF EXISTS p_auth_action_tokens_insert ON public.auth_action_tokens;
DROP POLICY IF EXISTS p_auth_action_tokens_update ON public.auth_action_tokens;
CREATE POLICY p_auth_action_tokens_select ON public.auth_action_tokens
  FOR SELECT TO construxa_app
  USING (
    app.is_auth_lookup()
    OR user_id = app.current_user_id()
    OR (purpose = 'account_activate' AND app.is_invited_company_user(user_id))
  );
CREATE POLICY p_auth_action_tokens_insert ON public.auth_action_tokens
  FOR INSERT TO construxa_app
  WITH CHECK (
    app.is_auth_lookup()
    OR (purpose = 'account_activate' AND app.is_invited_company_user(user_id))
  );
CREATE POLICY p_auth_action_tokens_update ON public.auth_action_tokens
  FOR UPDATE TO construxa_app
  USING (app.is_auth_lookup())
  WITH CHECK (app.is_auth_lookup());

-- [16] login_attempts (PK: id) — append-only
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_login_attempts_insert ON public.login_attempts;
DROP POLICY IF EXISTS p_login_attempts_select ON public.login_attempts;
CREATE POLICY p_login_attempts_insert ON public.login_attempts
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_auth_lookup());
CREATE POLICY p_login_attempts_select ON public.login_attempts
  FOR SELECT TO construxa_app
  USING (user_id IS NOT NULL AND user_id = app.current_user_id());

-- [17] user_security_events (PK: id) — append-only
ALTER TABLE public.user_security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_security_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_user_security_events_insert ON public.user_security_events;
DROP POLICY IF EXISTS p_user_security_events_select ON public.user_security_events;
CREATE POLICY p_user_security_events_insert ON public.user_security_events
  FOR INSERT TO construxa_app
  WITH CHECK (
    app.is_auth_lookup()
    OR (user_id = app.current_user_id() AND (company_id IS NULL OR app.is_company_member(company_id)))
  );
CREATE POLICY p_user_security_events_select ON public.user_security_events
  FOR SELECT TO construxa_app
  USING (
    user_id = app.current_user_id()
    OR (company_id IS NOT NULL AND app.is_company_member(company_id) AND app.has_company_permission(company_id, 'audit.view'))
  );

-- [18] user_preferences (PK: id, UNIQUE: user_id)
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_user_preferences_own ON public.user_preferences;
CREATE POLICY p_user_preferences_own ON public.user_preferences
  FOR ALL TO construxa_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id());

-- [19] company_members (PK: id, UNIQUE: (company_id, user_id))
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_members FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_company_members_select ON public.company_members;
DROP POLICY IF EXISTS p_company_members_insert ON public.company_members;
DROP POLICY IF EXISTS p_company_members_update ON public.company_members;
DROP POLICY IF EXISTS p_company_members_delete ON public.company_members;
CREATE POLICY p_company_members_select ON public.company_members
  FOR SELECT TO construxa_app
  USING (
    app.is_auth_lookup()
    OR user_id = app.current_user_id()
    OR app.is_company_member(company_id)
  );
CREATE POLICY p_company_members_insert ON public.company_members
  FOR INSERT TO construxa_app
  WITH CHECK (
    app.is_auth_lookup()
    OR (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage'))
  );
CREATE POLICY p_company_members_update ON public.company_members
  FOR UPDATE TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage'));
CREATE POLICY p_company_members_delete ON public.company_members
  FOR DELETE TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage'));

-- [20] company_invitations (PK: id, UNIQUE: token_hash) — split explicit policies
ALTER TABLE public.company_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invitations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_company_invitations_select ON public.company_invitations;
DROP POLICY IF EXISTS p_company_invitations_write ON public.company_invitations;
DROP POLICY IF EXISTS p_company_invitations_insert ON public.company_invitations;
DROP POLICY IF EXISTS p_company_invitations_update ON public.company_invitations;
DROP POLICY IF EXISTS p_company_invitations_delete ON public.company_invitations;
CREATE POLICY p_company_invitations_select ON public.company_invitations
  FOR SELECT TO construxa_app
  USING (app.is_auth_lookup() OR app.is_company_member(company_id));
CREATE POLICY p_company_invitations_insert ON public.company_invitations
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage'));
CREATE POLICY p_company_invitations_update ON public.company_invitations
  FOR UPDATE TO construxa_app
  USING (app.is_auth_lookup() OR (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage')))
  WITH CHECK (app.is_auth_lookup() OR (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage')));
CREATE POLICY p_company_invitations_delete ON public.company_invitations
  FOR DELETE TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'workforce.manage'));

-- [21] workspace_members (PK: id, UNIQUE: (workspace_id, user_id))
-- Includes cross-company workspace consistency check so workspace_id must belong to company_id.
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_workspace_members_select ON public.workspace_members;
DROP POLICY IF EXISTS p_workspace_members_write ON public.workspace_members;
CREATE POLICY p_workspace_members_select ON public.workspace_members
  FOR SELECT TO construxa_app
  USING (user_id = app.current_user_id() OR app.is_company_member(company_id));
CREATE POLICY p_workspace_members_write ON public.workspace_members
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.company'))
  WITH CHECK (
    app.is_company_member(company_id)
    AND app.has_company_permission(company_id, 'settings.company')
    AND EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = workspace_members.workspace_id
        AND w.company_id = workspace_members.company_id
    )
  );

-- [22] permissions (PK: key) — global read-only catalog
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_permissions_select ON public.permissions;
CREATE POLICY p_permissions_select ON public.permissions
  FOR SELECT TO construxa_app
  USING (app.auth_mode() IN ('tenant', 'user', 'auth_lookup'));

-- [23] roles (PK: id, nullable company_id)
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_roles_select ON public.roles;
DROP POLICY IF EXISTS p_roles_insert ON public.roles;
DROP POLICY IF EXISTS p_roles_update ON public.roles;
DROP POLICY IF EXISTS p_roles_delete ON public.roles;
CREATE POLICY p_roles_select ON public.roles
  FOR SELECT TO construxa_app
  USING (
    (company_id IS NULL AND app.auth_mode() IN ('tenant', 'user', 'auth_lookup'))
    OR (company_id IS NOT NULL AND app.is_company_member(company_id))
  );
CREATE POLICY p_roles_insert ON public.roles
  FOR INSERT TO construxa_app
  WITH CHECK (
    company_id IS NOT NULL
    AND is_custom = true
    AND app.is_company_member(company_id)
    AND app.has_company_permission(company_id, 'settings.roles')
  );
CREATE POLICY p_roles_update ON public.roles
  FOR UPDATE TO construxa_app
  USING (
    company_id IS NOT NULL
    AND is_custom = true
    AND app.is_company_member(company_id)
    AND app.has_company_permission(company_id, 'settings.roles')
  )
  WITH CHECK (
    company_id IS NOT NULL
    AND is_custom = true
    AND app.is_company_member(company_id)
    AND app.has_company_permission(company_id, 'settings.roles')
  );
CREATE POLICY p_roles_delete ON public.roles
  FOR DELETE TO construxa_app
  USING (
    company_id IS NOT NULL
    AND is_custom = true
    AND app.is_company_member(company_id)
    AND app.has_company_permission(company_id, 'settings.roles')
  );

-- [24] role_permissions (PK: (role_id, permission_key))
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_role_permissions_select ON public.role_permissions;
DROP POLICY IF EXISTS p_role_permissions_write ON public.role_permissions;
CREATE POLICY p_role_permissions_select ON public.role_permissions
  FOR SELECT TO construxa_app
  USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND (
          (r.company_id IS NULL AND app.auth_mode() IN ('tenant', 'user', 'auth_lookup'))
          OR (r.company_id IS NOT NULL AND app.is_company_member(r.company_id))
        )
    )
  );
CREATE POLICY p_role_permissions_write ON public.role_permissions
  FOR ALL TO construxa_app
  USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND r.company_id IS NOT NULL
        AND r.is_custom = true
        AND app.is_company_member(r.company_id)
        AND app.has_company_permission(r.company_id, 'settings.roles')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND r.company_id IS NOT NULL
        AND r.is_custom = true
        AND app.is_company_member(r.company_id)
        AND app.has_company_permission(r.company_id, 'settings.roles')
    )
  );

-- [25] company_roles (PK: id, UNIQUE: (company_id, role_id))
ALTER TABLE public.company_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_company_roles_select ON public.company_roles;
DROP POLICY IF EXISTS p_company_roles_write ON public.company_roles;
CREATE POLICY p_company_roles_select ON public.company_roles
  FOR SELECT TO construxa_app
  USING (app.is_company_member(company_id));
CREATE POLICY p_company_roles_write ON public.company_roles
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'));

-- [26] custom_roles (PK: id, UNIQUE: role_ref_id)
ALTER TABLE public.custom_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_custom_roles_select ON public.custom_roles;
DROP POLICY IF EXISTS p_custom_roles_write ON public.custom_roles;
CREATE POLICY p_custom_roles_select ON public.custom_roles
  FOR SELECT TO construxa_app
  USING (app.is_company_member(company_id));
CREATE POLICY p_custom_roles_write ON public.custom_roles
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'));

-- [27] custom_role_permissions (PK: (custom_role_id, permission_key))
ALTER TABLE public.custom_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_role_permissions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_custom_role_perms_select ON public.custom_role_permissions;
DROP POLICY IF EXISTS p_custom_role_perms_write ON public.custom_role_permissions;
CREATE POLICY p_custom_role_perms_select ON public.custom_role_permissions
  FOR SELECT TO construxa_app
  USING (
    EXISTS (
      SELECT 1 FROM public.custom_roles cr
      WHERE cr.id = custom_role_permissions.custom_role_id
        AND app.is_company_member(cr.company_id)
    )
  );
CREATE POLICY p_custom_role_perms_write ON public.custom_role_permissions
  FOR ALL TO construxa_app
  USING (
    EXISTS (
      SELECT 1 FROM public.custom_roles cr
      WHERE cr.id = custom_role_permissions.custom_role_id
        AND app.is_company_member(cr.company_id)
        AND app.has_company_permission(cr.company_id, 'settings.roles')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.custom_roles cr
      WHERE cr.id = custom_role_permissions.custom_role_id
        AND app.is_company_member(cr.company_id)
        AND app.has_company_permission(cr.company_id, 'settings.roles')
    )
  );

-- [28] user_roles (After Section 7 additive migration: PK id, UNIQUE NULLS NOT DISTINCT (user_id, role_id, company_id))
-- Split into explicit SELECT/INSERT/UPDATE/DELETE; supports multi-company, multi-role,
-- private engineers/suppliers (company_id IS NULL), and workforce.manage employee invites.
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_user_roles_select ON public.user_roles;
DROP POLICY IF EXISTS p_user_roles_write ON public.user_roles;
DROP POLICY IF EXISTS p_user_roles_insert ON public.user_roles;
DROP POLICY IF EXISTS p_user_roles_update ON public.user_roles;
DROP POLICY IF EXISTS p_user_roles_delete ON public.user_roles;
CREATE POLICY p_user_roles_select ON public.user_roles
  FOR SELECT TO construxa_app
  USING (
    app.is_auth_lookup()
    OR (user_id = app.current_user_id() AND company_id IS NOT DISTINCT FROM app.current_company_id())
    OR (company_id IS NOT NULL AND app.is_company_member(company_id))
  );
CREATE POLICY p_user_roles_insert ON public.user_roles
  FOR INSERT TO construxa_app
  WITH CHECK (
    app.is_auth_lookup()
    OR (
      company_id IS NOT NULL
      AND app.is_company_member(company_id)
      AND (
        app.has_company_permission(company_id, 'settings.roles')
        OR app.is_invited_company_user(user_id)
      )
    )
  );
CREATE POLICY p_user_roles_update ON public.user_roles
  FOR UPDATE TO construxa_app
  USING (
    company_id IS NOT NULL
    AND app.is_company_member(company_id)
    AND app.has_company_permission(company_id, 'settings.roles')
  )
  WITH CHECK (
    company_id IS NOT NULL
    AND app.is_company_member(company_id)
    AND app.has_company_permission(company_id, 'settings.roles')
  );
CREATE POLICY p_user_roles_delete ON public.user_roles
  FOR DELETE TO construxa_app
  USING (
    app.is_auth_lookup()
    OR (
      company_id IS NOT NULL
      AND app.is_company_member(company_id)
      AND (
        app.has_company_permission(company_id, 'settings.roles')
        OR app.is_invited_company_user(user_id)
      )
    )
  );

-- [29] user_permission_overrides (PK: id, UNIQUE: (company_id, user_id, permission_key))
ALTER TABLE public.user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permission_overrides FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_user_perm_overrides_select ON public.user_permission_overrides;
DROP POLICY IF EXISTS p_user_perm_overrides_write ON public.user_permission_overrides;
CREATE POLICY p_user_perm_overrides_select ON public.user_permission_overrides
  FOR SELECT TO construxa_app
  USING (
    (user_id = app.current_user_id() AND app.is_company_member(company_id))
    OR (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'))
  );
CREATE POLICY p_user_perm_overrides_write ON public.user_permission_overrides
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'));

-- [30] position_templates (PK: id) — global read-only catalog
ALTER TABLE public.position_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.position_templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_position_templates_select ON public.position_templates;
CREATE POLICY p_position_templates_select ON public.position_templates
  FOR SELECT TO construxa_app
  USING (app.auth_mode() IN ('tenant', 'user'));

-- [31] custom_positions (PK: id, FK: company_id)
ALTER TABLE public.custom_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_positions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_custom_positions_select ON public.custom_positions;
DROP POLICY IF EXISTS p_custom_positions_write ON public.custom_positions;
CREATE POLICY p_custom_positions_select ON public.custom_positions
  FOR SELECT TO construxa_app
  USING (app.is_company_member(company_id));
CREATE POLICY p_custom_positions_write ON public.custom_positions
  FOR ALL TO construxa_app
  USING (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'))
  WITH CHECK (app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'));

-- [32] role_dashboard_configurations (PK: id, UNIQUE: (company_id, role_id))
ALTER TABLE public.role_dashboard_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_dashboard_configurations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_role_dash_configs_select ON public.role_dashboard_configurations;
DROP POLICY IF EXISTS p_role_dash_configs_write ON public.role_dashboard_configurations;
CREATE POLICY p_role_dash_configs_select ON public.role_dashboard_configurations
  FOR SELECT TO construxa_app
  USING (
    (company_id IS NULL AND app.auth_mode() IN ('tenant', 'user'))
    OR (company_id IS NOT NULL AND app.is_company_member(company_id))
  );
CREATE POLICY p_role_dash_configs_write ON public.role_dashboard_configurations
  FOR ALL TO construxa_app
  USING (company_id IS NOT NULL AND app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'))
  WITH CHECK (company_id IS NOT NULL AND app.is_company_member(company_id) AND app.has_company_permission(company_id, 'settings.roles'));

-- [33] leads (PK: id) — strictly INSERT-only (NO SELECT/UPDATE/DELETE grant or policy)
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_leads_insert ON public.leads;
CREATE POLICY p_leads_insert ON public.leads
  FOR INSERT TO construxa_app
  WITH CHECK (app.is_public_lead());

-- -----------------------------------------------------------------------------
-- 7. REQUIRED ADDITIVE SCHEMA MIGRATION (PostgreSQL 17.6.1)
-- -----------------------------------------------------------------------------
-- Apply BEFORE deploying the updated server/repositories/postgres/authAndOrg.ts
-- (whose assignRoles uses `ON CONFLICT (user_id, role_id, company_id) DO NOTHING`).
--
-- A. Multi-company user_roles PK fix:
--    Replaces PRIMARY KEY (user_id, role_id) with surrogate UUID PK +
--    UNIQUE NULLS NOT DISTINCT (user_id, role_id, company_id) so one user can
--    hold the same built-in role in multiple companies AND duplicate NULL
--    company_id assignments remain prevented for private engineers/suppliers.
--
--    Run as postgres / table owner during maintenance window (after backup):
--
--    DO $$
--    BEGIN
--      IF NOT EXISTS (
--        SELECT 1 FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'user_roles' AND column_name = 'id'
--      ) THEN
--        ALTER TABLE public.user_roles ADD COLUMN id uuid DEFAULT gen_random_uuid();
--        UPDATE public.user_roles SET id = gen_random_uuid() WHERE id IS NULL;
--        ALTER TABLE public.user_roles ALTER COLUMN id SET NOT NULL;
--      END IF;
--
--      IF EXISTS (
--        SELECT 1 FROM pg_constraint
--        WHERE conrelid = 'public.user_roles'::regclass
--          AND conname = 'user_roles_pkey'
--          AND pg_get_constraintdef(oid) = 'PRIMARY KEY (user_id, role_id)'
--      ) THEN
--        ALTER TABLE public.user_roles DROP CONSTRAINT user_roles_pkey;
--        ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);
--      END IF;
--
--      IF NOT EXISTS (
--        SELECT 1 FROM pg_constraint
--        WHERE conrelid = 'public.user_roles'::regclass
--          AND conname = 'uq_user_roles_user_role_company'
--      ) THEN
--        ALTER TABLE public.user_roles
--          ADD CONSTRAINT uq_user_roles_user_role_company
--          UNIQUE NULLS NOT DISTINCT (user_id, role_id, company_id);
--      END IF;
--    END
--    $$;
--
--    (PG 14 compatibility note: if ever targeting PG 14, replace NULLS NOT DISTINCT
--     with a COALESCE expression unique index and update authAndOrg.ts ON CONFLICT
--     to repeat the exact COALESCE expression.)
--
-- B. Recommended integrity note for role_dashboard_configurations:
--    Current UNIQUE (company_id, role_id) allows duplicate global rows where
--    company_id IS NULL. Consider replacing with:
--      UNIQUE NULLS NOT DISTINCT (company_id, role_id)
--
-- -----------------------------------------------------------------------------
-- 8. SUPABASE DEPLOYMENT ORDER & MIGRATION 002–005 RLS CHECKLIST
-- -----------------------------------------------------------------------------
-- Exact rollout order for Supabase project wokhztwuymgglatcubbg:
--   1. Take a database backup / snapshot in Supabase.
--   2. Apply Section 7A (user_roles additive migration) on port 5432 as postgres.
--   3. Apply Sections 1–6 of this blueprint on port 5432 as postgres (after
--      replacing the two role password placeholders out-of-band).
--   4. Deploy the updated backend code (authAndOrg.ts + platformAndAi.ts + pool.ts).
--   5. Point runtime DATABASE_URL to Supavisor Transaction Pooler (port 6543,
--      user construxa_app, ?sslmode=require). Keep MIGRATION_DATABASE_URL on
--      direct port 5432 (construxa_migrator) strictly in CI / CLI tools.
--   6. Set DB_ENFORCE_RLS_ROLE=true (default in NODE_ENV=production). Never set
--      DB_ALLOW_PRIVILEGED_ROLE=true in production.
--   7. Before running Migrations 002–005 modules against production, apply
--      ENABLE + FORCE ROW LEVEL SECURITY to all Migration 002–004 tables,
--      specifically including:
--        - audit_logs (INSERT allowed in tenant/user/auth_lookup/public_lead;
--          SELECT strictly company member with audit.view; zero UPDATE/DELETE;
--          backend audit.record already uses client UUID with NO RETURNING *)
--        - payment_transactions, inventory_transactions, approval_actions
--          (append-only via prevent_row_mutation() + REVOKE UPDATE, DELETE)
--        - suppliers, supplier_contacts, supplier_products (owner_user_id scoped)
--        - professional_profiles & engineering_estimates (user_id scoped)
--        - engineer_invitations (engineer_user_id or inviting company_id scoped)
-- =============================================================================
