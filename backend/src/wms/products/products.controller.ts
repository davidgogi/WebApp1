import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { ADMIN_ROLES, atLeast, UserRole } from '../../auth/user-role.enum.js';
import { XLSX_TYPE, XLSX_UPLOAD } from '../../common/xlsx.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { ProductExcelService, ProductImportReport } from './product-excel.service.js';
import { ProductOption, ProductsService } from './products.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { Product } from './product.entity.js';
import { Lang } from '../../common/i18n/translate.js';
import type { Language } from '../../common/i18n/translate.js';

@Controller('products')
@Access(AppModuleName.WMS)
@Roles(...ADMIN_ROLES)
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly excelService: ProductExcelService,
  ) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser): Promise<Product[]> {
    return this.productsService.findAll(user);
  }

  @Get('options')
  @Roles(...atLeast(UserRole.MANAGER))
  options(@CurrentUser() user: AuthUser): Promise<ProductOption[]> {
    return this.productsService.options(user);
  }

  @Get('export')
  async export(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<StreamableFile> {
    return new StreamableFile(await this.excelService.export(user, language), {
      type: XLSX_TYPE,
      disposition: 'attachment; filename="products.xlsx"',
    });
  }

  @Get('import/template')
  @Roles(...ADMIN_ROLES)
  async importTemplate(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<StreamableFile> {
    return new StreamableFile(await this.excelService.template(user, language), {
      type: XLSX_TYPE,
      disposition: 'attachment; filename="products-template.xlsx"',
    });
  }

  @Post('import/check')
  @Roles(...ADMIN_ROLES)
  @UseInterceptors(FileInterceptor('file', XLSX_UPLOAD))
  checkImport(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ProductImportReport> {
    return this.excelService.check(user, file);
  }

  @Post('import')
  @Roles(...ADMIN_ROLES)
  @UseInterceptors(FileInterceptor('file', XLSX_UPLOAD))
  import(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ProductImportReport> {
    return this.excelService.import(user, file);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Product> {
    return this.productsService.findOne(user, id);
  }

  @Post()
  @Roles(...ADMIN_ROLES)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProductDto): Promise<Product> {
    return this.productsService.create(user, dto);
  }

  @Patch(':id')
  @Roles(...ADMIN_ROLES)
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateProductDto): Promise<Product> {
    return this.productsService.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(...ADMIN_ROLES)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.productsService.remove(user, id);
  }
}
