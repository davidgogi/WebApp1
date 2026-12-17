import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, Unique, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { ProjectType } from '../types/project-type.entity.js';
import { ProjectTemplateMember } from './project-template-member.entity.js';
import { ProjectTemplateTeam } from './project-template-team.entity.js';
import { TemplateStage } from './stage-rules.js';

export enum ProjectTemplateStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Entity({ name: 'project_templates' })
@Unique(['companyId', 'id'])
@Index(['companyId', 'typeId'])
export class ProjectTemplate extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ name: 'type_id', type: 'uuid' })
  typeId!: string;

  @ManyToOne(() => ProjectType, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'type_id', referencedColumnName: 'id' },
  ])
  projectType?: Relation<ProjectType>;

  @Column({ type: 'enum', enum: ProjectTemplateStatus, enumName: 'project_template_status', default: ProjectTemplateStatus.ACTIVE })
  status!: ProjectTemplateStatus;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  stages!: TemplateStage[];

  @OneToMany(() => ProjectTemplateMember, (member) => member.template)
  members?: Relation<ProjectTemplateMember[]>;

  @OneToMany(() => ProjectTemplateTeam, (link) => link.template)
  teams?: Relation<ProjectTemplateTeam[]>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
