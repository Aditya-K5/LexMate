import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentStatus } from '@prisma/client';

export class CreatePaymentDto {
  @IsUUID(undefined, { message: 'Client ID must be a valid UUID' })
  clientId!: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Amount must be a valid number' })
  @Min(0.01, { message: 'Amount must be greater than zero' })
  amount!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Paid amount must be a valid number' })
  @Min(0, { message: 'Paid amount cannot be negative' })
  paidAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency?: string;

  @IsOptional()
  @IsEnum(PaymentStatus, {
    message: 'Status must be PENDING, PARTIAL, PAID, OVERDUE, or REFUNDED',
  })
  status?: PaymentStatus;

  @IsOptional()
  @IsDateString({}, { message: 'Due date must be a valid ISO date string' })
  dueDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Paid date must be a valid ISO date string' })
  paidAt?: string;

  @IsOptional()
  @IsString()
  invoiceNumber?: string;
}
