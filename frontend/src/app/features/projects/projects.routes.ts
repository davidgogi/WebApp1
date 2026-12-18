import { Routes } from '@angular/router';

export default [
  { path: '', pathMatch: 'full', redirectTo: 'projects' },
  {
    path: 'home',
    loadComponent: () => import('./home/home-page/home-page').then((m) => m.HomePage),
  },
  {
    path: 'requests',
    loadComponent: () => import('./requests/requests-list/requests-list').then((m) => m.RequestsList),
  },
  {
    path: 'reasons',
    pathMatch: 'full',
    redirectTo: '/parameters/reasons',
  },
  {
    path: 'requests/:id',
    loadComponent: () => import('./requests/request-page/request-page').then((m) => m.RequestPage),
  },
  {
    path: 'projects',
    loadComponent: () =>
      import('./projects/projects-list/projects-list').then((m) => m.ProjectsList),
  },
  {
    path: 'projects/:id',
    loadComponent: () => import('./projects/project-view/project-view').then((m) => m.ProjectView),
  },
  {
    path: 'projects/:id/tasks/:taskId',
    loadComponent: () => import('./projects/tasks/task-page/task-page').then((m) => m.TaskPage),
  },
  {
    path: 'reports',
    loadComponent: () => import('./reports/reports-page/reports-page').then((m) => m.ReportsPage),
  },
] satisfies Routes;
