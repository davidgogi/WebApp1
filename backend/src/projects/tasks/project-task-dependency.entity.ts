import { Entity, JoinColumn, ManyToOne, PrimaryColumn, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { ProjectTask } from './project-task.entity.js';

@Entity({ name: 'project_task_dependencies' })
export class ProjectTaskDependency extends TenantEntity {
  @PrimaryColumn({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @PrimaryColumn({ name: 'waits_for_id', type: 'uuid' })
  waitsForId!: string;

  @ManyToOne(() => ProjectTask, (task) => task.waitsFor, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'task_id', referencedColumnName: 'id' },
  ])
  task?: Relation<ProjectTask>;

  @ManyToOne(() => ProjectTask, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'waits_for_id', referencedColumnName: 'id' },
  ])
  previous?: Relation<ProjectTask>;
}
