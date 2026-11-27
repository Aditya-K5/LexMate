import { IsEnum, IsIn, IsOptional, IsUUID } from 'class-validator';
import { TaskPriority, TaskStatus } from '@prisma/client';
import { SearchPaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryTasksDto extends SearchPaginationQueryDto {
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
