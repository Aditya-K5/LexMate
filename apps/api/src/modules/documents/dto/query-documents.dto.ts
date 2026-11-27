import { IsOptional, IsString, IsUUID } from 'class-validator';
import { SearchPaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryDocumentsDto extends SearchPaginationQueryDto {
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Client ID must be a valid UUID' })
  clientId?: string;
}
