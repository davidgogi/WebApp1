import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentTypesController, ExpenseCategoriesController } from './expense-setup.controller.js';
import { ProjectDocumentType, ProjectExpenseCategory, ProjectExpenseCategoryDocument } from './expense-setup.entity.js';
import { ExpenseSetupService } from './expense-setup.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ProjectDocumentType, ProjectExpenseCategory, ProjectExpenseCategoryDocument])],
  controllers: [DocumentTypesController, ExpenseCategoriesController],
  providers: [ExpenseSetupService],
})
export class ProjectExpenseSetupSubmodule {}
