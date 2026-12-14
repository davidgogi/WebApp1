import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import { AppModuleName } from '../../../companies/app-module.enum.js';
import { EmployeeRole } from '../employee-role.enum.js';

export class EmployeeModuleDto {
  @IsEnum(AppModuleName)
  module!: AppModuleName;

  @IsOptional()
  @IsEnum(EmployeeRole)
  role?: EmployeeRole | null;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  workplaceIds?: string[];
}

export class SetEmployeeModulesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EmployeeModuleDto)
  modules!: EmployeeModuleDto[];
}
