export enum UserRole {
  SUPERUSER = 'superuser',
  SYSTEM_ADMIN = 'system_admin',
  MODULE_ADMIN = 'module_admin',
  MANAGER = 'manager',
  CASHIER = 'cashier',
  VIEWER = 'viewer',
}

const COMPANY_ROLES = [UserRole.VIEWER, UserRole.CASHIER, UserRole.MANAGER, UserRole.MODULE_ADMIN, UserRole.SYSTEM_ADMIN];

export function rankOf(role: UserRole): number {
  return COMPANY_ROLES.indexOf(role) + 1;
}

export function atLeast(role: UserRole): UserRole[] {
  return COMPANY_ROLES.slice(COMPANY_ROLES.indexOf(role));
}

export function isAtLeast(actor: { role: UserRole }, role: UserRole): boolean {
  return rankOf(actor.role) >= rankOf(role);
}

export const ADMIN_ROLES = atLeast(UserRole.MODULE_ADMIN);
