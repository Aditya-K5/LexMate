import { BadRequestException, Injectable } from '@nestjs/common';
import { NotificationType, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertCaseInOrg,
  assertClientInOrg,
  assertOrgOwnership,
  mapPrismaKnownError,
  writeAuditLog,
} from '../../common/utils/tenant-helpers';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { RecordPaymentDto, UpdatePaymentDto } from './dto/update-payment.dto';
import { QueryPaymentsDto } from './dto/query-payments.dto';

const PAYMENT_INCLUDE = {
  client: { select: { id: true, name: true, email: true, phone: true } },
  case: { select: { id: true, title: true, caseNumber: true } },
} satisfies Prisma.PaymentInclude;

@Injectable()
export class PaymentsService {
  constructor(protected readonly prisma: PrismaService) {}

  async findAll(organizationId: string, query: QueryPaymentsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.PaymentWhereInput = { organizationId };

    if (query.status) where.status = query.status;
    if (query.clientId) where.clientId = query.clientId;
    if (query.caseId) where.caseId = query.caseId;

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search, mode: 'insensitive' } },
        { client: { is: { name: { contains: search, mode: 'insensitive' } } } },
        { case: { is: { title: { contains: search, mode: 'insensitive' } } } },
        { case: { is: { caseNumber: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const [total, payments, allOrgPayments] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }],
        include: PAYMENT_INCLUDE,
      }),
      this.prisma.payment.findMany({
        where: { organizationId },
        select: { amount: true, paidAmount: true, currency: true, status: true },
      }),
    ]);

    const summary = allOrgPayments.reduce(
      (acc, item) => {
        const amt = Number(item.amount);
        const paid = Number(item.paidAmount);
        if (item.status !== PaymentStatus.REFUNDED) {
          acc.totalAmount += amt;
          acc.totalCollected += paid;
          acc.totalPending += Math.max(amt - paid, 0);
        }
        if (item.status === PaymentStatus.OVERDUE) {
          acc.overdueCount += 1;
        }
        return acc;
      },
      {
        totalAmount: 0,
        totalCollected: 0,
        totalPending: 0,
        overdueCount: 0,
        currency: allOrgPayments[0]?.currency ?? 'INR',
      },
    );

    return {
      data: payments.map((p) => this.serializePayment(p)),
      summary,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(organizationId: string, paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: PAYMENT_INCLUDE,
    });

    const verified = assertOrgOwnership(payment, organizationId, 'Payment');
    return this.serializePayment(verified);
  }

  async create(organizationId: string, userId: string, dto: CreatePaymentDto) {
    await assertClientInOrg(this.prisma, organizationId, dto.clientId);
    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }

    const paidAmount = dto.paidAmount ?? 0;
    if (paidAmount > dto.amount) {
      throw new BadRequestException('Paid amount cannot exceed invoice amount');
    }

    const resolvedStatus = dto.status ?? this.deriveStatus(dto.amount, paidAmount, dto.dueDate);
    const invoiceNumber =
      dto.invoiceNumber?.trim() ||
      `#INV-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    try {
      const created = await this.prisma.payment.create({
        data: {
          organizationId,
          clientId: dto.clientId,
          caseId: dto.caseId ?? null,
          amount: dto.amount,
          paidAmount,
          currency: dto.currency?.trim() || 'INR',
          status: resolvedStatus,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          paidAt: dto.paidAt
            ? new Date(dto.paidAt)
            : resolvedStatus === PaymentStatus.PAID
              ? new Date()
              : null,
          invoiceNumber,
        },
        include: PAYMENT_INCLUDE,
      });

      if (resolvedStatus === PaymentStatus.PENDING || resolvedStatus === PaymentStatus.OVERDUE) {
        await this.prisma.notification
          .create({
            data: {
              organizationId,
              userId,
              type: NotificationType.PAYMENT_DUE,
              title: `Invoice ${created.invoiceNumber ?? ''}`.trim(),
              body: `${created.client.name} • ${created.currency} ${Number(created.amount).toLocaleString()}`,
              entityType: 'Payment',
              entityId: created.id,
              scheduledFor: created.dueDate,
            },
          })
          .catch(() => null);
      }

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'PAYMENT_CREATED',
        entityType: 'Payment',
        entityId: created.id,
        details: {
          invoiceNumber: created.invoiceNumber,
          amount: Number(created.amount),
          paidAmount: Number(created.paidAmount),
          status: created.status,
          clientId: created.clientId,
        },
      });

      return this.serializePayment(created);
    } catch (error) {
      throw mapPrismaKnownError(error, 'Payment');
    }
  }

  async update(organizationId: string, userId: string, paymentId: string, dto: UpdatePaymentDto) {
    const existing = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Payment');

    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }

    const nextAmount = dto.amount ?? Number(verified.amount);
    const nextPaid = dto.paidAmount ?? Number(verified.paidAmount);

    if (nextPaid > nextAmount) {
      throw new BadRequestException('Paid amount cannot exceed invoice amount');
    }

    const data: Prisma.PaymentUpdateInput = {};
    if (dto.amount !== undefined) data.amount = dto.amount;
    if (dto.paidAmount !== undefined) data.paidAmount = dto.paidAmount;
    if (dto.currency !== undefined) data.currency = dto.currency.trim();
    if (dto.invoiceNumber !== undefined) data.invoiceNumber = dto.invoiceNumber?.trim() || null;

    if (dto.caseId === null) {
      data.case = { disconnect: true };
    } else if (dto.caseId !== undefined) {
      data.case = { connect: { id: dto.caseId } };
    }

    if (dto.dueDate === null) {
      data.dueDate = null;
    } else if (dto.dueDate !== undefined) {
      data.dueDate = new Date(dto.dueDate);
    }

    if (dto.paidAt === null) {
      data.paidAt = null;
    } else if (dto.paidAt !== undefined) {
      data.paidAt = new Date(dto.paidAt);
    }

    const resolvedStatus =
      dto.status ??
      (dto.amount !== undefined || dto.paidAmount !== undefined
        ? this.deriveStatus(nextAmount, nextPaid, dto.dueDate ?? verified.dueDate?.toISOString())
        : verified.status);
    data.status = resolvedStatus;

    if (resolvedStatus === PaymentStatus.PAID && !verified.paidAt && dto.paidAt === undefined) {
      data.paidAt = new Date();
    }

    try {
      const updated = await this.prisma.payment.update({
        where: { id: paymentId },
        data,
        include: PAYMENT_INCLUDE,
      });

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'PAYMENT_UPDATED',
        entityType: 'Payment',
        entityId: updated.id,
        details: { changes: { ...dto }, previousStatus: verified.status },
      });

      return this.serializePayment(updated);
    } catch (error) {
      throw mapPrismaKnownError(error, 'Payment');
    }
  }

  /**
   * Records a partial or full payment against an existing invoice.
   */
  async recordPayment(
    organizationId: string,
    userId: string,
    paymentId: string,
    dto: RecordPaymentDto,
  ) {
    const existing = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Payment');

    const totalAmount = Number(verified.amount);
    const updatedPaid = Math.min(Number(verified.paidAmount) + dto.paymentAmount, totalAmount);
    const nextStatus = updatedPaid >= totalAmount ? PaymentStatus.PAID : PaymentStatus.PARTIAL;

    const updated = await this.prisma.payment.update({
      where: { id: paymentId },
      data: {
        paidAmount: updatedPaid,
        status: nextStatus,
        paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
      },
      include: PAYMENT_INCLUDE,
    });

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: updated.id,
      details: {
        recordedAmount: dto.paymentAmount,
        totalPaid: updatedPaid,
        status: nextStatus,
      },
    });

    return this.serializePayment(updated);
  }

  private deriveStatus(amount: number, paidAmount: number, dueDate?: string | null): PaymentStatus {
    if (paidAmount >= amount) return PaymentStatus.PAID;
    if (paidAmount > 0) return PaymentStatus.PARTIAL;
    if (dueDate && new Date(dueDate) < new Date()) return PaymentStatus.OVERDUE;
    return PaymentStatus.PENDING;
  }

  private serializePayment<T extends { amount: Prisma.Decimal; paidAmount: Prisma.Decimal }>(
    payment: T,
  ) {
    return {
      ...payment,
      amount: Number(payment.amount),
      paidAmount: Number(payment.paidAmount),
    };
  }

  getStatus() {
    return { module: 'payments', status: 'ready' };
  }
}
