import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES, UserRole, atLeast } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import {
  CreateDocumentTypeDto,
  CreateExpenseCategoryDto,
  UpdateDocumentTypeDto,
  UpdateExpenseCategoryDto,
} from './dto/expense-setup.dto.js';
import {
  DocumentTypeView,
  ExpenseCategoryView,
  ExpenseSetupHistoryEntry,
  ExpenseSetupService,
} from './expense-setup.service.js';

@Controller('document-types')
@Access(AppModuleName.PROJECTS)
@Roles(...ADMIN_ROLES)
export class DocumentTypesController {
  constructor(private readonly service: ExpenseSetupService) {}

  @Get()
  @Roles(...atLeast(UserRole.MANAGER))
  list(@CurrentUser() user: AuthUser): Promise<DocumentTypeView[]> {
    return this.service.documentTypes(user);
  }

  @Get('history')
  @Roles(...atLeast(UserRole.MANAGER))
  history(@CurrentUser() user: AuthUser): Promise<ExpenseSetupHistoryEntry[]> {
    return this.service.history(user, 'project_document_type');
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDocumentTypeDto): Promise<DocumentTypeView> {
    return this.service.createDocumentType(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentTypeDto,
  ): Promise<DocumentTypeView> {
    return this.service.updateDocumentType(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.service.removeDocumentType(user, id);
  }
}

@Controller('expense-categories')
@Access(AppModuleName.PROJECTS)
@Roles(...ADMIN_ROLES)
export class ExpenseCategoriesController {
  constructor(private readonly service: ExpenseSetupService) {}

  @Get()
  @Roles(...atLeast(UserRole.MANAGER))
  list(@CurrentUser() user: AuthUser): Promise<ExpenseCategoryView[]> {
    return this.service.categories(user);
  }

  @Get('history')
  @Roles(...atLeast(UserRole.MANAGER))
  history(@CurrentUser() user: AuthUser): Promise<ExpenseSetupHistoryEntry[]> {
    return this.service.history(user, 'project_expense_category');
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExpenseCategoryDto): Promise<ExpenseCategoryView> {
    return this.service.createCategory(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseCategoryDto,
  ): Promise<ExpenseCategoryView> {
    return this.service.updateCategory(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.service.removeCategory(user, id);
  }
}
