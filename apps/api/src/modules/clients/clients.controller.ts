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
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { QueryClientsDto } from './dto/query-clients.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

@Controller('clients')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @RequirePermissions(Permission.CLIENT_READ)
  @Get()
  async findAll(@CurrentTenant() organizationId: string, @Query() query: QueryClientsDto) {
    return this.clientsService.findAll(organizationId, query);
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.clientsService.getStatus();
  }

  @RequirePermissions(Permission.CLIENT_READ)
  @Get(':id')
  async findOne(
    @CurrentTenant() organizationId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.clientsService.findOne(organizationId, id);
  }

  @RequirePermissions(Permission.CLIENT_CREATE)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateClientDto,
  ) {
    return this.clientsService.create(organizationId, userId, dto);
  }

  @RequirePermissions(Permission.CLIENT_UPDATE)
  @Patch(':id')
  async update(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: UpdateClientDto,
  ) {
    return this.clientsService.update(organizationId, userId, id, dto);
  }

  @RequirePermissions(Permission.CLIENT_DELETE)
  @Delete(':id')
  async remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.clientsService.remove(organizationId, userId, id);
  }
}
