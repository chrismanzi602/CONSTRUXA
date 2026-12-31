import type { AccountType, ModuleId, PermissionKey, RoleDefinition, UserAccount } from '../../src/types/construxa';

export interface AuthenticatedRequestContext {
  userId: string;
  sessionId: string;
  companyId: string | null;
  accountType: AccountType;
  user: UserAccount;
  roles: RoleDefinition[];
  permissions: Set<PermissionKey>;
  modules: Set<ModuleId>;
  projectScope: 'all' | 'assigned';
  assignedProjectIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedRequestContext;
      requestId?: string;
    }
  }
}

export {};
