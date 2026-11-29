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
import { HearingsService } from './hearings.service';
import { CreateHearingDto } from './dto/create-hearing.dto';
import { UpdateHearingDto } from './dto/update-hearing.dto';
import { QueryHearingsDto } from './dto/query-hearings.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

@Controller('hearings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class HearingsController {
  constructor(private readonly hearingsService: HearingsService) {}

  @RequirePermissions(Permission.HEARING_READ)
  @Get()
  async findAll(@CurrentTenant() organizationId: string, @Query() query: QueryHearingsDto) {
    return this.hearingsService.findAll(organizationId, query);
  }

  @RequirePermissions(Permission.HEARING_READ)
  @Get('calendar')
  async findCalendar(
    @CurrentTenant() organizationId: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.hearingsService.findCalendarEvents(organizationId, fromDate, toDate);
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.hearingsService.getStatus();
  }

  @RequirePermissions(Permission.HEARING_READ)
  @Get(':id')
  async findOne(
    @CurrentTenant() organizationId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.hearingsService.findOne(organizationId, id);
  }

  @RequirePermissions(Permission.HEARING_CREATE)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateHearingDto,
  ) {
    return this.hearingsService.create(organizationId, userId, dto);
  }

  @RequirePermissions(Permission.HEARING_UPDATE)
  @Patch(':id')
  async update(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: UpdateHearingDto,
  ) {
    return this.hearingsService.update(organizationId, userId, id, dto);
  }

  @RequirePermissions(Permission.HEARING_DELETE)
  @Delete(':id')
  async remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.hearingsService.remove(organizationId, userId, id);
  }
}
