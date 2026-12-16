import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { decimalTransformer } from '../../common/decimal.transformer.js';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { ProjectType } from '../types/project-type.entity.js';
import { Counterparty } from '../../counterparties/counterparty.entity.js';
import { RequestReason } from '../reasons/request-reason.entity.js';
import { RequestStatus } from './request-status.enum.js';

@Entity({ name: 'project_requests' })
@Unique(['companyId', 'id'])
@Unique(['companyId', 'code'])
@Index(['companyId', 'clientId'])
@Index(['companyId', 'responsibleId'])
export class ProjectRequest extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 40 })
  code!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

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

  @Column({ name: 'type_id', type: 'uuid', nullable: true })
  typeId!: string | null;

  @ManyToOne(() => ProjectType, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'type_id', referencedColumnName: 'id' },
  ])
  projectType?: Relation<ProjectType> | null;

  @Column({ type: 'date', nullable: true })
  deadline!: string | null;

  @Column({ name: 'event_date', type: 'date', nullable: true })
  eventDate!: string | null;

  @Column({ type: 'enum', enum: RequestStatus, enumName: 'request_status', default: RequestStatus.DRAFT })
  status!: RequestStatus;

  @Column({ name: 'responsible_id', type: 'uuid' })
  responsibleId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'responsible_id', referencedColumnName: 'id' },
  ])
  responsible?: Relation<Employee>;

  @Column({ name: 'registrar_id', type: 'uuid', nullable: true })
  registrarId!: string | null;

  @Column({ name: 'registrar_name', type: 'varchar' })
  registrarName!: string;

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

  @Column({ name: 'submitted_at', type: 'timestamptz', nullable: true })
  submittedAt!: Date | null;

  @Column({ name: 'clarify_note', type: 'text', nullable: true })
  clarifyNote!: string | null;

  @Column({ name: 'clarified_by_name', type: 'varchar', nullable: true })
  clarifiedByName!: string | null;

  @Column({ name: 'clarified_at', type: 'timestamptz', nullable: true })
  clarifiedAt!: Date | null;

  @Column({ name: 'decided_by_name', type: 'varchar', nullable: true })
  decidedByName!: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt!: Date | null;

  @Column({ name: 'decision_reason_id', type: 'uuid', nullable: true })
  decisionReasonId!: string | null;

  @ManyToOne(() => RequestReason, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'decision_reason_id', referencedColumnName: 'id' },
  ])
  decisionReasonRef?: Relation<RequestReason> | null;

  @Column({ name: 'decision_reason', type: 'varchar', length: 200, nullable: true })
  decisionReason!: string | null;

  @Column({ name: 'decision_comment', type: 'text', nullable: true })
  decisionComment!: string | null;

  @Column({ name: 'status_changed_at', type: 'timestamptz', default: () => 'now()' })
  statusChangedAt!: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
