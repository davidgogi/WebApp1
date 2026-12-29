import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, PrimaryGeneratedColumn, Unique, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';

export enum ExpenseSettingStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Entity({ name: 'project_document_types' })
@Unique(['companyId', 'id'])
export class ProjectDocumentType extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({
    type: 'enum',
    enum: ExpenseSettingStatus,
    enumName: 'expense_setting_status',
    default: ExpenseSettingStatus.ACTIVE,
  })
  status!: ExpenseSettingStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

@Entity({ name: 'project_expense_categories' })
@Unique(['companyId', 'id'])
export class ProjectExpenseCategory extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({
    type: 'enum',
    enum: ExpenseSettingStatus,
    enumName: 'expense_setting_status',
    default: ExpenseSettingStatus.ACTIVE,
  })
  status!: ExpenseSettingStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @OneToMany(() => ProjectExpenseCategoryDocument, (link) => link.category)
  documents?: Relation<ProjectExpenseCategoryDocument>[];
}

@Entity({ name: 'project_expense_category_documents' })
export class ProjectExpenseCategoryDocument extends TenantEntity {
  @PrimaryColumn({ name: 'category_id', type: 'uuid' })
  categoryId!: string;

  @PrimaryColumn({ name: 'document_type_id', type: 'uuid' })
  documentTypeId!: string;

  @ManyToOne(() => ProjectExpenseCategory, (category) => category.documents, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'category_id', referencedColumnName: 'id' },
  ])
  category?: Relation<ProjectExpenseCategory>;

  @ManyToOne(() => ProjectDocumentType, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'document_type_id', referencedColumnName: 'id' },
  ])
  documentType?: Relation<ProjectDocumentType>;
}
