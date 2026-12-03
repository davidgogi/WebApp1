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
import { ADMIN_ROLES } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { ManagerOption, WarehouseOption, WarehousesService } from './warehouses.service.js';
import { XLSX_TYPE, XLSX_UPLOAD } from '../../common/xlsx.js';
import { WarehouseExcelService, WarehouseImportReport } from './warehouse-excel.service.js';
import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';
import { Warehouse } from './warehouse.entity.js';
import { Lang } from '../../common/i18n/translate.js';
import type { Language } from '../../common/i18n/translate.js';

@Controller('warehouses')
@Access(AppModuleName.WMS)
export class WarehousesController {
  constructor(
    private readonly warehousesService: WarehousesService,
    private readonly excelService: WarehouseExcelService,
  ) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser): Promise<Warehouse[]> {
    return this.warehousesService.findAll(user);
  }

  @Get('options')
  options(@CurrentUser() user: AuthUser): Promise<WarehouseOption[]> {
    return this.warehousesService.options(user);
  }

  @Get('manager-options')
  @Roles(...ADMIN_ROLES)
  managerOptions(@CurrentUser() user: AuthUser): Promise<ManagerOption[]> {
    return this.warehousesService.managerOptions(user);
  }

  @Get('export')
  async export(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<StreamableFile> {
    return new StreamableFile(await this.excelService.export(user, language), {
      type: XLSX_TYPE,
      disposition: 'attachment; filename="warehouses.xlsx"',
    });
  }

  @Get('import/template')
  @Roles(...ADMIN_ROLES)
  async importTemplate(@CurrentUser() user: AuthUser, @Lang() language: Language): Promise<StreamableFile> {
    return new StreamableFile(await this.excelService.template(user, language), {
      type: XLSX_TYPE,
      disposition: 'attachment; filename="warehouses-template.xlsx"',
    });
  }

  @Post('import/check')
  @Roles(...ADMIN_ROLES)
  @UseInterceptors(FileInterceptor('file', XLSX_UPLOAD))
  checkImport(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<WarehouseImportReport> {
    return this.excelService.check(user, file);
  }

  @Post('import')
  @Roles(...ADMIN_ROLES)
  @UseInterceptors(FileInterceptor('file', XLSX_UPLOAD))
  import(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<WarehouseImportReport> {
    return this.excelService.import(user, file);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<Warehouse> {
    return this.warehousesService.findOne(user, id);
  }

  @Post()
  @Roles(...ADMIN_ROLES)
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateWarehouseDto,
  ): Promise<Warehouse> {
    return this.warehousesService.create(user, dto);
  }

  @Patch(':id')
  @Roles(...ADMIN_ROLES)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseDto,
  ): Promise<Warehouse> {
    return this.warehousesService.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(...ADMIN_ROLES)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.warehousesService.remove(user, id);
  }
}
