import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { decimalTransformer } from '../../common/decimal.transformer.js';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { Counterparty } from '../../counterparties/counterparty.entity.js';
import { ProjectRequest } from '../requests/project-request.entity.js';
import { ProjectType } from '../types/project-type.entity.js';
import { ProjectAssistant } from './project-assistant.entity.js';
import { ProjectMember } from './project-member.entity.js';
import { ProjectStage } from './project-stage.entity.js';
import { ProjectTaskStage } from './project-task-stage.entity.js';
import { ProjectPriority } from './project-priority.enum.js';
import { ProjectStatus } from './project-status.enum.js';

@Entity({ name: 'projects' })
@Unique(['companyId', 'id'])
@Unique(['companyId', 'code'])
@Unique(['companyId', 'requestId'])
@Index(['companyId', 'clientId'])
@Index(['companyId', 'managerId'])
@Index(['companyId', 'typeId'])
@Check(
  'project_client_or_initiator',
  `("is_internal" AND "initiator_id" IS NOT NULL AND "client_id" IS NULL) OR (NOT "is_internal" AND "client_id" IS NOT NULL AND "initiator_id" IS NULL)`,
)
@Check('project_end_after_start', `"end_date" IS NULL OR "end_date" >= "start_date"`)
export class Project extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 40 })
  code!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ name: 'type_id', type: 'uuid' })
  typeId!: string;

  @ManyToOne(() => ProjectType, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'type_id', referencedColumnName: 'id' },
  ])
  projectType?: Relation<ProjectType>;

  @Column({ name: 'request_id', type: 'uuid', nullable: true })
  requestId!: string | null;

  @ManyToOne(() => ProjectRequest, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'request_id', referencedColumnName: 'id' },
  ])
  request?: Relation<ProjectRequest> | null;

  @Column({ name: 'is_internal', default: false })
  isInternal!: boolean;

  @Column({ name: 'client_id', type: 'uuid', nullable: true })
  clientId!: string | null;

  @ManyToOne(() => Counterparty, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'client_id', referencedColumnName: 'id' },
  ])
  client?: Relation<Counterparty> | null;

  @Column({ name: 'initiator_id', type: 'uuid', nullable: true })
  initiatorId!: string | null;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'initiator_id', referencedColumnName: 'id' },
  ])
  initiator?: Relation<Employee> | null;

  @Column({ name: 'manager_id', type: 'uuid' })
  managerId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'manager_id', referencedColumnName: 'id' },
  ])
  manager?: Relation<Employee>;

  @OneToMany(() => ProjectAssistant, (assistant) => assistant.project)
  assistants?: Relation<ProjectAssistant[]>;

  @OneToMany(() => ProjectMember, (member) => member.project)
  members?: Relation<ProjectMember[]>;

  @OneToMany(() => ProjectStage, (stage) => stage.project)
  stages?: Relation<ProjectStage[]>;

  @OneToMany(() => ProjectTaskStage, (stage) => stage.project)
  taskStages?: Relation<ProjectTaskStage[]>;

  @Column({ type: 'enum', enum: ProjectStatus, enumName: 'project_status', default: ProjectStatus.PLANNED })
  status!: ProjectStatus;

  @Column({ type: 'enum', enum: ProjectPriority, enumName: 'project_priority', default: ProjectPriority.MEDIUM })
  priority!: ProjectPriority;

  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate!: string | null;

  @Column({ name: 'event_date', type: 'date', nullable: true })
  eventDate!: string | null;

  @Column({ type: 'int', nullable: true })
  guests!: number | null;

  @Column({
    name: 'estimated_budget',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  estimatedBudget!: number | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  location!: string | null;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason!: string | null;

  @Column({ name: 'status_changed_at', type: 'timestamptz', default: () => 'now()' })
  statusChangedAt!: Date;

  @Column({ name: 'created_by_name', type: 'varchar' })
  createdByName!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
