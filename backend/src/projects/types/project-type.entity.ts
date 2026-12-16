import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';

export enum ProjectTypeStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Entity({ name: 'project_types' })
@Unique(['companyId', 'id'])
export class ProjectType extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'enum', enum: ProjectTypeStatus, enumName: 'project_type_status', default: ProjectTypeStatus.ACTIVE })
  status!: ProjectTypeStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
