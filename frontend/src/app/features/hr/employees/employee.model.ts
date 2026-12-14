import { AppModule } from '../../../core/auth/auth.model';

export type EmployeeRole = 'admin' | 'manager' | 'cashier' | 'viewer';

export const EMPLOYEE_ROLE_LABELS: Record<EmployeeRole, string> = {
  admin: 'Module admin',
  manager: 'Manager',
  cashier: 'Cashier',
  viewer: 'Viewer',
};

export type EmployeeStatus = 'active' | 'former';

export interface EmployeeMembership {
  module: AppModule;
  role: EmployeeRole | null;
}

export interface ModuleAssignment {
  module: AppModule;
  role: EmployeeRole | null;
  workplaceIds?: string[];
}

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  personalId: string | null;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  hireDate: string | null;
  position: string | null;
  endDate: string | null;
  modules: EmployeeMembership[];
  alsoElsewhere: boolean;
  roleElsewhere: boolean;
  username: string | null;
  status: EmployeeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateEmployeePayload {
  firstName: string;
  lastName: string;
  personalId: string;
  email: string;
  phone: string;
  birthDate: string;
  hireDate: string;
  position: string;
  endDate: string | null;
  role: EmployeeRole | null;
  module: AppModule | null;
  workplaceIds?: string[];
}

export interface Workplace {
  id: string;
  code: string | null;
  name: string;
  address: string;
}

export interface WorkplaceGroup {
  kind: 'store' | 'warehouse';
  manages: Workplace[];
  worksIn: Workplace[];
}

export interface Workplaces {
  groups: WorkplaceGroup[];
}

export const ROLE_RANKS: Record<EmployeeRole, number> = {
  viewer: 0,
  cashier: 1,
  manager: 2,
  admin: 3,
};

export function rolesForModule(module: AppModule): EmployeeRole[] {
  return module === 'store'
    ? ['admin', 'manager', 'cashier']
    : module === 'projects'
      ? ['admin', 'manager', 'viewer']
      : ['admin', 'manager'];
}
