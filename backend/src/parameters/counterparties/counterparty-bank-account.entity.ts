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
import { TenantEntity } from '../../companies/tenant.entity.js';
import { Counterparty } from './counterparty.entity.js';

export const ACCOUNT_CURRENCIES = ['GEL', 'USD', 'EUR', 'GBP'] as const;
export type AccountCurrency = (typeof ACCOUNT_CURRENCIES)[number];

@Entity({ name: 'counterparty_bank_accounts' })
@Unique(['companyId', 'counterpartyId', 'iban'])
@Index('counterparty_bank_accounts_one_main', ['companyId', 'counterpartyId'], {
  unique: true,
  where: '"is_main"',
})
export class CounterpartyBankAccount extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'counterparty_id', type: 'uuid' })
  counterpartyId!: string;

  @ManyToOne(() => Counterparty, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'counterparty_id', referencedColumnName: 'id' },
  ])
  counterparty?: Relation<Counterparty>;

  @Column({ name: 'bank_name', type: 'varchar', nullable: true })
  bankName!: string | null;

  @Column()
  iban!: string;

  @Column({ type: 'varchar', length: 3, default: 'GEL' })
  currency!: AccountCurrency;

  @Column({ type: 'varchar', nullable: true })
  note!: string | null;

  @Column({ name: 'is_main', default: false })
  isMain!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
