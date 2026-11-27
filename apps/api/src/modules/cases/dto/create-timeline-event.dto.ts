import { TimelineEventType } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateTimelineEventDto {
  @IsString()
  @MinLength(2, { message: 'Timeline title must be at least 2 characters long' })
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Date must be a valid ISO date string' })
  date?: string;

  @IsOptional()
  @IsEnum(TimelineEventType, {
    message: 'Type must be HEARING, FILING, ORDER, MEETING, or NOTE',
  })
  type?: TimelineEventType;
}
