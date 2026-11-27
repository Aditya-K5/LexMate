import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaymentStatus } from '@prisma/client';
import { SearchPaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryPaymentsDto extends SearchPaginationQueryDto {
  @IsOptional()
  @IsEnum(PaymentStatus, {
    message: 'Status must be PENDING, PARTIAL, PAID, OVERDUE, or REFUNDED',
  })
  status?: PaymentStatus;

  @IsOptional()
  @IsUUID(undefined, { message: 'Client ID must be a valid UUID' })
  clientId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string;
}
