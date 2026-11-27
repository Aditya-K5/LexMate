import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CaseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateClientDto } from './dto/create-client.dto';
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
   * Retrieve a single client with its case history.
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
      },
    });

    if (!client) {
      throw new NotFoundException('Client not found');
    }

    if (client.organizationId !== organizationId) {
      throw new ForbiddenException(
        'Access denied: You do not have permission to view clients in another organization',
      );
    }

    return client;
  }

  /**
   * Create a client inside the calling organization.
   */
  async create(organizationId: string, userId: string, dto: CreateClientDto) {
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

    await this.prisma.auditLog
      .create({
        data: {
          organizationId,
          userId,
          action: 'CLIENT_CREATED',
          entityType: 'Client',
          entityId: client.id,
          details: { name: client.name, phone: client.phone },
        },
      })
      .catch(() => null);

    return client;
  }

  getStatus() {
    return { module: 'clients', status: 'ready' };
  }
}

