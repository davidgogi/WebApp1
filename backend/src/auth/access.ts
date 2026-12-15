import { AppModuleName } from '../companies/app-module.enum.js';
import { AuthUser, ModuleRoles } from './auth-user.js';
import { AccessModule } from './decorators.js';
import { rankOf, UserRole } from './user-role.enum.js';

const MODULE_ORDER = Object.values(AppModuleName);

export function primaryRole(roles: ModuleRoles): { role: UserRole; module: AppModuleName } | null {
  let best: { role: UserRole; module: AppModuleName } | null = null;
  for (const module of MODULE_ORDER) {
    const role = roles[module];
    if (role && (!best || rankOf(role) > rankOf(best.role))) {
      best = { role, module };
    }
  }
  return best;
}

export function modulesWithRole(user: AuthUser, role: UserRole): AppModuleName[] {
  return MODULE_ORDER.filter((module) => user.roles[module] === role);
}

export function inModule(user: AuthUser, module: AccessModule | null): AuthUser | null {
  if (user.role === UserRole.SUPERUSER) {
    return module ? null : user;
  }
  if (!module) {
    return user;
  }
  const bought = module === 'hr' || module === 'rs' || module === 'counterparties' || user.companyModules.includes(module);
  if (!bought) {
    return null;
  }
  if (user.role === UserRole.SYSTEM_ADMIN) {
    return user;
  }
  const admin = modulesWithRole(user, UserRole.MODULE_ADMIN)[0];
  if (module === 'rs' || module === 'counterparties') {
    if (admin) {
      return { ...user, role: UserRole.MODULE_ADMIN, module: admin };
    }
    const managed = module === 'counterparties' ? modulesWithRole(user, UserRole.MANAGER)[0] : undefined;
    return managed ? { ...user, role: UserRole.MANAGER, module: managed } : null;
  }
  if (module === 'hr') {
    if (admin) {
      return { ...user, role: UserRole.MODULE_ADMIN, module: admin };
    }
    const managed = modulesWithRole(user, UserRole.MANAGER).find(
      (name) => name === AppModuleName.STORE || name === AppModuleName.WMS,
    );
    return managed ? { ...user, role: UserRole.MANAGER, module: managed } : null;
  }
  const role = user.roles[module];
  return role ? { ...user, role, module } : null;
}

export function canAccessModule(user: AuthUser, module: AccessModule): boolean {
  return inModule(user, module) !== null;
}
