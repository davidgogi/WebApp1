import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { Project } from './project.entity.js';

@Entity({ name: 'project_task_stages' })
@Unique(['companyId', 'id'])
export class ProjectTaskStage extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  @Column({ name: 'end_date', type: 'date' })
  endDate!: string;

  @Column({ name: 'after_stage_id', type: 'uuid', nullable: true })
  afterStageId!: string | null;

  @Column({ name: 'after_days', type: 'int', nullable: true })
  afterDays!: number | null;

  @Column({ name: 'duration_days', type: 'int', nullable: true })
  durationDays!: number | null;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => Project, (project) => project.taskStages, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'project_id', referencedColumnName: 'id' },
  ])
  project?: Relation<Project>;
}
