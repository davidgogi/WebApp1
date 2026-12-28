import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ProjectPriority } from '../project-priority.enum.js';
import { ProjectStatus } from '../project-status.enum.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const blankToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const given = (_: object, value: unknown) => value !== undefined && value !== null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BUDGET = 'The estimated budget is 0 or more with at most 2 decimals';
const GUESTS = 'The number of guests is a whole number, 0 or more';

class ProjectFieldsDto {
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
  @IsUUID('all', { message: 'Choose a manager' })
  managerId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  assistantIds?: string[];

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @IsOptional()
  @IsEnum(ProjectPriority)
  priority?: ProjectPriority;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid end date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid end date' })
  endDate?: string | null;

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
  cancelReason?: string | null;
}

export class CreateProjectDto extends ProjectFieldsDto {
  @IsOptional()
  @IsUUID('all', { message: 'Choose a request' })
  requestId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'Choose an active template' })
  templateId?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the project name' })
  @MaxLength(200)
  name!: string;

  @IsUUID('all', { message: 'Choose the project type' })
  typeId!: string;

  @Matches(DATE, { message: 'Enter the start date' })
  @IsISO8601({ strict: true }, { message: 'Enter the start date' })
  startDate!: string;
}

export class UpdateProjectDto extends ProjectFieldsDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the project name' })
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsUUID('all', { message: 'Choose the project type' })
  typeId?: string;

  @IsOptional()
  @Matches(DATE, { message: 'Enter the start date' })
  @IsISO8601({ strict: true }, { message: 'Enter the start date' })
  startDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number;

  @IsOptional()
  @IsBoolean()
  moveStages?: boolean;
}

export class AddMemberDto {
  @IsUUID('all', { message: 'Choose an employee' })
  employeeId!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the role on the project' })
  @MaxLength(100)
  role!: string;
}

export class ProjectStageDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the stage name' })
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  startDate?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  endDate?: string | null;
}

export class TaskStageDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the stage name' })
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  startDate?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsUUID('all', { message: 'Choose the stage' })
  afterStageId?: string | null;

  @IsOptional()
  @ValidateIf(given)
  @Type(() => Number)
  @IsInt({ message: 'Enter the days, from 0 to 365' })
  @Min(0, { message: 'Enter the days, from 0 to 365' })
  @Max(365, { message: 'Enter the days, from 0 to 365' })
  afterDays?: number | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  endDate?: string | null;

  @IsOptional()
  @ValidateIf(given)
  @Type(() => Number)
  @IsInt({ message: 'Enter the duration, from 1 to 365 days' })
  @Min(1, { message: 'Enter the duration, from 1 to 365 days' })
  @Max(365, { message: 'Enter the duration, from 1 to 365 days' })
  durationDays?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}

export class TaskStageOrderDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  ids!: string[];
}
