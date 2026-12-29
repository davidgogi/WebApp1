import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ExpenseSettingStatus } from '../expense-setup.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateDocumentTypeDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the name' })
  @MaxLength(100)
  name!: string;
}

export class UpdateDocumentTypeDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the name' })
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEnum(ExpenseSettingStatus)
  status?: ExpenseSettingStatus;
}

export class CreateExpenseCategoryDto extends CreateDocumentTypeDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  documentTypeIds?: string[];
}

export class UpdateExpenseCategoryDto extends UpdateDocumentTypeDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  documentTypeIds?: string[];
}
