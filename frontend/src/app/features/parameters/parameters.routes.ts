import { Routes } from '@angular/router';
import { atLeast } from '../../core/auth/access';
import { accessGuard } from '../../core/auth/auth.guards';

export default [
  { path: '', pathMatch: 'full', redirectTo: 'reasons' },
  { path: 'partners', pathMatch: 'full', redirectTo: '/counterparties' },
  { path: 'counterparties', pathMatch: 'full', redirectTo: '/counterparties' },
  { path: 'counterparties/:id', redirectTo: '/counterparties/:id' },
  {
    path: 'reasons',
    canActivate: [accessGuard('projects', atLeast('module_admin'))],
    loadComponent: () => import('./reasons/reasons-page/reasons-page').then((m) => m.ReasonsPage),
  },
] satisfies Routes;
