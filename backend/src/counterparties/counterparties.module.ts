import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Receipt } from '../wms/receipts/receipt.entity.js';
import { Product } from '../wms/products/product.entity.js';
import { Project } from '../projects/projects/project.entity.js';
import { CounterpartyBankAccount } from './counterparty-bank-account.entity.js';
import { CounterpartyBankAccountsService } from './counterparty-bank-accounts.service.js';
import { CounterpartyContact } from './counterparty-contact.entity.js';
import { CounterpartyDocument } from './counterparty-document.entity.js';
import { CounterpartyDocumentsService } from './counterparty-documents.service.js';
import { Counterparty } from './counterparty.entity.js';
import { CounterpartyCategory } from './categories/counterparty-category.entity.js';
import { CounterpartyCategoriesController } from './categories/counterparty-categories.controller.js';
import { CounterpartyCategoriesService } from './categories/counterparty-categories.service.js';
import { CounterpartiesController } from './counterparties.controller.js';
import { CounterpartiesService } from './counterparties.service.js';
import { CounterpartyExcelService } from './counterparty-excel.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Counterparty, CounterpartyCategory, CounterpartyContact, CounterpartyDocument, CounterpartyBankAccount, Product, Receipt, Project])],
  controllers: [CounterpartiesController, CounterpartyCategoriesController],
  providers: [CounterpartiesService, CounterpartyCategoriesService, CounterpartyExcelService, CounterpartyDocumentsService, CounterpartyBankAccountsService],
  exports: [CounterpartiesService],
})
export class CounterpartiesModule {}
