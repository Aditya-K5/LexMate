import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaymentStatus } from '@prisma/client';

export class UpdatePaymentDto {
  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Amount must be greater than zero' })
  amount?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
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
  @ValidateIf((_object, value) => value !== null)
  @IsDateString({}, { message: 'Due date must be a valid ISO date string' })
  dueDate?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsDateString({}, { message: 'Paid date must be a valid ISO date string' })
  paidAt?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  invoiceNumber?: string | null;
}

export class RecordPaymentDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Payment amount must be greater than zero' })
  paymentAmount!: number;

  @IsOptional()
  @IsDateString({}, { message: 'Paid date must be a valid ISO date string' })
  paidAt?: string;
}
