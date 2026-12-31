import { BUILT_IN_ROLES } from '../../src/config/roles';
import type { ModuleId, PermissionKey, RoleDefinition, UserAccount } from '../../src/types/construxa';

export interface ResolvedAccessContext {
  roles: RoleDefinition[];
  permissions: Set<PermissionKey>;
  modules: Set<ModuleId>;
  projectScope: 'all' | 'assigned';
}

export function getBuiltInRoles(): RoleDefinition[] {
  return BUILT_IN_ROLES;
}

export function resolveAccessFromRoles(roles: RoleDefinition[]): ResolvedAccessContext {
  const permissions = new Set<PermissionKey>();
  const modules = new Set<ModuleId>();
  let projectScope: 'all' | 'assigned' = 'assigned';

  for (const role of roles) {
    for (const perm of role.permissions) {
      permissions.add(perm);
    }
    for (const mod of role.modules) {
      modules.add(mod);
    }
    if (role.projectScope === 'all') {
      projectScope = 'all';
    }
  }

  return { roles, permissions, modules, projectScope };
}

export function sanitizeUserAccount(user: UserAccount & { passwordHash?: string; twoFactorEnabled?: boolean }): UserAccount {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    title: user.title,
    accountType: user.accountType,
    roleIds: [...user.roleIds],
    department: user.department,
    assignedProjectIds: [...user.assignedProjectIds],
    companyId: user.companyId,
    avatarInitials: user.avatarInitials,
    status: user.status,
    emailVerified: user.emailVerified,
  };
}

export function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
