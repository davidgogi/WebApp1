import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES, atLeast, UserRole } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { SaveProjectTeamDto, TeamStatusDto } from './dto/project-team.dto.js';
import { ProjectTeamsService, ProjectTeamView, SetupHistoryEntry } from './project-teams.service.js';

@Controller('teams')
@Access(AppModuleName.PROJECTS)
@Roles(...ADMIN_ROLES)
export class ProjectTeamsController {
  constructor(private readonly teamsService: ProjectTeamsService) {}

  @Get()
  @Roles(...atLeast(UserRole.MANAGER))
  list(@CurrentUser() user: AuthUser): Promise<ProjectTeamView[]> {
    return this.teamsService.list(user);
  }

  @Get(':id')
  @Roles(...atLeast(UserRole.MANAGER))
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectTeamView> {
    return this.teamsService.get(user, id);
  }

  @Get(':id/history')
  @Roles(...atLeast(UserRole.MANAGER))
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<SetupHistoryEntry[]> {
    return this.teamsService.history(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: SaveProjectTeamDto): Promise<ProjectTeamView> {
    return this.teamsService.create(user, dto);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveProjectTeamDto,
  ): Promise<ProjectTeamView> {
    return this.teamsService.update(user, id, dto);
  }

  @Patch(':id/status')
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TeamStatusDto,
  ): Promise<ProjectTeamView> {
    return this.teamsService.setStatus(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.teamsService.remove(user, id);
  }
}
