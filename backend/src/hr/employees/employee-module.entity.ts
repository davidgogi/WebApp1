import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, type Relation } from 'typeorm';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { EmployeeRole } from './employee-role.enum.js';
import { Employee } from './employee.entity.js';

@Entity({ name: 'employee_modules' })
export class EmployeeModule extends TenantEntity {
  @PrimaryColumn({ name: 'employee_id', type: 'uuid' })
  employeeId!: string;

  @PrimaryColumn({ type: 'enum', enum: AppModuleName, enumName: 'app_module' })
  module!: AppModuleName;

  @Column({ type: 'enum', enum: EmployeeRole, enumName: 'employee_role', nullable: true })
  role!: EmployeeRole | null;

  @ManyToOne(() => Employee, (employee) => employee.modules, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'employee_id', referencedColumnName: 'id' },
  ])
  employee?: Relation<Employee>;
}
