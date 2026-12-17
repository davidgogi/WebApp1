import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, Unique, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { ProjectTeamMember } from './project-team-member.entity.js';

export enum ProjectTeamStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Entity({ name: 'project_teams' })
@Unique(['companyId', 'id'])
export class ProjectTeam extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'enum', enum: ProjectTeamStatus, enumName: 'project_team_status', default: ProjectTeamStatus.ACTIVE })
  status!: ProjectTeamStatus;

  @OneToMany(() => ProjectTeamMember, (member) => member.team)
  members?: Relation<ProjectTeamMember[]>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
