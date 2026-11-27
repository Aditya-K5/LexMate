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
import { NotificationsService } from './notifications.service';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  async findAll(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Query() query: QueryNotificationsDto,
  ) {
    return this.notificationsService.findAll(organizationId, userId, query);
  }

  @Get('unread-count')
  async getUnreadCount(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.notificationsService.getUnreadCount(organizationId, userId);
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.notificationsService.getStatus();
  }

  @Post('sync')
  async syncReminders(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.notificationsService.syncUpcomingReminders(organizationId, userId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentTenant() organizationId: string, @Body() dto: CreateNotificationDto) {
    return this.notificationsService.create(organizationId, dto);
  }

  @Patch('read-all')
  async markAllAsRead(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.notificationsService.markAllAsRead(organizationId, userId);
  }

  @Patch(':id/read')
  async markAsRead(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.notificationsService.markAsRead(organizationId, userId, id);
  }

  @Delete(':id')
  async remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.notificationsService.remove(organizationId, userId, id);
  }
}
