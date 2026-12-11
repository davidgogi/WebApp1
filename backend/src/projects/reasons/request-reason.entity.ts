import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';

export enum ReasonKind {
  REJECTION = 'rejection',
  LOSS = 'loss',
}

export enum ReasonStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Entity({ name: 'request_reasons' })
@Unique(['companyId', 'id'])
export class RequestReason extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'enum', enum: ReasonKind, enumName: 'request_reason_kind' })
  kind!: ReasonKind;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'enum', enum: ReasonStatus, enumName: 'request_reason_status', default: ReasonStatus.ACTIVE })
  status!: ReasonStatus;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
