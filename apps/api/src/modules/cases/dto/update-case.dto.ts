import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { CaseStatus } from '@prisma/client';

export class UpdateCaseDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'Client ID must be a valid UUID' })
  clientId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Case number cannot be empty' })
  caseNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Case type cannot be empty' })
  caseType?: string;

  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Court cannot be empty' })
  court?: string;

  @IsOptional()
  @IsString()
  judge?: string;

  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Title must be at least 3 characters long' })
  title?: string;

  @IsOptional()
  @IsString()
  summary?: string;

  @IsOptional()
  @IsEnum(CaseStatus, {
    message: 'Status must be ACTIVE, PENDING, DISPOSED, APPEALED, or ARCHIVED',
  })
  status?: CaseStatus;

  /**
   * Passing null explicitly clears the stored next hearing date.
   */
  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsDateString({}, { message: 'Next hearing date must be a valid ISO date string' })
  nextHearingDate?: string | null;

  @IsOptional()
  @IsUUID(undefined, { message: 'Assigned lawyer ID must be a valid UUID' })
  assignedLawyerId?: string;
}
