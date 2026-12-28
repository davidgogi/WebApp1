import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsInt,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { TaskPriority, TaskStatus } from '../task-status.enum.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
const given = (_: object, value: unknown) => value !== undefined && value !== null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type DependencyKind = 'waits_for' | 'blocks';

export class DependencyDto {
  @IsUUID('all', { message: 'Choose a task' })
  taskId!: string;

  @IsIn(['waits_for', 'blocks'])
  kind!: DependencyKind;
}

class SubtaskFieldsDto {
  @IsOptional()
  @ValidateIf(given)
  @IsUUID('all', { message: 'Choose a team member' })
  assigneeId?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  dueDate?: string | null;

  @IsOptional()
  @ValidateIf(given)
  @IsEnum(TaskPriority)
  priority?: TaskPriority | null;

  @IsOptional()
  @IsBoolean()
  done?: boolean;
}

export class CreateSubtaskDto extends SubtaskFieldsDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the subtask name' })
  @MaxLength(200)
  name!: string;
}

export class UpdateSubtaskDto extends SubtaskFieldsDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the subtask name' })
  @MaxLength(200)
  name?: string;
}

class TaskFieldsDto {
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @ValidateIf(given)
  @IsEnum(TaskPriority)
  priority?: TaskPriority | null;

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
  dueDate?: string | null;

  @IsOptional()
  @ValidateIf(given)
  @IsUUID('all', { message: 'Choose the stage' })
  stageId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  assigneeIds?: string[];
}

export class CreateTaskDto extends TaskFieldsDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the task name' })
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateSubtaskDto)
  subtasks?: CreateSubtaskDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DependencyDto)
  dependencies?: DependencyDto[];
}

export class UpdateTaskDto extends TaskFieldsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the task name' })
  @MaxLength(200)
  name?: string;
}

export class CommentDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Write a comment' })
  @MaxLength(5000)
  text!: string;
}

export class RestoreTaskDto {
  @IsUUID()
  id!: string;

  @IsInt()
  @Min(1)
  version!: number;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  startDate!: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  dueDate!: string | null;
}

export class RestoreSubtaskDto {
  @IsUUID()
  id!: string;

  @IsUUID()
  taskId!: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf(given)
  @Matches(DATE, { message: 'Enter a valid date' })
  dueDate!: string | null;
}

export class RestoreStageDto {
  @IsUUID()
  id!: string;

  @IsInt()
  @Min(1)
  version!: number;

  @Matches(DATE, { message: 'Enter a valid date' })
  startDate!: string;

  @Matches(DATE, { message: 'Enter a valid date' })
  endDate!: string;

  @IsOptional()
  @ValidateIf(given)
  @IsUUID()
  afterStageId!: string | null;

  @IsOptional()
  @ValidateIf(given)
  @IsInt()
  @Min(0)
  afterDays!: number | null;

  @IsOptional()
  @ValidateIf(given)
  @IsInt()
  @Min(1)
  durationDays!: number | null;
}

export class RestoreDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => RestoreTaskDto)
  tasks!: RestoreTaskDto[];

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => RestoreSubtaskDto)
  subtasks!: RestoreSubtaskDto[];

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RestoreStageDto)
  stages!: RestoreStageDto[];
}
