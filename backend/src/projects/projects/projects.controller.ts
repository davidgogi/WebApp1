import { Counterparty } from '../../counterparties/counterparty.entity.js';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Lang, type Language } from '../../common/i18n/translate.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES, atLeast, UserRole } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { CreateCounterpartyDto } from '../../counterparties/dto/counterparty.dto.js';
import { AddMemberDto, CreateProjectDto, ProjectStageDto, TaskStageDto, TaskStageOrderDto, UpdateProjectDto } from './dto/project.dto.js';
import { TaskStagesService } from './task-stages.service.js';
import { ProjectHistoryEntry, ProjectOptions, ProjectView, ProjectsService } from './projects.service.js';

@Controller('projects')
@Access(AppModuleName.PROJECTS)
@Roles(...atLeast(UserRole.VIEWER))
export class ProjectsController {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly taskStages: TaskStagesService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('clientId', new ParseUUIDPipe({ optional: true })) clientId?: string,
  ): Promise<ProjectView[]> {
    return this.projectsService.list(user, clientId);
  }

  @Get('options')
  @Roles(...atLeast(UserRole.MANAGER))
  options(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<ProjectOptions> {
    return this.projectsService.options(user, language);
  }

  @Post('clients')
  @Roles(...ADMIN_ROLES)
  createClient(@CurrentUser() user: AuthUser, @Body() dto: CreateCounterpartyDto): Promise<Counterparty> {
    return this.projectsService.createClient(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectView> {
    return this.projectsService.get(user, id);
  }

  @Get(':id/history')
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectHistoryEntry[]> {
    return this.projectsService.history(user, id);
  }

  @Post(':id/members')
  @Roles(...atLeast(UserRole.MANAGER))
  addMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMemberDto,
  ): Promise<ProjectView> {
    return this.projectsService.addMember(user, id, dto);
  }

  @Delete(':id/members/:memberId')
  @Roles(...atLeast(UserRole.MANAGER))
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ): Promise<ProjectView> {
    return this.projectsService.removeMember(user, id, memberId);
  }

  @Post(':id/stages')
  @Roles(...atLeast(UserRole.MANAGER))
  addStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProjectStageDto,
  ): Promise<ProjectView> {
    return this.projectsService.addStage(user, id, dto);
  }

  @Patch(':id/stages/:stageId')
  @Roles(...atLeast(UserRole.MANAGER))
  updateStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: ProjectStageDto,
  ): Promise<ProjectView> {
    return this.projectsService.updateStage(user, id, stageId, dto);
  }

  @Delete(':id/stages/:stageId')
  @Roles(...atLeast(UserRole.MANAGER))
  removeStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stageId', ParseUUIDPipe) stageId: string,
  ): Promise<ProjectView> {
    return this.projectsService.removeStage(user, id, stageId);
  }

  @Post(':id/task-stages')
  @Roles(...atLeast(UserRole.MANAGER))
  addTaskStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TaskStageDto,
  ): Promise<ProjectView> {
    return this.taskStages.add(user, id, dto);
  }

  @Put(':id/task-stages/order')
  @Roles(...atLeast(UserRole.MANAGER))
  orderTaskStages(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TaskStageOrderDto,
  ): Promise<ProjectView> {
    return this.taskStages.order(user, id, dto.ids);
  }

  @Patch(':id/task-stages/:stageId')
  @Roles(...atLeast(UserRole.MANAGER))
  updateTaskStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: TaskStageDto,
  ): Promise<ProjectView> {
    return this.taskStages.update(user, id, stageId, dto);
  }

  @Delete(':id/task-stages/:stageId')
  @Roles(...atLeast(UserRole.MANAGER))
  removeTaskStage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Query('moveToStageId', new ParseUUIDPipe({ optional: true })) moveToStageId?: string,
  ): Promise<ProjectView> {
    return this.taskStages.remove(user, id, stageId, moveToStageId);
  }

  @Post()
  @Roles(...ADMIN_ROLES)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProjectDto): Promise<ProjectView> {
    return this.projectsService.create(user, dto);
  }

  @Patch(':id')
  @Roles(...atLeast(UserRole.MANAGER))
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
  ): Promise<ProjectView> {
    return this.projectsService.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(...ADMIN_ROLES)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.projectsService.remove(user, id);
  }
}
