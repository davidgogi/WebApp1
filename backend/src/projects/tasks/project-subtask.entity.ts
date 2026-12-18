import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { TenantEntity } from '../../companies/tenant.entity.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { ProjectTask } from './project-task.entity.js';
import { TaskPriority } from './task-status.enum.js';

@Entity({ name: 'project_subtasks' })
export class ProjectSubtask extends TenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'boolean', default: false })
  done!: boolean;

  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId!: string | null;

  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate!: string | null;

  @Column({ type: 'enum', enum: TaskPriority, enumName: 'project_task_priority', nullable: true })
  priority!: TaskPriority | null;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => ProjectTask, (task) => task.subtasks, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'task_id', referencedColumnName: 'id' },
  ])
  task?: Relation<ProjectTask>;

  @ManyToOne(() => Employee)
  @JoinColumn([
    { name: 'company_id', referencedColumnName: 'companyId' },
    { name: 'assignee_id', referencedColumnName: 'id' },
  ])
  assignee?: Relation<Employee> | null;
}
