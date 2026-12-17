import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { ProjectsSubmodule } from './projects/projects.module.js';
import { ReasonsSubmodule } from './reasons/reasons.module.js';
import { ProjectTypesSubmodule } from './types/project-types.module.js';
import { ProjectTeamsSubmodule } from './teams/project-teams.module.js';
import { ProjectTemplatesSubmodule } from './templates/project-templates.module.js';
import { RequestsSubmodule } from './requests/requests.module.js';

@Module({
  imports: [
    ProjectsSubmodule,
    RequestsSubmodule,
    ReasonsSubmodule,
    ProjectTypesSubmodule,
    ProjectTeamsSubmodule,
    ProjectTemplatesSubmodule,
    RouterModule.register([{ path: 'projects', children: [ProjectsSubmodule, RequestsSubmodule, ReasonsSubmodule, ProjectTypesSubmodule, ProjectTeamsSubmodule, ProjectTemplatesSubmodule] }]),
  ],
})
export class ProjectsModule {}
