import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { TeamMemberDto } from '../../teams/dto/project-team.dto.js';
import { ProjectTemplateStatus } from '../project-template.entity.js';
import { StageRule } from '../stage-rules.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const given = (_: object, value: unknown) => value !== undefined && value !== null;

export class StageDateDto {
  @IsEnum(StageRule)
  rule!: StageRule;

  @IsOptional()
  @ValidateIf(given)
  @IsInt({ message: 'Enter the days, from 0 to 365' })
  days?: number | null;

  @IsOptional()
  @ValidateIf(given)
  @IsInt({ message: 'Choose the stage' })
  stage?: number | null;
}

export class TemplateStageDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the stage name' })
  @MaxLength(100)
  name!: string;

  @ValidateNested()
  @Type(() => StageDateDto)
  start!: StageDateDto;

  @ValidateNested()
  @Type(() => StageDateDto)
  end!: StageDateDto;
}

export class SaveProjectTemplateDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the template name' })
  @MaxLength(150)
  name!: string;

  @IsUUID('all', { message: 'Choose the project type' })
  typeId!: string;

  @IsOptional()
  @IsEnum(ProjectTemplateStatus)
  status?: ProjectTemplateStatus;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TeamMemberDto)
  members!: TeamMemberDto[];

  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true, message: 'Choose the team' })
  teamIds!: string[];

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TemplateStageDto)
  stages!: TemplateStageDto[];
}

export class TemplateStatusDto {
  @IsEnum(ProjectTemplateStatus)
  status!: ProjectTemplateStatus;
}
