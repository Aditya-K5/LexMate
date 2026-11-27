import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { TaskPriority, TaskStatus } from '@prisma/client';

export class QueryTasksDto {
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
  @IsEnum(TaskStatus, {
    message: 'Status must be PENDING, IN_PROGRESS, COMPLETED, or CANCELLED',
  })
  status?: TaskStatus;

  @IsOptional()
  @IsEnum(TaskPriority, {
    message: 'Priority must be LOW, MEDIUM, HIGH, or URGENT',
  })
  priority?: TaskPriority;

  @IsOptional()
  @IsUUID(undefined, { message: 'Case ID must be a valid UUID' })
  caseId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Assignee ID must be a valid UUID' })
  assignedToId?: string;

  @IsOptional()
  @IsIn(['overdue', 'today', 'upcoming'])
  dueFilter?: 'overdue' | 'today' | 'upcoming';
}
