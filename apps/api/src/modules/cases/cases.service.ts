import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CaseStatus, HearingStatus, Prisma, TimelineEventType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCaseDto } from './dto/create-case.dto';
import { CreateTimelineEventDto } from './dto/create-timeline-event.dto';
import { UpdateCaseDto } from './dto/update-case.dto';
import { QueryCasesDto } from './dto/query-cases.dto';

const CASE_LIST_INCLUDE = {
  client: { select: { id: true, name: true, email: true, phone: true } },
  assignedLawyer: { select: { id: true, name: true } },
} satisfies Prisma.CaseInclude;

const CASE_DETAIL_INCLUDE = {
  client: {
    select: { id: true, name: true, email: true, phone: true, companyName: true, address: true },
  },
  assignedLawyer: { select: { id: true, name: true, email: true } },
  hearings: { orderBy: { date: 'desc' } },
  documents: {
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      fileSize: true,
      category: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  },
  tasks: { orderBy: { createdAt: 'desc' } },
  timelineEvents: { orderBy: { date: 'desc' } },
  payments: {
    select: { id: true, amount: true, paidAmount: true, currency: true, status: true },
  },
} satisfies Prisma.CaseInclude;

@Injectable()
export class CasesService {
  constructor(protected readonly prisma: PrismaService) {}

  /**
   * List cases strictly scoped to the calling organization with
   * search, status filtering, sorting and pagination.
   */
  async findAll(organizationId: string, query: QueryCasesDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.CaseWhereInput = { organizationId };

    if (query.status) {
      where.status = query.status;
    }

    if (query.clientId) {
      where.clientId = query.clientId;
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { caseNumber: { contains: search, mode: 'insensitive' } },
        { caseType: { contains: search, mode: 'insensitive' } },
        { court: { contains: search, mode: 'insensitive' } },
        { client: { is: { name: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const sortOrder = query.sortOrder ?? 'desc';
    const orderBy = this.buildOrderBy(query.sortBy ?? 'createdAt', sortOrder);

    const [total, cases] = await Promise.all([
      this.prisma.case.count({ where }),
      this.prisma.case.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: CASE_LIST_INCLUDE,
      }),
    ]);

    return {
      data: cases,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Retrieve a single case with all related records required by the
   * Case Details screen (client, hearings, documents, tasks, timeline).
   * Enforces organization isolation.
   */
  async findOne(organizationId: string, caseId: string) {
    const found = await this.prisma.case.findUnique({
      where: { id: caseId },
      include: CASE_DETAIL_INCLUDE,
    });

    if (!found) {
      throw new NotFoundException('Case not found');
    }

    if (found.organizationId !== organizationId) {
      throw new ForbiddenException(
        'Access denied: You do not have permission to view cases in another organization',
      );
    }

    const { payments, ...caseRecord } = found;

    return {
      ...caseRecord,
      financials: this.summarizeFinancials(payments),
    };
  }

  /**
   * Compute the next automatic case number (`YYYY-NNN`) for the current year,
   * restarting from `-001` when the year changes and expanding past 3 digits cleanly (`YYYY-1000`).
   */
  async generateNextCaseNumber(
    organizationId: string,
    year = new Date().getFullYear(),
  ): Promise<string> {
    const yearStart = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const nextYearStart = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0, 0));
    const prefix = `${year}-`;

    const [createdThisYear, matchingYearCases] = await Promise.all([
      this.prisma.case.count({
        where: {
          organizationId,
          createdAt: { gte: yearStart, lt: nextYearStart },
        },
      }),
      this.prisma.case.findMany({
        where: {
          organizationId,
          caseNumber: { startsWith: prefix },
        },
        select: { caseNumber: true },
      }),
    ]);

    let maxSuffix = 0;
    const suffixRegex = new RegExp(`^${year}-(\\d+)$`);
    for (const item of matchingYearCases) {
      const match = suffixRegex.exec(item.caseNumber);
      if (match?.[1]) {
        const parsed = Number.parseInt(match[1], 10);
        if (Number.isFinite(parsed) && parsed > maxSuffix) {
          maxSuffix = parsed;
        }
      }
    }

    let nextSeq = Math.max(createdThisYear, maxSuffix) + 1;
    let candidate = `${prefix}${String(nextSeq).padStart(3, '0')}`;

    while (
      await this.prisma.case.findUnique({
        where: {
          organizationId_caseNumber: {
            organizationId,
            caseNumber: candidate,
          },
        },
        select: { id: true },
      })
    ) {
      nextSeq += 1;
      candidate = `${prefix}${String(nextSeq).padStart(3, '0')}`;
    }

    return candidate;
  }

  async getNextCaseNumber(organizationId: string) {
    return {
      caseNumber: await this.generateNextCaseNumber(organizationId),
    };
  }

  /**
   * Create a case inside the calling organization.
   * The associated client (and optional assigned lawyer) must belong
   * to the same organization.
   */
  async create(organizationId: string, userId: string, dto: CreateCaseDto) {
    await this.assertClientBelongsToOrganization(organizationId, dto.clientId);

    if (dto.assignedLawyerId) {
      await this.assertUserBelongsToOrganization(organizationId, dto.assignedLawyerId);
    }

    const resolvedCaseNumber =
      dto.caseNumber?.trim() || (await this.generateNextCaseNumber(organizationId));

    try {
      const created = await this.prisma.case.create({
        data: {
          organizationId,
          clientId: dto.clientId,
          caseNumber: resolvedCaseNumber,
          caseType: dto.caseType.trim(),
          court: dto.court.trim(),
          judge: dto.judge?.trim() || null,
          title: dto.title.trim(),
          summary: dto.summary?.trim() || null,
          status: dto.status ?? CaseStatus.ACTIVE,
          nextHearingDate: dto.nextHearingDate ? new Date(dto.nextHearingDate) : null,
          assignedLawyerId: dto.assignedLawyerId ?? null,
          timelineEvents: {
            create: {
              organizationId,
              title: 'Case created',
              description: `${dto.caseType.trim()} filed at ${dto.court.trim()}`,
              type: TimelineEventType.FILING,
              date: new Date(),
            },
          },
          ...(dto.nextHearingDate
            ? {
                hearings: {
                  create: {
                    organizationId,
                    title: `${dto.title.trim()} — Hearing`,
                    court: dto.court.trim(),
                    judge: dto.judge?.trim() || null,
                    date: String(dto.nextHearingDate).includes('T')
                      ? new Date(dto.nextHearingDate)
                      : new Date(`${String(dto.nextHearingDate).slice(0, 10)}T10:00:00.000Z`),
                    status: HearingStatus.SCHEDULED,
                    purpose: 'Scheduled on case creation',
                  },
                },
              }
            : {}),
        },
        include: CASE_LIST_INCLUDE,
      });

      await this.recordAudit(organizationId, userId, 'CASE_CREATED', created.id, {
        caseNumber: created.caseNumber,
        title: created.title,
        status: created.status,
        clientId: created.clientId,
      });

      return created;
    } catch (error) {
      throw this.mapPrismaError(error);
    }
  }

  /**
   * Update a case. Only fields present in the payload are modified.
   * Enforces organization isolation for both read and write.
   */
  async update(organizationId: string, userId: string, caseId: string, dto: UpdateCaseDto) {
    const existing = await this.prisma.case.findUnique({ where: { id: caseId } });

    if (!existing) {
      throw new NotFoundException('Case not found');
    }

    if (existing.organizationId !== organizationId) {
      throw new ForbiddenException(
        'Access denied: You cannot modify a case belonging to another organization',
      );
    }

    if (dto.clientId) {
      await this.assertClientBelongsToOrganization(organizationId, dto.clientId);
    }

    if (dto.assignedLawyerId) {
      await this.assertUserBelongsToOrganization(organizationId, dto.assignedLawyerId);
    }

    const data: Prisma.CaseUpdateInput = {};

    if (dto.caseNumber !== undefined) data.caseNumber = dto.caseNumber.trim();
    if (dto.caseType !== undefined) data.caseType = dto.caseType.trim();
    if (dto.court !== undefined) data.court = dto.court.trim();
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.judge !== undefined) data.judge = dto.judge?.trim() || null;
    if (dto.summary !== undefined) data.summary = dto.summary?.trim() || null;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.clientId !== undefined) data.client = { connect: { id: dto.clientId } };
    if (dto.assignedLawyerId !== undefined) {
      data.assignedLawyer = { connect: { id: dto.assignedLawyerId } };
    }
    if (dto.nextHearingDate === null) {
      data.nextHearingDate = null;
    } else if (dto.nextHearingDate !== undefined) {
      data.nextHearingDate = new Date(dto.nextHearingDate);
    }

    try {
      const updated = await this.prisma.case.update({
        where: { id: caseId },
        data,
        include: CASE_LIST_INCLUDE,
      });

      if (dto.status !== undefined && dto.status !== existing.status) {
        await this.prisma.timelineEvent
          .create({
            data: {
              organizationId,
              caseId,
              title: `Status changed to ${updated.status}`,
              description: `Previous status: ${existing.status}`,
              type: TimelineEventType.NOTE,
              date: new Date(),
            },
          })
          .catch(() => null);
      }

      await this.recordAudit(organizationId, userId, 'CASE_UPDATED', updated.id, {
        changes: { ...dto },
        previousStatus: existing.status,
      });

      return updated;
    } catch (error) {
      throw this.mapPrismaError(error);
    }
  }

  async addTimelineEvent(
    organizationId: string,
    userId: string,
    caseId: string,
    dto: CreateTimelineEventDto,
  ) {
    const existing = await this.prisma.case.findUnique({ where: { id: caseId } });
    if (!existing) {
      throw new NotFoundException('Case not found');
    }
    if (existing.organizationId !== organizationId) {
      throw new ForbiddenException(
        'Access denied: You cannot add timeline events to a case in another organization',
      );
    }

    const created = await this.prisma.timelineEvent.create({
      data: {
        organizationId,
        caseId,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        date: dto.date ? new Date(dto.date) : new Date(),
        type: dto.type ?? TimelineEventType.NOTE,
      },
    });

    await this.recordAudit(organizationId, userId, 'CASE_TIMELINE_ADDED', created.id, {
      caseId,
      title: created.title,
      type: created.type,
    });

    return created;
  }

  /**
   * Aggregate the case financial position from its related payments.
   * Returns zeroed values when the case has no payment records yet.
   */
  private summarizeFinancials(
    payments: Array<{
      amount: Prisma.Decimal;
      paidAmount: Prisma.Decimal;
      currency: string;
    }>,
  ) {
    const currency = payments[0]?.currency ?? 'INR';

    const totalFee = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const paid = payments.reduce((sum, payment) => sum + Number(payment.paidAmount), 0);

    return {
      totalFee,
      paid,
      pending: Math.max(totalFee - paid, 0),
      currency,
      paymentCount: payments.length,
    };
  }

  private buildOrderBy(
    sortBy: string,
    sortOrder: 'asc' | 'desc',
  ): Prisma.CaseOrderByWithRelationInput {
    switch (sortBy) {
      case 'title':
        return { title: sortOrder };
      case 'caseNumber':
        return { caseNumber: sortOrder };
      case 'nextHearingDate':
        return { nextHearingDate: sortOrder };
      case 'updatedAt':
        return { updatedAt: sortOrder };
      case 'createdAt':
      default:
        return { createdAt: sortOrder };
    }
  }

  private async assertClientBelongsToOrganization(
    organizationId: string,
    clientId: string,
  ): Promise<void> {
    const client = await this.prisma.client.findUnique({
      where: { id: clientId },
      select: { organizationId: true },
    });

    if (!client) {
      throw new NotFoundException('Client not found');
    }

    if (client.organizationId !== organizationId) {
      throw new ForbiddenException(
        'Access denied: You cannot link a client from another organization',
      );
    }
  }

  private async assertUserBelongsToOrganization(
    organizationId: string,
    userId: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true },
    });

    if (!user) {
      throw new NotFoundException('Assigned lawyer not found');
    }

    if (user.organizationId !== organizationId) {
      throw new ForbiddenException(
        'Access denied: You cannot assign a lawyer from another organization',
      );
    }
  }

  private mapPrismaError(error: unknown): Error {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return new ConflictException('A case with this case number already exists');
      }
      if (error.code === 'P2003') {
        return new BadRequestException('Invalid client or lawyer reference');
      }
      if (error.code === 'P2025') {
        return new NotFoundException('Case not found');
      }
    }

    return error instanceof Error ? error : new Error('Unexpected case operation failure');
  }

  private async recordAudit(
    organizationId: string,
    userId: string,
    action: string,
    entityId: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.auditLog
      .create({
        data: {
          organizationId,
          userId,
          action,
          entityType: 'Case',
          entityId,
          details: details as Prisma.InputJsonValue,
        },
      })
      .catch(() => null);
  }

  getStatus() {
    return { module: 'cases', status: 'ready' };
  }
}
