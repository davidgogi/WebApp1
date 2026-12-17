import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../../hr/employees/employee.entity.js';
import { ProjectTeamMember } from './project-team-member.entity.js';
import { ProjectTeam } from './project-team.entity.js';
import { ProjectTeamsController } from './project-teams.controller.js';
import { ProjectTeamsService } from './project-teams.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ProjectTeam, ProjectTeamMember, Employee])],
  controllers: [ProjectTeamsController],
  providers: [ProjectTeamsService],
  exports: [ProjectTeamsService],
})
export class ProjectTeamsSubmodule {}
