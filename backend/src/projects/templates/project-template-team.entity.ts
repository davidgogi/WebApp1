import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { ProjectTeam } from '../teams/project-team.entity.js';
import { ProjectTemplate } from './project-template.entity.js';

@Entity({ name: 'project_template_teams' })
@Unique(['companyId', 'templateId', 'teamId'])
export class ProjectTemplateTeam extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'template_id', type: 'uuid' })
  templateId!: string;

  @Column({ name: 'team_id', type: 'uuid' })
  teamId!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @ManyToOne(() => ProjectTemplate, (template) => template.teams, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'template_id', referencedColumnName: 'id' },
  ])
  template?: Relation<ProjectTemplate>;

  @ManyToOne(() => ProjectTeam, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'team_id', referencedColumnName: 'id' },
  ])
  team?: Relation<ProjectTeam>;
}
