import {
  Body,
  Controller,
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
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { RecordPaymentDto, UpdatePaymentDto } from './dto/update-payment.dto';
import { QueryPaymentsDto } from './dto/query-payments.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

@Controller('payments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @RequirePermissions(Permission.PAYMENT_READ)
  @Get()
  async findAll(@CurrentTenant() organizationId: string, @Query() query: QueryPaymentsDto) {
    return this.paymentsService.findAll(organizationId, query);
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.paymentsService.getStatus();
  }

  @RequirePermissions(Permission.PAYMENT_READ)
  @Get(':id')
  async findOne(
    @CurrentTenant() organizationId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.paymentsService.findOne(organizationId, id);
  }

  @RequirePermissions(Permission.PAYMENT_CREATE)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.paymentsService.create(organizationId, userId, dto);
  }

  @RequirePermissions(Permission.PAYMENT_UPDATE)
  @Patch(':id')
  async update(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: UpdatePaymentDto,
  ) {
    return this.paymentsService.update(organizationId, userId, id, dto);
  }

  @RequirePermissions(Permission.PAYMENT_UPDATE)
  @Post(':id/record')
  async recordPayment(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.paymentsService.recordPayment(organizationId, userId, id, dto);
  }
}
