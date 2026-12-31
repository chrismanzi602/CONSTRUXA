import React from 'react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitBranch,
  GraduationCap,
  HardHat,
  Layers,
  LayoutDashboard,
  Mail,
  MessageSquare,
  Package,
  PackageCheck,
  PackageMinus,
  Receipt,
  Repeat,
  Ruler,
  Scale,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Store,
  TrendingUp,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
  Wrench,
} from 'lucide-react';
import { RoleDefinition } from '../types/construxa';

export interface SidebarItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPaths?: string[];
}

/**
 * AUTHORITATIVE EXACT ROLE SIDEBARS — MANDATORY 10-ITEM SPECIFICATION
 * Matches Priority Two of the Master Implementation Directive verbatim.
 */
export const ROLE_SIDEBARS: Record<string, SidebarItem[]> = {
  // 1. CEO / Managing Director
  ceo: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'Projects', to: '/app/projects', icon: Building2 },
    { label: 'Tasks', to: '/app/tasks', icon: CheckSquare },
    { label: 'Finance', to: '/app/finance', icon: Wallet },
    { label: 'Operations', to: '/app/site-operations', icon: HardHat },
    { label: 'People', to: '/app/workforce', icon: Users },
    { label: 'Procurement', to: '/app/procurement', icon: ShoppingCart },
    { label: 'Inventory', to: '/app/storekeeper', icon: Warehouse },
    { label: 'Reports', to: '/app/reports', icon: BarChart3 },
    { label: 'Risk & Compliance', to: '/app/risk-compliance', icon: ShieldAlert },
    { label: 'Settings', to: '/app/settings', icon: Settings },
  ],

  // 2. Project Manager
  project_manager: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'My Projects', to: '/app/projects', icon: Building2 },
    { label: 'Planning & Scheduling', to: '/app/projects', icon: CalendarClock },
    { label: 'Tasks & Activities', to: '/app/tasks', icon: CheckSquare },
    { label: 'Resources', to: '/app/materials', icon: Wrench },
    { label: 'Team & Workforce', to: '/app/workforce', icon: Users },
    { label: 'Budget & Costs', to: '/app/finance?tab=budgets', icon: Wallet },
    { label: 'Documents', to: '/app/documents', icon: FolderOpen },
    { label: 'Reports', to: '/app/reports', icon: BarChart3 },
    { label: 'Profile & Security', to: '/app/profile', icon: Settings },
  ],

  // 3. Procurement Officer
  procurement_officer: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'Suppliers', to: '/app/procurement?tab=suppliers', icon: Store },
    { label: 'Requisitions', to: '/app/procurement?tab=requests', icon: ClipboardList },
    { label: 'Quotations', to: '/app/procurement?tab=quotes', icon: FileCheck2 },
    { label: 'Purchase Orders', to: '/app/procurement?tab=pos', icon: ShoppingCart },
    { label: 'Materials', to: '/app/procurement?tab=materials', icon: Package },
    { label: 'Deliveries', to: '/app/procurement?tab=deliveries', icon: Truck },
    { label: 'Documents', to: '/app/documents', icon: FolderOpen },
    { label: 'Reports', to: '/app/reports', icon: BarChart3 },
    { label: 'Profile & Security', to: '/app/profile', icon: Settings },
  ],

  // 4. Site Manager
  site_manager: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'Site Activities', to: '/app/site-operations?tab=activities', icon: Activity },
    { label: 'Progress Tracking', to: '/app/site-operations?tab=progress', icon: TrendingUp },
    { label: 'Workforce', to: '/app/workforce', icon: Users },
    { label: 'Materials', to: '/app/storekeeper?tab=requests', icon: Package },
    { label: 'Equipment', to: '/app/equipment', icon: Wrench },
    { label: 'Inspections & Safety', to: '/app/site-operations?tab=safety', icon: ShieldAlert },
    { label: 'Issues & Instructions', to: '/app/site-operations?tab=issues', icon: AlertTriangle },
    { label: 'Reports', to: '/app/site-operations?tab=reports', icon: FileText },
    { label: 'Profile & Security', to: '/app/profile', icon: Settings },
  ],

  // 5. Finance Manager
  finance_manager: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'Budgets', to: '/app/finance?tab=budgets', icon: Layers },
    { label: 'Expenses', to: '/app/finance?tab=expenses', icon: Receipt },
    { label: 'Payments', to: '/app/finance?tab=payments', icon: Banknote },
    { label: 'Receivables', to: '/app/finance?tab=receivables', icon: TrendingUp },
    { label: 'Cash Flow', to: '/app/finance?tab=overview', icon: Activity },
    { label: 'Accounts', to: '/app/finance?tab=accounts', icon: Building2 },
    { label: 'Payroll', to: '/app/finance?tab=payroll', icon: Users },
    { label: 'Financial Reports', to: '/app/reports', icon: BarChart3 },
    { label: 'Profile & Security', to: '/app/profile', icon: Settings },
  ],

  // 6. HR Manager
  hr_manager: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'Employees', to: '/app/workforce?tab=directory', icon: Users },
    { label: 'Recruitment', to: '/app/workforce?tab=recruitment', icon: UserPlus },
    { label: 'Attendance', to: '/app/workforce?tab=attendance', icon: Clock },
    { label: 'Leave Management', to: '/app/workforce?tab=leave', icon: CalendarClock },
    { label: 'Departments & Roles', to: '/app/workforce?tab=departments', icon: GitBranch },
    { label: 'Payroll Management', to: '/app/workforce?tab=payroll', icon: Banknote },
    { label: 'Performance', to: '/app/workforce?tab=performance', icon: UserCheck },
    { label: 'Training & Documents', to: '/app/workforce?tab=training', icon: GraduationCap },
    { label: 'Profile & Security', to: '/app/profile', icon: Settings },
  ],

  // 7. Quantity Surveyor
  quantity_surveyor: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'Projects', to: '/app/projects', icon: Building2 },
    { label: 'BOQ Management', to: '/app/quantity-surveying?tab=boq', icon: FileSpreadsheet },
    { label: 'Measurements', to: '/app/quantity-surveying?tab=measurements', icon: Ruler },
    { label: 'Estimation', to: '/app/quantity-surveying?tab=estimation', icon: Calculator },
    { label: 'Rate Analysis', to: '/app/quantity-surveying?tab=rates', icon: Scale },
    { label: 'Cost Control', to: '/app/quantity-surveying?tab=cost-control', icon: Wallet },
    { label: 'Valuations', to: '/app/quantity-surveying?tab=valuations', icon: ClipboardCheck },
    { label: 'Variations', to: '/app/quantity-surveying?tab=variations', icon: GitBranch },
    { label: 'Reports & Documents', to: '/app/documents', icon: FolderOpen },
  ],

  // 8. Storekeeper
  storekeeper: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'Inventory', to: '/app/storekeeper?tab=inventory', icon: Warehouse },
    { label: 'Material Receipts', to: '/app/storekeeper?tab=receipts', icon: PackageCheck },
    { label: 'Material Issues', to: '/app/storekeeper?tab=issues', icon: PackageMinus },
    { label: 'Stock Transfers', to: '/app/storekeeper?tab=transfers', icon: Repeat },
    { label: 'Stock Requests', to: '/app/storekeeper?tab=requests', icon: ClipboardList },
    { label: 'Suppliers', to: '/app/procurement?tab=suppliers', icon: Store },
    { label: 'Stock Monitoring', to: '/app/storekeeper?tab=monitoring', icon: AlertTriangle },
    { label: 'Stock Reports', to: '/app/storekeeper?tab=reports', icon: BarChart3 },
    { label: 'Profile & Security', to: '/app/profile', icon: Settings },
  ],

  // Employee / Worker (simple mobile-friendly)
  employee: [
    { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    { label: 'My Tasks', to: '/app/tasks', icon: CheckSquare },
    { label: 'Assigned Projects', to: '/app/projects', icon: Building2 },
    { label: 'Documents', to: '/app/documents', icon: FolderOpen },
    { label: 'Messages', to: '/app/communication', icon: MessageSquare },
    { label: 'Profile', to: '/app/profile', icon: Settings },
  ],

  // Independent Private Engineer
  private_engineer: [
    { label: 'Workspace Home', to: '/app/professional-workspace', icon: LayoutDashboard },
    { label: 'Projects', to: '/app/projects', icon: Building2 },
    { label: 'BOQ & Estimates', to: '/app/quantity-surveying?tab=boq', icon: FileSpreadsheet },
    { label: 'Engineering Docs', to: '/app/documents', icon: FolderOpen },
    { label: 'Company Invitations', to: '/app/professional-workspace?tab=invitations', icon: Mail },
    { label: 'Client Messages', to: '/app/communication', icon: MessageSquare },
    { label: 'Reports', to: '/app/reports', icon: BarChart3 },
    { label: 'Account Settings', to: '/app/profile', icon: Settings },
  ],

  // External Material Supplier
  supplier: [
    { label: 'Portal Home', to: '/app/supplier-workspace', icon: LayoutDashboard },
    { label: 'Incoming RFQs', to: '/app/supplier-workspace?tab=rfqs', icon: ClipboardList },
    { label: 'Submitted Quotations', to: '/app/supplier-workspace?tab=quotes', icon: FileCheck2 },
    { label: 'Purchase Orders', to: '/app/supplier-workspace?tab=orders', icon: ShoppingCart },
    { label: 'Catalogue', to: '/app/supplier-workspace?tab=catalogue', icon: Package },
    { label: 'Verification & Docs', to: '/app/supplier-workspace?tab=profile', icon: FolderOpen },
    { label: 'Messages', to: '/app/communication', icon: MessageSquare },
  ],
};

/**
 * Returns the deduplicated sidebar for a user holding one or more roles,
 * or custom roles configured dynamically in Settings -> Custom Roles.
 */
export function resolveSidebarForRoles(
  roles: RoleDefinition[],
  activeLens: string | 'combined'
): SidebarItem[] {
  if (roles.length === 0) return ROLE_SIDEBARS.employee;

  // If user chose a single role lens, show that exact role's dedicated sidebar
  if (activeLens !== 'combined') {
    const lensRole = roles.find((r) => r.id === activeLens);
    if (lensRole && ROLE_SIDEBARS[lensRole.id]) {
      return ROLE_SIDEBARS[lensRole.id];
    }
    if (lensRole?.isCustom) {
      return buildCustomRoleSidebar(lensRole);
    }
  }

  // Single built-in role
  if (roles.length === 1) {
    const r = roles[0];
    if (ROLE_SIDEBARS[r.id]) return ROLE_SIDEBARS[r.id];
    return buildCustomRoleSidebar(r);
  }

  // Multi-role combined workspace: merge & deduplicate by route/label
  const seen = new Set<string>();
  const merged: SidebarItem[] = [];
  for (const r of roles) {
    const items = ROLE_SIDEBARS[r.id] || buildCustomRoleSidebar(r);
    for (const item of items) {
      const key = item.to;
      if (!seen.has(key) && item.label !== 'Settings' && item.label !== 'Profile & Security' && item.label !== 'Profile') {
        seen.add(key);
        merged.push(item);
      }
    }
  }
  const canManageSettings = roles.some(
    (r) => r.permissions.includes('settings.company') || r.permissions.includes('settings.roles')
  );
  merged.push(
    canManageSettings
      ? { label: 'Settings', to: '/app/settings', icon: Settings }
      : { label: 'Profile & Security', to: '/app/profile', icon: Settings }
  );
  return merged;
}

function buildCustomRoleSidebar(role: RoleDefinition): SidebarItem[] {
  const map: Record<string, SidebarItem> = {
    overview: { label: 'Dashboard', to: '/app/overview', icon: LayoutDashboard },
    projects: { label: 'Projects', to: '/app/projects', icon: Building2 },
    finance: { label: 'Finance', to: '/app/finance', icon: Wallet },
    procurement: { label: 'Procurement', to: '/app/procurement', icon: ShoppingCart },
    inventory: { label: 'Inventory', to: '/app/storekeeper', icon: Warehouse },
    qs: { label: 'Quantity Surveying', to: '/app/quantity-surveying', icon: Calculator },
    equipment: { label: 'Equipment', to: '/app/equipment', icon: Wrench },
    site_ops: { label: 'Site Operations', to: '/app/site-operations', icon: HardHat },
    contracts: { label: 'Contracts', to: '/app/contracts', icon: Briefcase },
    risk: { label: 'Risk & Compliance', to: '/app/risk-compliance', icon: ShieldAlert },
    workforce: { label: 'Workforce', to: '/app/workforce', icon: Users },
    tasks: { label: 'Tasks', to: '/app/tasks', icon: CheckSquare },
    documents: { label: 'Documents', to: '/app/documents', icon: FolderOpen },
    communication: { label: 'Communication', to: '/app/communication', icon: MessageSquare },
    reports: { label: 'Reports', to: '/app/reports', icon: BarChart3 },
    settings: { label: 'Settings', to: '/app/settings', icon: Settings },
  };
  return role.modules.map((m) => map[m]).filter(Boolean);
}
