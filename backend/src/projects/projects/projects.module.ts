import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../../hr/employees/employee.entity.js';
import { CounterpartiesModule } from '../../counterparties/counterparties.module.js';
import { Counterparty } from '../../counterparties/counterparty.entity.js';
import { Project } from './project.entity.js';
import { ProjectAssistant } from './project-assistant.entity.js';
import { ProjectMember } from './project-member.entity.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { ProjectTypesSubmodule } from '../types/project-types.module.js';
import { ProjectTemplatesSubmodule } from '../templates/project-templates.module.js';
import { ProjectStage } from './project-stage.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Project, ProjectAssistant, ProjectMember, ProjectStage, Counterparty, Employee]), CounterpartiesModule, ProjectTypesSubmodule, ProjectTemplatesSubmodule],
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsSubmodule {}
