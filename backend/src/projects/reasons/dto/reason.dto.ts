import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ReasonKind, ReasonStatus } from '../request-reason.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateReasonDto {
  @IsEnum(ReasonKind)
  kind!: ReasonKind;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the reason' })
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsEnum(ReasonStatus)
  status?: ReasonStatus;
}

export class UpdateReasonDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the reason' })
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsEnum(ReasonStatus)
  status?: ReasonStatus;
}

export class ReorderReasonsDto {
  @IsEnum(ReasonKind)
  kind!: ReasonKind;

  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  ids!: string[];
}
