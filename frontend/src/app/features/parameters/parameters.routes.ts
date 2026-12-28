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
    redirectTo: () =>
      isAtLeast(inModule(inject(AuthService).sessionUser(), 'projects'), 'module_admin') ? 'project-types' : 'project-templates',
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
    path: 'reasons',
    canActivate: [accessGuard('projects', atLeast('module_admin'))],
    loadComponent: () => import('./reasons/reasons-page/reasons-page').then((m) => m.ReasonsPage),
  },
] satisfies Routes;
