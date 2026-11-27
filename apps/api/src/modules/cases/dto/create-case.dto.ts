import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { CaseStatus } from '@prisma/client';

export class CreateCaseDto {
  @IsUUID(undefined, { message: 'Client ID must be a valid UUID' })
  clientId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Case number is required' })
  caseNumber!: string;

  @IsString()
  @IsNotEmpty({ message: 'Case type is required' })
  caseType!: string;

  @IsString()
  @IsNotEmpty({ message: 'Court is required' })
  court!: string;

  @IsOptional()
  @IsString()
  judge?: string;

  @IsString()
  @MinLength(3, { message: 'Title must be at least 3 characters long' })
  title!: string;

  @IsOptional()
  @IsString()
  summary?: string;

  @IsOptional()
  @IsEnum(CaseStatus, {
    message: 'Status must be ACTIVE, PENDING, DISPOSED, APPEALED, or ARCHIVED',
  })
  status?: CaseStatus;

  @IsOptional()
  @IsDateString({}, { message: 'Next hearing date must be a valid ISO date string' })
  nextHearingDate?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Assigned lawyer ID must be a valid UUID' })
  assignedLawyerId?: string;
}
