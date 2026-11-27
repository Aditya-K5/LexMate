import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { HearingStatus } from '@prisma/client';

export class CreateHearingDto {
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId!: string;

  @IsString()
  @MinLength(2, { message: 'Hearing title must be at least 2 characters long' })
  title!: string;

  @IsString()
  @IsNotEmpty({ message: 'Court is required' })
  court!: string;

  @IsOptional()
  @IsString()
  courtroom?: string;

  @IsOptional()
  @IsString()
  judge?: string;

  @IsDateString({}, { message: 'Hearing date must be a valid ISO date string' })
  date!: string;

  @IsOptional()
  @IsEnum(HearingStatus, {
    message: 'Status must be SCHEDULED, ADJOURNED, COMPLETED, or CANCELLED',
  })
  status?: HearingStatus;

  @IsOptional()
  @IsString()
  purpose?: string;

  @IsOptional()
  @IsString()
  outcome?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Next hearing date must be a valid ISO date string' })
  nextHearingDate?: string;
}
