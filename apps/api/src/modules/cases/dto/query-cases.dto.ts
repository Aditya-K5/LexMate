import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { CaseStatus } from '@prisma/client';

export const CASE_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'nextHearingDate',
  'title',
  'caseNumber',
] as const;

export type CaseSortField = (typeof CASE_SORT_FIELDS)[number];

export class QueryCasesDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(CaseStatus, {
    message: 'Status must be ACTIVE, PENDING, DISPOSED, APPEALED, or ARCHIVED',
  })
  status?: CaseStatus;

  @IsOptional()
  @IsUUID(undefined, { message: 'Client ID must be a valid UUID' })
  clientId?: string;

  @IsOptional()
  @IsIn(CASE_SORT_FIELDS, { message: `sortBy must be one of: ${CASE_SORT_FIELDS.join(', ')}` })
  sortBy?: CaseSortField = 'createdAt';

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'sortOrder must be asc or desc' })
  sortOrder?: 'asc' | 'desc' = 'desc';
}
