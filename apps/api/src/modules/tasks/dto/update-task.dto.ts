import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { TaskPriority, TaskStatus } from '@prisma/client';

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Task title must be at least 2 characters long' })
  title?: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  description?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID(undefined, { message: 'Assignee ID must be a valid UUID' })
  assignedToId?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsDateString({}, { message: 'Due date must be a valid ISO date string' })
  dueDate?: string | null;

  @IsOptional()
  @IsEnum(TaskPriority, {
    message: 'Priority must be LOW, MEDIUM, HIGH, or URGENT',
  })
  priority?: TaskPriority;

  @IsOptional()
  @IsEnum(TaskStatus, {
    message: 'Status must be PENDING, IN_PROGRESS, COMPLETED, or CANCELLED',
  })
  status?: TaskStatus;
}
