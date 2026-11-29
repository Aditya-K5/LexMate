import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Permission } from '@kanoondeck/types';
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { QueryTasksDto } from './dto/query-tasks.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

@Controller('tasks')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @RequirePermissions(Permission.TASK_READ)
  @Get()
  async findAll(@CurrentTenant() organizationId: string, @Query() query: QueryTasksDto) {
    return this.tasksService.findAll(organizationId, query);
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.tasksService.getStatus();
  }

  @RequirePermissions(Permission.TASK_READ)
  @Get(':id')
  async findOne(
    @CurrentTenant() organizationId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.tasksService.findOne(organizationId, id);
  }

  @RequirePermissions(Permission.TASK_CREATE)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateTaskDto,
  ) {
    return this.tasksService.create(organizationId, userId, dto);
  }

  @RequirePermissions(Permission.TASK_UPDATE)
  @Patch(':id')
  async update(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.update(organizationId, userId, id, dto);
  }

  @RequirePermissions(Permission.TASK_DELETE)
  @Delete(':id')
  async remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.tasksService.remove(organizationId, userId, id);
  }
}
