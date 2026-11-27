import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { HearingStatus } from '@prisma/client';
import { SearchPaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryHearingsDto extends SearchPaginationQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string;

  @IsOptional()
  @IsEnum(HearingStatus, {
    message: 'Status must be SCHEDULED, ADJOURNED, COMPLETED, or CANCELLED',
  })
  status?: HearingStatus;

  @IsOptional()
  @IsDateString({}, { message: 'date must be a valid ISO date string' })
  date?: string;

  @IsOptional()
  @IsDateString({}, { message: 'fromDate must be a valid ISO date string' })
  fromDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'toDate must be a valid ISO date string' })
  toDate?: string;
}
