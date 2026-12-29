import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES } from '../../auth/user-role.enum.js';
import { Lang, type Language } from '../../common/i18n/translate.js';
import {
  CounterpartyCategoriesService,
  CounterpartyCategoryHistoryEntry,
  CounterpartyCategoryView,
} from './counterparty-categories.service.js';
import { CreateCounterpartyCategoryDto, UpdateCounterpartyCategoryDto } from './dto/counterparty-category.dto.js';

@Controller('counterparty-categories')
@Access('counterparties')
@Roles(...ADMIN_ROLES)
export class CounterpartyCategoriesController {
  constructor(private readonly categoriesService: CounterpartyCategoriesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<CounterpartyCategoryView[]> {
    return this.categoriesService.list(user, language);
  }

  @Get('history')
  history(@CurrentUser() user: AuthUser): Promise<CounterpartyCategoryHistoryEntry[]> {
    return this.categoriesService.history(user);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCounterpartyCategoryDto,
    @Lang() language: Language,
  ): Promise<CounterpartyCategoryView> {
    return this.categoriesService.create(user, dto, language);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCounterpartyCategoryDto,
  ): Promise<CounterpartyCategoryView> {
    return this.categoriesService.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.categoriesService.remove(user, id);
  }
}
