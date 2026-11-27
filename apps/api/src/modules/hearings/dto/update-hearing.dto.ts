import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { HearingStatus } from '@prisma/client';

export class UpdateHearingDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Hearing title must be at least 2 characters long' })
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Court cannot be empty' })
  court?: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  courtroom?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  judge?: string | null;

  @IsOptional()
  @IsDateString({}, { message: 'Hearing date must be a valid ISO date string' })
  date?: string;

  @IsOptional()
  @IsEnum(HearingStatus, {
    message: 'Status must be SCHEDULED, ADJOURNED, COMPLETED, or CANCELLED',
  })
  status?: HearingStatus;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  purpose?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  outcome?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsDateString({}, { message: 'Next hearing date must be a valid ISO date string' })
  nextHearingDate?: string | null;
}
