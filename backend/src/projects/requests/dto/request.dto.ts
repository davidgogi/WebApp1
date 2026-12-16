import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { RequestStatus } from '../request-status.enum.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const blankToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const given = (_: object, value: unknown) => value !== undefined && value !== null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GUESTS = 'The number of guests is a whole number, 0 or more';
const BUDGET = 'The estimated budget is 0 or more with at most 2 decimals';

class RequestFieldsDto {
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsString()
  @MaxLength(40, { message: 'The code has at most 40 characters' })
  code?: string | null;

  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;

  @IsOptional()
  @ValidateIf(given)
  @IsUUID('all', { message: 'Choose a client' })
  clientId?: string | null;

  @IsOptional()
  @ValidateIf(given)
  @IsUUID('all', { message: 'Choose the initiator' })
  initiatorId?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsUUID('all', { message: 'Choose the type' })
  typeId?: string | null;

  @IsOptional()
  @IsUUID('all', { message: 'Choose the responsible person' })
  responsibleId?: string;

  @IsOptional()
  @IsEnum(RequestStatus)
  status?: RequestStatus;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid deadline' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid deadline' })
  deadline?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid event date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid event date' })
  eventDate?: string | null;

  @IsOptional()
  @ValidateIf(given)
  @Type(() => Number)
  @IsInt({ message: GUESTS })
  @Min(0, { message: GUESTS })
  @Max(1000000, { message: GUESTS })
  guests?: number | null;

  @IsOptional()
  @ValidateIf(given)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: BUDGET })
  @Min(0, { message: BUDGET })
  @Max(999999999999, { message: BUDGET })
  estimatedBudget?: number | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsString()
  @MaxLength(1000)
  clarifyNote?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^(other|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i, { message: 'Choose the reason' })
  reasonId?: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsString()
  @MaxLength(1000)
  decisionComment?: string | null;
}

export class CreateRequestDto extends RequestFieldsDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the request name' })
  @MaxLength(200)
  name!: string;
}

export class UpdateRequestDto extends RequestFieldsDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the request name' })
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number;
}
