import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { CounterpartyCategoryStatus } from '../counterparty-category.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateCounterpartyCategoryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the category name' })
  @MaxLength(100)
  name!: string;
}

export class UpdateCounterpartyCategoryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the category name' })
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEnum(CounterpartyCategoryStatus)
  status?: CounterpartyCategoryStatus;
}
