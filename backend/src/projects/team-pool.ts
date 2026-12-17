import { Repository } from 'typeorm';
import { AppModuleName } from '../companies/app-module.enum.js';
import { EmployeeStatus } from '../hr/employees/employee-status.enum.js';
import { Employee } from '../hr/employees/employee.entity.js';

export async function projectTeamPool(employees: Repository<Employee>, companyId: string, ids?: string[]): Promise<Employee[]> {
  const query = employees
    .createQueryBuilder('employee')
    .where('employee.company_id = :companyId', { companyId })
    .andWhere(
      `(EXISTS (SELECT 1 FROM employee_modules m WHERE m.company_id = employee.company_id AND m.employee_id = employee.id AND m.module = :projects)
        OR NOT EXISTS (SELECT 1 FROM employee_modules m WHERE m.company_id = employee.company_id AND m.employee_id = employee.id))`,
      { projects: AppModuleName.PROJECTS },
    )
    .orderBy('employee.first_name', 'ASC')
    .addOrderBy('employee.last_name', 'ASC');
  if (ids) {
    if (!ids.length) {
      return [];
    }
    query.andWhere('employee.id IN (:...ids)', { ids });
  }
  return (await query.getMany()).filter((employee) => employee.status === EmployeeStatus.ACTIVE);
}

export function personName(employee: Employee): string {
  return [employee.firstName, employee.lastName].filter(Boolean).join(' ');
}
