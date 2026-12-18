import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsSubmodule } from '../projects/projects.module.js';
import { ProjectSubtask } from './project-subtask.entity.js';
import { ProjectTaskAssignee } from './project-task-assignee.entity.js';
import { ProjectTaskComment } from './project-task-comment.entity.js';
import { ProjectTaskDependency } from './project-task-dependency.entity.js';
import { ProjectTask } from './project-task.entity.js';
import { MyTasksController, TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProjectTask, ProjectTaskAssignee, ProjectSubtask, ProjectTaskDependency, ProjectTaskComment]),
    ProjectsSubmodule,
  ],
  controllers: [MyTasksController, TasksController],
  providers: [TasksService],
})
export class ProjectTasksSubmodule {}
