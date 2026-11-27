import { IsEnum, IsIn, IsOptional, IsUUID } from 'class-validator';
import { CaseStatus } from '@prisma/client';
import { SearchPaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const CASE_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'nextHearingDate',
  'title',
  'caseNumber',
] as const;

export type CaseSortField = (typeof CASE_SORT_FIELDS)[number];

export class QueryCasesDto extends SearchPaginationQueryDto {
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
