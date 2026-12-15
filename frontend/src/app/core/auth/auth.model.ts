export type Role = 'superuser' | 'system_admin' | 'module_admin' | 'manager' | 'cashier' | 'viewer';
export type AppModule = 'wms' | 'store' | 'restaurant' | 'projects';
export type AccessModule = 'hr' | 'rs' | 'counterparties' | AppModule;

export type ModuleRoles = Partial<Record<AppModule, Role>>;

export interface SessionUser {
  username: string;
  displayName: string;
  role: Role;
  module: AppModule | null;
  roles?: ModuleRoles;
  companyName: string | null;
  companyModules: AppModule[];
  language?: string;
}

export interface Session {
  token: string;
  user: SessionUser;
}

export interface Credentials {
  displayName: string;
  username: string;
  password: string;
}

export const MODULE_LABELS: Record<AppModule, string> = {
  wms: 'WMS',
  store: 'Store',
  restaurant: 'Restaurant',
  projects: 'Projects',
};

export const ROLE_LABELS: Record<Role, string> = {
  superuser: 'Superuser',
  system_admin: 'System admin',
  module_admin: 'Module admin',
  manager: 'Manager',
  cashier: 'Cashier',
  viewer: 'Viewer',
};
