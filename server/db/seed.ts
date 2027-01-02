/**
 * CONSTRUXA — Idempotent Reference-Only Database Seeder
 *
 * Strictly seeds ONLY structural platform reference data:
 *   - RBAC permissions, 11 built-in roles, role_permissions, position_templates
 *   - Subscription plans, features, and usage limits (no fake subscriptions)
 *   - Payment provider registry entries (disabled until configured)
 *   - CONSTRUXA Central AI agent, capability modules, and default model config
 *   - Construction material units & standard reference categories
 *
 * NEVER inserts fake companies, users, employees, projects, invoices, or prices.
 *
 * Usage:
 *   npm run db:seed
 */

import 'dotenv/config';
import type pg from 'pg';
import { BUILT_IN_ROLES } from '../../src/config/roles';
import { createMaintenancePostgresPool } from './pool';

const REFERENCE_MATERIAL_UNITS: Array<{ code: string; label: string; dimension: string }> = [
  { code: 'pcs', label: 'Pieces', dimension: 'count' },
  { code: 'bag', label: 'Bags', dimension: 'mass_pack' },
  { code: 'kg', label: 'Kilograms', dimension: 'mass' },
  { code: 't', label: 'Metric Tons', dimension: 'mass' },
  { code: 'm', label: 'Linear Meters', dimension: 'length' },
  { code: 'm2', label: 'Square Meters', dimension: 'area' },
  { code: 'm3', label: 'Cubic Meters', dimension: 'volume' },
  { code: 'l', label: 'Liters', dimension: 'volume' },
  { code: 'box', label: 'Boxes', dimension: 'pack' },
  { code: 'roll', label: 'Rolls', dimension: 'pack' },
  { code: 'set', label: 'Sets', dimension: 'count' },
  { code: 'hr', label: 'Hours', dimension: 'time' },
  { code: 'day', label: 'Days', dimension: 'time' },
];

const REFERENCE_MATERIAL_CATEGORIES = [
  { code: 'cement_concrete', name: 'Cement & Concrete', description: 'Portland cement, admixtures, ready-mix concrete' },
  { code: 'steel_rebar', name: 'Steel & Reinforcement', description: 'Rebar, structural steel, mesh, tie wire' },
  { code: 'aggregates', name: 'Aggregates & Masonry', description: 'Sand, gravel, crushed stone, blocks, bricks' },
  { code: 'timber', name: 'Timber & Formwork', description: 'Plywood, softwood, formwork props, scaffolding' },
  { code: 'plumbing_mep', name: 'Plumbing & MEP', description: 'Pipes, conduits, cabling, valves, fixtures' },
  { code: 'finishes', name: 'Finishes & Paints', description: 'Tiles, paint, plaster, ceilings, waterproofing' },
  { code: 'safety_ppe', name: 'Safety & PPE', description: 'Helmets, vests, harnesses, signage' },
];

const REFERENCE_SUPPLIER_CATEGORIES = [
  { code: 'cement_concrete', name: 'Cement & Ready-Mix' },
  { code: 'steel_metals', name: 'Steel & Metals' },
  { code: 'aggregates_masonry', name: 'Aggregates & Masonry' },
  { code: 'electrical_plumbing', name: 'Electrical & Plumbing' },
  { code: 'equipment_rental', name: 'Plant & Equipment Rental' },
  { code: 'finishing_materials', name: 'Finishing Materials' },
  { code: 'safety_equipment', name: 'Safety Equipment' },
];

const REFERENCE_EXPENSE_CATEGORIES = [
  { code: 'materials', name: 'Materials' },
  { code: 'labor', name: 'Labor' },
  { code: 'equipment', name: 'Equipment' },
  { code: 'subcontractor', name: 'Subcontractor' },
  { code: 'permits', name: 'Permits' },
  { code: 'transport', name: 'Transport' },
  { code: 'site_ops', name: 'Site Ops' },
];

const REFERENCE_DOCUMENT_CATEGORIES = [
  { code: 'contracts', name: 'Contracts' },
  { code: 'drawings', name: 'Drawings' },
  { code: 'technical_specs', name: 'Technical Specifications' },
  { code: 'invoices', name: 'Invoices' },
  { code: 'purchase_orders', name: 'Purchase Orders' },
  { code: 'receipts', name: 'Receipts' },
  { code: 'site_reports', name: 'Site Reports' },
  { code: 'employee_docs', name: 'Employee Documents' },
  { code: 'project_docs', name: 'Project Documents' },
  { code: 'supplier_docs', name: 'Supplier Documents' },
  { code: 'financial_reports', name: 'Financial Reports' },
  { code: 'boq_valuations', name: 'BOQ & Valuations' },
];

const AI_MODULES = [
  { module_key: 'overview', name: 'Executive Intelligence', description: 'Cross-project summaries and risk briefings', required_permission: 'overview.view' },
  { module_key: 'projects', name: 'Project Operations', description: 'Milestone tracking, delays, and schedule analysis', required_permission: 'projects.view' },
  { module_key: 'finance', name: 'Financial Control', description: 'Budget variance, expense review, and cash-flow diagnostics', required_permission: 'finance.view' },
  { module_key: 'procurement', name: 'Procurement & RFQ', description: 'Supplier quote comparison and material demand planning', required_permission: 'procurement.view' },
  { module_key: 'inventory', name: 'Materials & Inventory', description: 'Reorder alerts, stock anomalies, and consumption tracking', required_permission: 'materials.manage_stock' },
  { module_key: 'workforce', name: 'Workforce & HR', description: 'Staffing allocation, attendance, and leave analytics', required_permission: 'workforce.view' },
  { module_key: 'site_ops', name: 'Site Operations & Safety', description: 'Daily site report synthesis and safety issue detection', required_permission: 'site_reports.view' },
  { module_key: 'qs', name: 'Quantity Surveying & BOQ', description: 'BOQ reconciliation, rate analysis, and variation checks', required_permission: 'qs.view' },
  { module_key: 'documents', name: 'Document Analysis', description: 'Drawing, contract, and specification structured extraction', required_permission: 'documents.view' },
  { module_key: 'approvals', name: 'Approval Preparation', description: 'Evidence checks and approval-gated action proposals', required_permission: 'approvals.view' },
  { module_key: 'risk', name: 'Risk & Compliance', description: 'Schedule, cost, and safety risk detection', required_permission: 'risk.view' },
  { module_key: 'communication', name: 'Communication Summaries', description: 'Thread summarization and action item extraction', required_permission: 'communication.view' },
];

const SUBSCRIPTION_PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    description: 'Essential construction project tracking for small contractors and teams.',
    monthly_price: 49.00,
    annual_price: 470.00,
    seats_limit: 10,
    projects_limit: 5,
    storage_limit_gb: 25,
    sort_order: 1,
  },
  {
    id: 'growth',
    name: 'Growth',
    description: 'Multi-project control with finance, procurement, inventory, QS, and AI insights.',
    monthly_price: 149.00,
    annual_price: 1430.00,
    seats_limit: 50,
    projects_limit: 25,
    storage_limit_gb: 200,
    sort_order: 2,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'Full multi-branch platform with custom roles, audit controls, and dedicated support.',
    monthly_price: 399.00,
    annual_price: 3830.00,
    seats_limit: 500,
    projects_limit: 250,
    storage_limit_gb: 1000,
    sort_order: 3,
  },
];

const SENSITIVE_PERMISSIONS = new Set([
  'finance.approve',
  'finance.payments',
  'finance.payroll',
  'procurement.approve_po',
  'hr.payroll',
  'settings.company',
  'settings.roles',
  'subscription.manage',
  'audit.view',
]);

export async function runSeed(pool: pg.Pool): Promise<{
  permissions: number;
  roles: number;
  plans: number;
  aiModules: number;
  units: number;
}> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Permissions catalog (derived strictly from BUILT_IN_ROLES)
    const permissionKeys = new Set<string>();
    for (const role of BUILT_IN_ROLES) {
      for (const perm of role.permissions) permissionKeys.add(perm);
    }
    for (const key of permissionKeys) {
      const moduleId = key.split('.')[0] ?? 'overview';
      await client.query(
        `INSERT INTO permissions (key, module_id, description, is_sensitive)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE
           SET module_id = EXCLUDED.module_id,
               is_sensitive = EXCLUDED.is_sensitive`,
        [key, moduleId, `CONSTRUXA permission: ${key}`, SENSITIVE_PERMISSIONS.has(key)]
      );
    }

    // 2. Built-in roles + role_permissions + position_templates
    for (const role of BUILT_IN_ROLES) {
      await client.query(
        `INSERT INTO roles (id, company_id, name, description, is_custom, department, project_scope, modules, permissions)
         VALUES ($1, NULL, $2, $3, false, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE
           SET name = EXCLUDED.name,
               description = EXCLUDED.description,
               department = EXCLUDED.department,
               project_scope = EXCLUDED.project_scope,
               modules = EXCLUDED.modules,
               permissions = EXCLUDED.permissions`,
        [role.id, role.name, role.description, role.department ?? null, role.projectScope, role.modules, role.permissions]
      );

      for (const perm of role.permissions) {
        await client.query(
          `INSERT INTO role_permissions (role_id, permission_key)
           VALUES ($1, $2)
           ON CONFLICT (role_id, permission_key) DO NOTHING`,
          [role.id, perm]
        );
      }

      await client.query(
        `INSERT INTO position_templates (id, title, department, description, default_role_id, default_responsibilities)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE
           SET title = EXCLUDED.title,
               department = EXCLUDED.department,
               description = EXCLUDED.description`,
        [role.id, role.name, role.department ?? '', role.description, role.id, role.modules]
      );
    }

    // 3. Reference material units & categories
    for (const u of REFERENCE_MATERIAL_UNITS) {
      await client.query(
        `INSERT INTO material_units (code, label, dimension)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label, dimension = EXCLUDED.dimension`,
        [u.code, u.label, u.dimension]
      );
    }
    for (const c of REFERENCE_MATERIAL_CATEGORIES) {
      await client.query(
        `INSERT INTO material_categories (code, name, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`,
        [c.code, c.name, c.description]
      );
    }
    for (const s of REFERENCE_SUPPLIER_CATEGORIES) {
      await client.query(
        `INSERT INTO supplier_categories (code, name)
         VALUES ($1, $2)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name`,
        [s.code, s.name]
      );
    }
    for (const b of REFERENCE_EXPENSE_CATEGORIES) {
      const existing = await client.query(
        `SELECT 1 FROM budget_categories WHERE company_id IS NULL AND code = $1`,
        [b.code]
      );
      if ((existing.rowCount ?? 0) === 0) {
        await client.query(
          `INSERT INTO budget_categories (company_id, code, name, description) VALUES (NULL, $1, $2, $3)`,
          [b.code, b.name, `Standard budget category: ${b.name}`]
        );
      }
      const existingExp = await client.query(
        `SELECT 1 FROM expense_categories WHERE company_id IS NULL AND code = $1`,
        [b.code]
      );
      if ((existingExp.rowCount ?? 0) === 0) {
        await client.query(
          `INSERT INTO expense_categories (company_id, code, name) VALUES (NULL, $1, $2)`,
          [b.code, b.name]
        );
      }
    }
    for (const d of REFERENCE_DOCUMENT_CATEGORIES) {
      const existing = await client.query(
        `SELECT 1 FROM document_categories WHERE company_id IS NULL AND code = $1`,
        [d.code]
      );
      if ((existing.rowCount ?? 0) === 0) {
        await client.query(
          `INSERT INTO document_categories (company_id, code, name, description) VALUES (NULL, $1, $2, $3)`,
          [d.code, d.name, `Standard document category: ${d.name}`]
        );
      }
    }

    // 4. Subscription plans & usage limits (no fake customer subscriptions)
    for (const plan of SUBSCRIPTION_PLANS) {
      await client.query(
        `INSERT INTO subscription_plans
           (id, name, description, monthly_price, annual_price, currency, seats_limit, projects_limit, storage_limit_gb, is_active, sort_order)
         VALUES ($1,$2,$3,$4,$5,'USD',$6,$7,$8,true,$9)
         ON CONFLICT (id) DO UPDATE
           SET name = EXCLUDED.name,
               description = EXCLUDED.description,
               monthly_price = EXCLUDED.monthly_price,
               annual_price = EXCLUDED.annual_price,
               seats_limit = EXCLUDED.seats_limit,
               projects_limit = EXCLUDED.projects_limit,
               storage_limit_gb = EXCLUDED.storage_limit_gb,
               sort_order = EXCLUDED.sort_order`,
        [
          plan.id,
          plan.name,
          plan.description,
          plan.monthly_price,
          plan.annual_price,
          plan.seats_limit,
          plan.projects_limit,
          plan.storage_limit_gb,
          plan.sort_order,
        ]
      );

      for (const [metricKey, val] of [
        ['seats', plan.seats_limit],
        ['projects', plan.projects_limit],
        ['storage_gb', plan.storage_limit_gb],
      ] as const) {
        await client.query(
          `INSERT INTO usage_limits (plan_id, metric_key, limit_value)
           VALUES ($1, $2, $3)
           ON CONFLICT (plan_id, metric_key) DO UPDATE SET limit_value = EXCLUDED.limit_value`,
          [plan.id, metricKey, val]
        );
      }

      const features = [
        ['rbac', 'Role-Based Access Control', plan.id === 'starter' ? 'Built-in roles' : 'Custom roles'],
        ['ai_agent', 'CONSTRUXA Central AI', plan.id === 'starter' ? 'Standard' : 'Full suite'],
        ['audit_trail', 'Append-only Audit Log', 'Included'],
      ];
      for (const [key, label, limitVal] of features) {
        await client.query(
          `INSERT INTO subscription_features (plan_id, feature_key, feature_label, limit_value)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (plan_id, feature_key) DO UPDATE
             SET feature_label = EXCLUDED.feature_label,
                 limit_value = EXCLUDED.limit_value`,
          [plan.id, key, label, limitVal]
        );
      }
    }

    // 5. Payment providers (disabled until real provider credentials are added)
    await client.query(
      `INSERT INTO payment_providers (id, display_name, is_enabled, supported_currencies, config_public)
       VALUES ('manual_invoice', 'Manual Invoice / Bank Transfer', true, ARRAY['USD','EUR','RWF'], '{}'::jsonb),
              ('stripe', 'Stripe Billing', false, ARRAY['USD','EUR','GBP'], '{}'::jsonb)
       ON CONFLICT (id) DO NOTHING`
    );

    // 6. CONSTRUXA Central AI Agent + modules + default model config (no secrets)
    await client.query(
      `INSERT INTO ai_agents (id, name, description, is_active, policy_version, configuration)
       VALUES (
         'construxa_central_agent',
         'CONSTRUXA Central AI Agent',
         'Policy-gated construction intelligence agent with read-only tools and approval-gated proposals.',
         true,
         '1.0',
         '{"requireHumanApprovalForMutations":true,"allowFabricatedDbData":false}'::jsonb
       )
       ON CONFLICT (id) DO UPDATE
         SET name = EXCLUDED.name,
             description = EXCLUDED.description,
             policy_version = EXCLUDED.policy_version`
    );

    for (const mod of AI_MODULES) {
      await client.query(
        `INSERT INTO ai_agent_modules (id, agent_id, module_key, name, description, required_permission, is_enabled)
         VALUES ($1, 'construxa_central_agent', $2, $3, $4, $5, true)
         ON CONFLICT (id) DO UPDATE
           SET name = EXCLUDED.name,
               description = EXCLUDED.description,
               required_permission = EXCLUDED.required_permission`,
        [`mod_${mod.module_key}`, mod.module_key, mod.name, mod.description, mod.required_permission]
      );
    }

    await client.query(
      `INSERT INTO ai_model_configurations (id, provider, model_identifier, purpose, timeout_ms, is_default, is_active)
       VALUES ('gemini_default', 'gemini', 'gemini-3.5-flash-lite', 'general', 30000, true, true)
       ON CONFLICT (id) DO UPDATE
         SET model_identifier = EXCLUDED.model_identifier,
             timeout_ms = EXCLUDED.timeout_ms`
    );

    await client.query('COMMIT');
    return {
      permissions: permissionKeys.size,
      roles: BUILT_IN_ROLES.length,
      plans: SUBSCRIPTION_PLANS.length,
      aiModules: AI_MODULES.length,
      units: REFERENCE_MATERIAL_UNITS.length,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isDirectRun = process.argv[1]?.includes('seed.ts') || process.argv[1]?.includes('seed.js');
if (isDirectRun) {
  (async () => {
    const pool = createMaintenancePostgresPool();
    if (!pool) {
      console.error('ERROR: MIGRATION_DATABASE_URL or DATABASE_URL is not configured. Aborting seed.');
      process.exit(1);
    }
    try {
      const summary = await runSeed(pool);
      console.log('SEED_COMPLETE:', JSON.stringify(summary));
    } finally {
      await pool.end();
    }
  })().catch((err) => {
    console.error('SEED_FAILED:', (err as { code?: string }).code ?? err.message);
    process.exit(1);
  });
}
