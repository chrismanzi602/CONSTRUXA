import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { AccountType, ModuleId, PermissionKey } from '../../types/construxa';
import { LoadingState } from '../ui/Primitives';
import { UnauthorizedPage } from '../../pages/errors/ErrorPages';

/**
 * Blocks unauthenticated access to all private /app/* routes.
 * Redirects to /login while preserving the intended path in navigation state.
 */
export const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, authStatus } = useApp();
  const location = useLocation();

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm">
          <LoadingState label="Verifying authenticated session..." />
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
};

/**
 * Enforces account-type isolation, module membership, and granular permission checks.
 * Renders a dedicated 403 Unauthorized screen when blocked — never silently downgrades or switches roles.
 */
export const RequireAccess: React.FC<{
  allowedAccountTypes?: AccountType[];
  moduleId?: ModuleId;
  anyPermissions?: PermissionKey[];
  label?: string;
  children: React.ReactNode;
}> = ({ allowedAccountTypes, moduleId, anyPermissions, label, children }) => {
  const { currentUser, allowedModules, effectivePermissions } = useApp();

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  if (allowedAccountTypes && !allowedAccountTypes.includes(currentUser.accountType)) {
    return <UnauthorizedPage requiredLabel={label || `Account type: ${allowedAccountTypes.join(' or ')}`} />;
  }

  if (moduleId && !allowedModules.has(moduleId)) {
    return <UnauthorizedPage requiredLabel={label || `Module: ${moduleId}`} />;
  }

  if (anyPermissions && anyPermissions.length > 0 && !anyPermissions.some((p) => effectivePermissions.has(p))) {
    return <UnauthorizedPage requiredLabel={label || `Permission required`} />;
  }

  return <>{children}</>;
};
