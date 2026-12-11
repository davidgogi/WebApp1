import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../../hr/employees/employee.entity.js';
import { CounterpartiesModule } from '../../parameters/counterparties/counterparties.module.js';
import { Counterparty } from '../../parameters/counterparties/counterparty.entity.js';
import { Project } from './project.entity.js';
import { ProjectAssistant } from './project-assistant.entity.js';
import { ProjectMember } from './project-member.entity.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Project, ProjectAssistant, ProjectMember, Counterparty, Employee]), CounterpartiesModule],
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsSubmodule {}
