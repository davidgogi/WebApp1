import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES } from '../../auth/user-role.enum.js';
import { Lang, type Language } from '../../common/i18n/translate.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { CreateProjectTypeDto, UpdateProjectTypeDto } from './dto/project-type.dto.js';
import { ProjectTypeHistoryEntry, ProjectTypesService, ProjectTypeView } from './project-types.service.js';

@Controller('types')
@Access(AppModuleName.PROJECTS)
@Roles(...ADMIN_ROLES)
export class ProjectTypesController {
  constructor(private readonly typesService: ProjectTypesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<ProjectTypeView[]> {
    return this.typesService.list(user, language);
  }

  @Get('history')
  history(@CurrentUser() user: AuthUser): Promise<ProjectTypeHistoryEntry[]> {
    return this.typesService.history(user);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateProjectTypeDto,
    @Lang() language: Language,
  ): Promise<ProjectTypeView> {
    return this.typesService.create(user, dto, language);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectTypeDto,
  ): Promise<ProjectTypeView> {
    return this.typesService.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.typesService.remove(user, id);
  }
}
