import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { Lang, type Language } from '../../common/i18n/translate.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { atLeast, UserRole } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { CreateRequestDto, UpdateRequestDto } from './dto/request.dto.js';
import { RequestHistoryEntry, RequestOptions, RequestView, RequestsService } from './requests.service.js';

@Controller('requests')
@Access(AppModuleName.PROJECTS)
@Roles(...atLeast(UserRole.VIEWER))
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<RequestView[]> {
    return this.requestsService.list(user);
  }

  @Get('options')
  @Roles(...atLeast(UserRole.MANAGER))
  options(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<RequestOptions> {
    return this.requestsService.options(user, language);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RequestView> {
    return this.requestsService.get(user, id);
  }

  @Get(':id/history')
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RequestHistoryEntry[]> {
    return this.requestsService.history(user, id);
  }

  @Post()
  @Roles(...atLeast(UserRole.MANAGER))
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRequestDto): Promise<RequestView> {
    return this.requestsService.create(user, dto);
  }

  @Patch(':id')
  @Roles(...atLeast(UserRole.MANAGER))
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRequestDto,
  ): Promise<RequestView> {
    return this.requestsService.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(...atLeast(UserRole.MANAGER))
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.requestsService.remove(user, id);
  }
}
