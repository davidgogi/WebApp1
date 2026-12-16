import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../../hr/employees/employee.entity.js';
import { Counterparty } from '../../counterparties/counterparty.entity.js';
import { ProjectsSubmodule } from '../projects/projects.module.js';
import { ReasonsSubmodule } from '../reasons/reasons.module.js';
import { ProjectTypesSubmodule } from '../types/project-types.module.js';
import { ProjectRequest } from './project-request.entity.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ProjectRequest, Counterparty, Employee]), ProjectsSubmodule, ReasonsSubmodule, ProjectTypesSubmodule],
  controllers: [RequestsController],
  providers: [RequestsService],
})
export class RequestsSubmodule {}
