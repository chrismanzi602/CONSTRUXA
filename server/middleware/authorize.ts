import type { NextFunction, Request, Response } from 'express';
import type { AccountType, ModuleId, PermissionKey } from '../../src/types/construxa';
import { AppError } from '../core/errors';

export function requireAccountTypes(...allowed: AccountType[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' }));
    }
    if (!allowed.includes(req.auth.accountType)) {
      return next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Your account type is not authorized to access this resource.',
        })
      );
    }
    next();
  };
}

export function requireAnyPermission(...required: PermissionKey[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' }));
    }
    if (required.length === 0) return next();
    const granted = required.some((perm) => req.auth!.permissions.has(perm));
    if (!granted) {
      return next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'You do not have permission to perform this operation.',
        })
      );
    }
    next();
  };
}

export function requireAllPermissions(...required: PermissionKey[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' }));
    }
    const granted = required.every((perm) => req.auth!.permissions.has(perm));
    if (!granted) {
      return next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'You lack one or more required permissions for this operation.',
        })
      );
    }
    next();
  };
}

export function requireModule(moduleId: ModuleId) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' }));
    }
    if (!req.auth.modules.has(moduleId)) {
      return next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'This module is not enabled for your assigned roles.',
        })
      );
    }
    next();
  };
}
