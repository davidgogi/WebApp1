import { AccessModule, Role, SessionUser } from './auth.model';

const COMPANY_ROLES: Role[] = ['viewer', 'cashier', 'manager', 'module_admin', 'system_admin'];

export function atLeast(role: Role): Role[] {
  return COMPANY_ROLES.slice(COMPANY_ROLES.indexOf(role));
}

export function isAtLeast(user: SessionUser | null | undefined, role: Role): boolean {
  return !!user && COMPANY_ROLES.indexOf(user.role) >= COMPANY_ROLES.indexOf(role);
}

export const ADMIN_ROLES: Role[] = atLeast('module_admin');

export function canAccessModule(user: SessionUser | null, module: AccessModule): boolean {
  if (!user || user.role === 'superuser') {
    return false;
  }
  if (module === 'rs' || module === 'parameters') {
    return user.role === 'system_admin' || user.role === 'module_admin';
  }
  if (module !== 'hr' && !user.companyModules.includes(module)) {
    return false;
  }
  switch (user.role) {
    case 'system_admin':
      return true;
    case 'module_admin':
      return module === 'hr' || user.module === module;
    case 'manager':
      return module === 'hr' ? user.module === 'store' || user.module === 'wms' : user.module === module;
    default:
      return module !== 'hr' && user.module === module;
  }
}

export function landingUrl(user: SessionUser): string {
  switch (user.role) {
    case 'superuser':
      return '/superadmin/companies';
    case 'system_admin':
      return '/hr/employees';
    case 'cashier':
      return '/store/pos';
    default:
      break;
  }
  switch (user.module) {
    case 'wms':
      return '/wms/warehouses';
    case 'store':
      return user.role === 'manager' ? '/store/stores' : '/store/cash-register';
    case 'restaurant':
      return '/restaurant/table-service';
    case 'projects':
      return '/projects/projects';
    default:
      return '/login';
  }
}
