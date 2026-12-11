import { Routes } from '@angular/router';
import { atLeast } from '../../core/auth/access';
import { accessGuard } from '../../core/auth/auth.guards';

export default [
  { path: '', pathMatch: 'full', redirectTo: 'counterparties' },
  { path: 'partners', pathMatch: 'full', redirectTo: 'counterparties' },
  {
    path: 'counterparties',
    loadComponent: () => import('./counterparties/counterparties-list/counterparties-list').then((m) => m.CounterpartiesList),
  },
  {
    path: 'reasons',
    canActivate: [accessGuard('projects', atLeast('module_admin'))],
    loadComponent: () => import('./reasons/reasons-page/reasons-page').then((m) => m.ReasonsPage),
  },
  {
    path: 'counterparties/:id',
    loadComponent: () => import('./counterparties/counterparty-view/counterparty-view').then((m) => m.CounterpartyView),
  },
] satisfies Routes;
