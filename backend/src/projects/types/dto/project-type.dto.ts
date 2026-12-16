import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ProjectTypeStatus } from '../project-type.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateProjectTypeDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the type name' })
  @MaxLength(100)
  name!: string;
}

export class UpdateProjectTypeDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the type name' })
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEnum(ProjectTypeStatus)
  status?: ProjectTypeStatus;
}
