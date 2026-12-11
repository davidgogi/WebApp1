import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES, atLeast, UserRole } from '../../auth/user-role.enum.js';
import { Lang, type Language } from '../../common/i18n/translate.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { CreateReasonDto, ReorderReasonsDto, UpdateReasonDto } from './dto/reason.dto.js';
import { ReasonView, ReasonsService } from './reasons.service.js';
import { ReasonKind } from './request-reason.entity.js';

@Controller('reasons')
@Access(AppModuleName.PROJECTS)
@Roles(...ADMIN_ROLES)
export class ReasonsController {
  constructor(private readonly reasonsService: ReasonsService) {}

  @Get()
  @Roles(...atLeast(UserRole.MANAGER))
  list(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<ReasonView[]> {
    return this.reasonsService.list(user, language);
  }

  @Get('other-usage')
  @Roles(...atLeast(UserRole.MANAGER))
  otherUsage(@CurrentUser() user: AuthUser): Promise<Record<ReasonKind, number>> {
    return this.reasonsService.otherUsage(user);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReasonDto, @Lang() language: Language): Promise<ReasonView> {
    return this.reasonsService.create(user, dto, language);
  }

  @Put('order')
  reorder(@CurrentUser() user: AuthUser, @Body() dto: ReorderReasonsDto): Promise<void> {
    return this.reasonsService.reorder(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReasonDto,
  ): Promise<ReasonView> {
    return this.reasonsService.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.reasonsService.remove(user, id);
  }
}
