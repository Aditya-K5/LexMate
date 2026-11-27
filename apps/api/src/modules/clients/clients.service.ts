import { ConflictException, Injectable } from '@nestjs/common';
import { CaseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertOrgOwnership,
  mapPrismaKnownError,
  writeAuditLog,
} from '../../common/utils/tenant-helpers';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { QueryClientsDto } from './dto/query-clients.dto';

const CLIENT_CASE_SELECT = {
  id: true,
  title: true,
  caseNumber: true,
  court: true,
  status: true,
  nextHearingDate: true,
  createdAt: true,
} satisfies Prisma.CaseSelect;

@Injectable()
export class ClientsService {
  constructor(protected readonly prisma: PrismaService) {}

  /**
   * List clients strictly scoped to the calling organization,
   * including the number of open (non-archived) cases per client.
   */
  async findAll(organizationId: string, query: QueryClientsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ClientWhereInput = { organizationId };

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { companyName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, clients] = await Promise.all([
      this.prisma.client.count({ where }),
      this.prisma.client.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { cases: { where: { status: { not: CaseStatus.ARCHIVED } } } },
          },
        },
      }),
    ]);

    return {
      data: clients.map(({ _count, ...client }) => ({
        ...client,
        activeCasesCount: _count.cases,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Retrieve a single client with cases, documents, payments, and financial summary.
   * Enforces organization isolation.
   */
  async findOne(organizationId: string, clientId: string) {
    const client = await this.prisma.client.findUnique({
      where: { id: clientId },
      include: {
        cases: {
          select: CLIENT_CASE_SELECT,
          orderBy: { createdAt: 'desc' },
        },
        documents: {
          select: {
            id: true,
            fileName: true,
            fileSize: true,
            mimeType: true,
            category: true,
            caseId: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        payments: {
          select: {
            id: true,
            caseId: true,
            amount: true,
            paidAmount: true,
            currency: true,
            status: true,
            dueDate: true,
            paidAt: true,
            invoiceNumber: true,
            createdAt: true,
            case: { select: { id: true, title: true, caseNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    const verified = assertOrgOwnership(client, organizationId, 'Client');
    const currency = verified.payments[0]?.currency ?? 'INR';
    const totalFee = verified.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const totalPaid = verified.payments.reduce((sum, p) => sum + Number(p.paidAmount), 0);

    return {
      ...verified,
      payments: verified.payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
        paidAmount: Number(p.paidAmount),
      })),
      financialSummary: {
        totalFee,
        totalPaid,
        totalDue: Math.max(totalFee - totalPaid, 0),
        currency,
      },
    };
  }

  /**
   * Create a client inside the calling organization.
   */
  async create(organizationId: string, userId: string, dto: CreateClientDto) {
    try {
      const client = await this.prisma.client.create({
        data: {
          organizationId,
          name: dto.name.trim(),
          phone: dto.phone.trim(),
          email: dto.email?.trim().toLowerCase() || null,
          address: dto.address?.trim() || null,
          companyName: dto.companyName?.trim() || null,
          notes: dto.notes?.trim() || null,
        },
      });

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'CLIENT_CREATED',
        entityType: 'Client',
        entityId: client.id,
        details: { name: client.name, phone: client.phone },
      });

      return client;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Client');
    }
  }

  /**
   * Update a client inside the calling organization.
   */
  async update(organizationId: string, userId: string, clientId: string, dto: UpdateClientDto) {
    const existing = await this.prisma.client.findUnique({ where: { id: clientId } });
    assertOrgOwnership(existing, organizationId, 'Client');

    const data: Prisma.ClientUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.email !== undefined) {
      data.email = dto.email ? dto.email.trim().toLowerCase() : null;
    }
    if (dto.address !== undefined) data.address = dto.address?.trim() || null;
    if (dto.companyName !== undefined) data.companyName = dto.companyName?.trim() || null;
    if (dto.notes !== undefined) data.notes = dto.notes?.trim() || null;

    try {
      const updated = await this.prisma.client.update({
        where: { id: clientId },
        data,
      });

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'CLIENT_UPDATED',
        entityType: 'Client',
        entityId: updated.id,
        details: { changes: { ...dto } },
      });

      return updated;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Client');
    }
  }

  /**
   * Delete a client if they have no linked cases or payments.
   */
  async remove(organizationId: string, userId: string, clientId: string) {
    const existing = await this.prisma.client.findUnique({
      where: { id: clientId },
      include: {
        _count: { select: { cases: true, payments: true } },
      },
    });

    const verified = assertOrgOwnership(existing, organizationId, 'Client');

    if (verified._count.cases > 0 || verified._count.payments > 0) {
      throw new ConflictException(
        'Cannot delete a client with existing cases or payments. Archive or reassign them first.',
      );
    }

    await this.prisma.client.delete({ where: { id: clientId } });

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'CLIENT_DELETED',
      entityType: 'Client',
      entityId: clientId,
      details: { name: verified.name },
    });

    return { deleted: true, id: clientId };
  }

  getStatus() {
    return { module: 'clients', status: 'ready' };
  }
}
