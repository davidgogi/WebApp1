import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';

export enum CounterpartyCategoryStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Entity({ name: 'counterparty_categories' })
@Unique(['companyId', 'id'])
export class CounterpartyCategory extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({
    type: 'enum',
    enum: CounterpartyCategoryStatus,
    enumName: 'counterparty_category_status',
    default: CounterpartyCategoryStatus.ACTIVE,
  })
  status!: CounterpartyCategoryStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
