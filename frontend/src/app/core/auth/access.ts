import { AccessModule, AppModule, ModuleRoles, Role, SessionUser } from './auth.model';

const COMPANY_ROLES: Role[] = ['viewer', 'cashier', 'manager', 'module_admin', 'system_admin'];
const MODULE_ORDER: AppModule[] = ['wms', 'store', 'restaurant', 'projects'];
const ACCESS_MODULES: AccessModule[] = ['hr', 'rs', 'counterparties', ...MODULE_ORDER];

export function atLeast(role: Role): Role[] {
  return COMPANY_ROLES.slice(COMPANY_ROLES.indexOf(role));
}

export function isAtLeast(user: SessionUser | null | undefined, role: Role): boolean {
  return !!user && COMPANY_ROLES.indexOf(user.role) >= COMPANY_ROLES.indexOf(role);
}

export const ADMIN_ROLES: Role[] = atLeast('module_admin');

export function rolesOf(user: SessionUser): ModuleRoles {
  return user.roles ?? (user.module && user.role !== 'system_admin' ? { [user.module]: user.role } : {});
}

function withRole(roles: ModuleRoles, role: Role): AppModule[] {
  return MODULE_ORDER.filter((module) => roles[module] === role);
}

export function moduleOfUrl(url: string): AccessModule | null {
  const first = url.split(/[/?#]/).filter(Boolean)[0] as AccessModule | undefined;
  return first && ACCESS_MODULES.includes(first) ? first : null;
}

export function inModule(user: SessionUser | null | undefined, module: AccessModule | null): SessionUser | null {
  if (!user) {
    return null;
  }
  if (user.role === 'superuser') {
    return module ? null : user;
  }
  if (!module) {
    return user;
  }
  const bought = module === 'hr' || module === 'rs' || module === 'counterparties' || user.companyModules.includes(module);
  if (!bought) {
    return null;
  }
  if (user.role === 'system_admin') {
    return user;
  }
  const roles = rolesOf(user);
  const admin = withRole(roles, 'module_admin')[0];
  if (module === 'rs' || module === 'counterparties') {
    if (admin) {
      return { ...user, role: 'module_admin', module: admin };
    }
    const managed = module === 'counterparties' ? withRole(roles, 'manager')[0] : undefined;
    return managed ? { ...user, role: 'manager', module: managed } : null;
  }
  if (module === 'hr') {
    if (admin) {
      return { ...user, role: 'module_admin', module: admin };
    }
    const managed = withRole(roles, 'manager').find((name) => name === 'store' || name === 'wms');
    return managed ? { ...user, role: 'manager', module: managed } : null;
  }
  const role = roles[module];
  return role ? { ...user, role, module } : null;
}

export function canAccessModule(user: SessionUser | null | undefined, module: AccessModule): boolean {
  return inModule(user, module) !== null;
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
