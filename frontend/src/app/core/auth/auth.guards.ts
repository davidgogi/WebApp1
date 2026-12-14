import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { inModule, landingUrl } from './access';
import { AccessModule, Role } from './auth.model';
import { AuthService } from './auth.service';

export const companyUserGuard: CanActivateFn = () => {
  const user = inject(AuthService).user();
  const router = inject(Router);

  if (!user) {
    return router.parseUrl('/login');
  }
  return user.role === 'superuser' ? router.parseUrl('/superadmin') : true;
};

export const superuserGuard: CanActivateFn = () => {
  const user = inject(AuthService).user();
  return user?.role === 'superuser' ? true : inject(Router).parseUrl('/superadmin/login');
};

export const landingGuard: CanActivateFn = () => {
  const user = inject(AuthService).sessionUser();
  return inject(Router).parseUrl(user ? landingUrl(user) : '/login');
};

export function accessGuard(module: AccessModule, roles?: Role[]): CanActivateFn {
  return () => {
    const user = inject(AuthService).sessionUser();
    const effective = inModule(user, module);
    const allowed = !!effective && (!roles || roles.includes(effective.role));
    return allowed || inject(Router).parseUrl(user ? landingUrl(user) : '/login');
  };
}
