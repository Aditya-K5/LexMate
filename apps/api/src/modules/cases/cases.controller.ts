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
import { CasesService } from './cases.service';
import { CreateCaseDto } from './dto/create-case.dto';
import { CreateTimelineEventDto } from './dto/create-timeline-event.dto';
import { UpdateCaseDto } from './dto/update-case.dto';
import { QueryCasesDto } from './dto/query-cases.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

@Controller('cases')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  @RequirePermissions(Permission.CASE_READ)
  @Get()
  async findAll(@CurrentTenant() organizationId: string, @Query() query: QueryCasesDto) {
    return this.casesService.findAll(organizationId, query);
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.casesService.getStatus();
  }

  @RequirePermissions(Permission.CASE_READ)
  @Get('next-number')
  async getNextCaseNumber(@CurrentTenant() organizationId: string) {
    return this.casesService.getNextCaseNumber(organizationId);
  }

  @RequirePermissions(Permission.CASE_READ)
  @Get(':id')
  async findOne(
    @CurrentTenant() organizationId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.casesService.findOne(organizationId, id);
  }

  @RequirePermissions(Permission.CASE_CREATE)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCaseDto,
  ) {
    return this.casesService.create(organizationId, userId, dto);
  }

  @RequirePermissions(Permission.CASE_UPDATE)
  @Patch(':id')
  async update(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: UpdateCaseDto,
  ) {
    return this.casesService.update(organizationId, userId, id, dto);
  }

  @RequirePermissions(Permission.CASE_UPDATE)
  @Post(':id/timeline')
  @HttpCode(HttpStatus.CREATED)
  async addTimelineEvent(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: CreateTimelineEventDto,
  ) {
    return this.casesService.addTimelineEvent(organizationId, userId, id, dto);
  }

  @RequirePermissions(Permission.CASE_DELETE)
  @Delete(':id')
  async remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.casesService.remove(organizationId, userId, id);
  }
}

