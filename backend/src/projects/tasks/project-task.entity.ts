import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, Unique, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { ProjectTaskStage } from '../projects/project-task-stage.entity.js';
import { Project } from '../projects/project.entity.js';
import { ProjectSubtask } from './project-subtask.entity.js';
import { ProjectTaskAssignee } from './project-task-assignee.entity.js';
import { ProjectTaskDependency } from './project-task-dependency.entity.js';
import { TaskPriority, TaskStatus } from './task-status.enum.js';

@Entity({ name: 'project_tasks' })
@Unique(['companyId', 'id'])
export class ProjectTask extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @Column({ name: 'stage_id', type: 'uuid', nullable: true })
  stageId!: string | null;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'enum', enum: TaskStatus, enumName: 'project_task_status', default: TaskStatus.TODO })
  status!: TaskStatus;

  @Column({ type: 'enum', enum: TaskPriority, enumName: 'project_task_priority', nullable: true })
  priority!: TaskPriority | null;

  @Column({ name: 'start_date', type: 'date', nullable: true })
  startDate!: string | null;

  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate!: string | null;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ name: 'created_by_name', type: 'varchar', length: 200 })
  createdByName!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'project_id', referencedColumnName: 'id' },
  ])
  project?: Relation<Project>;

  @ManyToOne(() => ProjectTaskStage)
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'stage_id', referencedColumnName: 'id' },
  ])
  stage?: Relation<ProjectTaskStage> | null;

  @OneToMany(() => ProjectTaskAssignee, (assignee) => assignee.task)
  assignees?: Relation<ProjectTaskAssignee[]>;

  @OneToMany(() => ProjectSubtask, (subtask) => subtask.task)
  subtasks?: Relation<ProjectSubtask[]>;

  @OneToMany(() => ProjectTaskDependency, (dependency) => dependency.task)
  waitsFor?: Relation<ProjectTaskDependency[]>;
}
