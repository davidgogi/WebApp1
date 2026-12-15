import { Routes } from '@angular/router';

export default [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./counterparties-list/counterparties-list').then((m) => m.CounterpartiesList),
  },
  {
    path: ':id',
    loadComponent: () => import('./counterparty-view/counterparty-view').then((m) => m.CounterpartyView),
  },
] satisfies Routes;
