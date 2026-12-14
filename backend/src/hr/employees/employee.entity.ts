import {
  AfterInsert,
  AfterLoad,
  AfterUpdate,
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { EmployeeModule } from './employee-module.entity.js';
import { EmployeeStatus } from './employee-status.enum.js';

@Entity({ name: 'employees' })
@Unique(['companyId', 'personalId'])
@Unique(['companyId', 'id'])
export class Employee extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'first_name', type: 'varchar', nullable: true })
  firstName!: string | null;

  @Column({ name: 'last_name', type: 'varchar', nullable: true })
  lastName!: string | null;

  @Column({
    name: 'personal_id',
    type: 'varchar',
    length: 11,
    nullable: true,
  })
  personalId!: string | null;

  @Column({ type: 'varchar', nullable: true })
  email!: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone!: string | null;

  @Column({ name: 'birth_date', type: 'date', nullable: true })
  birthDate!: string | null;

  @Column({ name: 'hire_date', type: 'date', nullable: true })
  hireDate!: string | null;

  @Column({ type: 'varchar', nullable: true })
  position!: string | null;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate!: string | null;

  @Column({ name: 'is_system_admin', type: 'boolean', default: false })
  isSystemAdmin!: boolean;

  @OneToMany(() => EmployeeModule, (membership) => membership.employee)
  modules?: Relation<EmployeeModule>[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  status!: EmployeeStatus;

  username?: string | null;

  @AfterLoad()
  @AfterInsert()
  @AfterUpdate()
  computeStatus(): void {
    const today = new Date().toISOString().slice(0, 10);
    this.status =
      this.endDate && this.endDate <= today
        ? EmployeeStatus.FORMER
        : EmployeeStatus.ACTIVE;
  }
}
