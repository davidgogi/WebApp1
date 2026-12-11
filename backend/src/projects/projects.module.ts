import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { ProjectsSubmodule } from './projects/projects.module.js';
import { ReasonsSubmodule } from './reasons/reasons.module.js';
import { RequestsSubmodule } from './requests/requests.module.js';

@Module({
  imports: [
    ProjectsSubmodule,
    RequestsSubmodule,
    ReasonsSubmodule,
    RouterModule.register([{ path: 'projects', children: [ProjectsSubmodule, RequestsSubmodule, ReasonsSubmodule] }]),
  ],
})
export class ProjectsModule {}
