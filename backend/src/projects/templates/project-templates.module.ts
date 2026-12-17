import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../../hr/employees/employee.entity.js';
import { ProjectTeam } from '../teams/project-team.entity.js';
import { ProjectTypesSubmodule } from '../types/project-types.module.js';
import { ProjectTemplateMember } from './project-template-member.entity.js';
import { ProjectTemplateTeam } from './project-template-team.entity.js';
import { ProjectTemplate } from './project-template.entity.js';
import { ProjectTemplatesController } from './project-templates.controller.js';
import { ProjectTemplatesService } from './project-templates.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProjectTemplate, ProjectTemplateMember, ProjectTemplateTeam, ProjectTeam, Employee]),
    ProjectTypesSubmodule,
  ],
  controllers: [ProjectTemplatesController],
  providers: [ProjectTemplatesService],
  exports: [ProjectTemplatesService],
})
export class ProjectTemplatesSubmodule {}
