import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { atLeast, inModule, isAtLeast } from '../../core/auth/access';
import { AuthService } from '../../core/auth/auth.service';
import { accessGuard } from '../../core/auth/auth.guards';
import { unsavedChangesGuard } from '../../core/unsaved-changes.guard';

export default [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: () => {
      const user = inject(AuthService).sessionUser();
      const projects = inModule(user, 'projects');
      return isAtLeast(projects, 'module_admin')
        ? 'project-types'
        : isAtLeast(projects, 'manager')
          ? 'project-templates'
          : 'counterparty-categories';
    },
  },
  {
    path: 'counterparty-categories',
    canActivate: [accessGuard('counterparties', atLeast('module_admin'))],
    loadComponent: () =>
      import('./counterparty-categories/counterparty-categories-page/counterparty-categories-page').then(
        (m) => m.CounterpartyCategoriesPage,
      ),
  },
  { path: 'partners', pathMatch: 'full', redirectTo: '/counterparties' },
  { path: 'counterparties', pathMatch: 'full', redirectTo: '/counterparties' },
  { path: 'counterparties/:id', redirectTo: '/counterparties/:id' },
  {
    path: 'project-types',
    canActivate: [accessGuard('projects', atLeast('module_admin'))],
    loadComponent: () =>
      import('./project-types/project-types-page/project-types-page').then((m) => m.ProjectTypesPage),
  },
  {
    path: 'project-templates',
    canActivate: [accessGuard('projects', atLeast('manager'))],
    loadComponent: () =>
      import('./project-templates/templates-list/templates-list').then((m) => m.TemplatesList),
  },
  {
    path: 'project-templates/new',
    canActivate: [accessGuard('projects', atLeast('module_admin'))],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./project-templates/template-form/template-form').then((m) => m.TemplateForm),
  },
  {
    path: 'project-templates/:id',
    canActivate: [accessGuard('projects', atLeast('manager'))],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./project-templates/template-form/template-form').then((m) => m.TemplateForm),
  },
  {
    path: 'project-teams',
    canActivate: [accessGuard('projects', atLeast('manager'))],
    loadComponent: () => import('./project-teams/teams-list/teams-list').then((m) => m.TeamsList),
  },
  {
    path: 'project-teams/new',
    canActivate: [accessGuard('projects', atLeast('module_admin'))],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./project-teams/team-form/team-form').then((m) => m.TeamForm),
  },
  {
    path: 'project-teams/:id',
    canActivate: [accessGuard('projects', atLeast('manager'))],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./project-teams/team-form/team-form').then((m) => m.TeamForm),
  },
  {
    path: 'expense-categories',
    canActivate: [accessGuard('projects', atLeast('manager'))],
    data: { kind: 'categories' },
    loadComponent: () => import('./expense-setup/expense-setup-page/expense-setup-page').then((m) => m.ExpenseSetupPage),
  },
  {
    path: 'document-types',
    canActivate: [accessGuard('projects', atLeast('manager'))],
    data: { kind: 'documents' },
    loadComponent: () => import('./expense-setup/expense-setup-page/expense-setup-page').then((m) => m.ExpenseSetupPage),
  },
  {
    path: 'reasons',
    canActivate: [accessGuard('projects', atLeast('module_admin'))],
    loadComponent: () => import('./reasons/reasons-page/reasons-page').then((m) => m.ReasonsPage),
  },
] satisfies Routes;
