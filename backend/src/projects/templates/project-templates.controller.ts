import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES, atLeast, UserRole } from '../../auth/user-role.enum.js';
import { Lang, type Language } from '../../common/i18n/translate.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { SetupHistoryEntry } from '../teams/project-teams.service.js';
import { SaveProjectTemplateDto, TemplateStatusDto } from './dto/project-template.dto.js';
import { ProjectTemplatesService, ProjectTemplateView, TemplateOptions } from './project-templates.service.js';

@Controller('templates')
@Access(AppModuleName.PROJECTS)
@Roles(...ADMIN_ROLES)
export class ProjectTemplatesController {
  constructor(private readonly templatesService: ProjectTemplatesService) {}

  @Get()
  @Roles(...atLeast(UserRole.MANAGER))
  list(@CurrentUser() user: AuthUser): Promise<ProjectTemplateView[]> {
    return this.templatesService.list(user);
  }

  @Get('options')
  options(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<TemplateOptions> {
    return this.templatesService.options(user, language);
  }

  @Get(':id')
  @Roles(...atLeast(UserRole.MANAGER))
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectTemplateView> {
    return this.templatesService.get(user, id);
  }

  @Get(':id/history')
  @Roles(...atLeast(UserRole.MANAGER))
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<SetupHistoryEntry[]> {
    return this.templatesService.history(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: SaveProjectTemplateDto): Promise<ProjectTemplateView> {
    return this.templatesService.create(user, dto);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveProjectTemplateDto,
  ): Promise<ProjectTemplateView> {
    return this.templatesService.update(user, id, dto);
  }

  @Patch(':id/status')
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TemplateStatusDto,
  ): Promise<ProjectTemplateView> {
    return this.templatesService.setStatus(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.templatesService.remove(user, id);
  }
}
