import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ProjectTeamStatus } from '../project-team.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

export class TeamMemberDto {
  @IsUUID('all', { message: 'Choose the employee' })
  employeeId!: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  role?: string | null;
}

export class SaveProjectTeamDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the team name' })
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsEnum(ProjectTeamStatus)
  status?: ProjectTeamStatus;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TeamMemberDto)
  members!: TeamMemberDto[];
}

export class TeamStatusDto {
  @IsEnum(ProjectTeamStatus)
  status!: ProjectTeamStatus;
}
