import { Injectable } from '@nestjs/common';
import { HearingStatus, NotificationType, Prisma, TimelineEventType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertCaseInOrg,
  assertOrgOwnership,
  mapPrismaKnownError,
  writeAuditLog,
} from '../../common/utils/tenant-helpers';
import { CreateHearingDto } from './dto/create-hearing.dto';
import { UpdateHearingDto } from './dto/update-hearing.dto';
import { QueryHearingsDto } from './dto/query-hearings.dto';

const HEARING_INCLUDE = {
  case: {
    select: {
      id: true,
      title: true,
      caseNumber: true,
      caseType: true,
      client: { select: { id: true, name: true, phone: true } },
    },
  },
} satisfies Prisma.HearingInclude;

@Injectable()
export class HearingsService {
  constructor(protected readonly prisma: PrismaService) {}

  async findAll(organizationId: string, query: QueryHearingsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.HearingWhereInput = { organizationId };

    if (query.caseId) {
      where.caseId = query.caseId;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.date) {
      const start = new Date(query.date);
      start.setUTCHours(0, 0, 0, 0);
      const end = new Date(query.date);
      end.setUTCHours(23, 59, 59, 999);
      where.date = { gte: start, lte: end };
    } else if (query.fromDate || query.toDate) {
      where.date = {
        ...(query.fromDate ? { gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { lte: new Date(query.toDate) } : {}),
      };
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { court: { contains: search, mode: 'insensitive' } },
        { courtroom: { contains: search, mode: 'insensitive' } },
        { judge: { contains: search, mode: 'insensitive' } },
        { purpose: { contains: search, mode: 'insensitive' } },
        { case: { is: { title: { contains: search, mode: 'insensitive' } } } },
        { case: { is: { caseNumber: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const [total, hearings] = await Promise.all([
      this.prisma.hearing.count({ where }),
      this.prisma.hearing.findMany({
        where,
        skip,
        take: limit,
        orderBy: { date: 'asc' },
        include: HEARING_INCLUDE,
      }),
    ]);

    return {
      data: hearings,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Unified calendar feed combining hearings and task deadlines within a date range.
   */
  async findCalendarEvents(organizationId: string, fromDate?: string, toDate?: string) {
    const start = fromDate ? new Date(fromDate) : new Date();
    if (!fromDate) {
      start.setUTCHours(0, 0, 0, 0);
    }

    const end = toDate ? new Date(toDate) : new Date(start.getTime() + 14 * 24 * 60 * 60 * 1000);

    const [hearings, tasks] = await Promise.all([
      this.prisma.hearing.findMany({
        where: {
          organizationId,
          date: { gte: start, lte: end },
        },
        orderBy: { date: 'asc' },
        include: HEARING_INCLUDE,
      }),
      this.prisma.task.findMany({
        where: {
          organizationId,
          dueDate: { gte: start, lte: end },
          status: { not: 'CANCELLED' },
        },
        orderBy: { dueDate: 'asc' },
        include: {
          case: { select: { id: true, title: true, caseNumber: true } },
        },
      }),
    ]);

    return {
      hearings,
      tasks,
    };
  }

  async findOne(organizationId: string, hearingId: string) {
    const hearing = await this.prisma.hearing.findUnique({
      where: { id: hearingId },
      include: HEARING_INCLUDE,
    });

    return assertOrgOwnership(hearing, organizationId, 'Hearing');
  }

  async create(organizationId: string, userId: string, dto: CreateHearingDto) {
    const targetCase = await assertCaseInOrg(this.prisma, organizationId, dto.caseId);

    const hearingDate = new Date(dto.date);
    const nextDate = dto.nextHearingDate ? new Date(dto.nextHearingDate) : null;

    try {
      const hearing = await this.prisma.hearing.create({
        data: {
          organizationId,
          caseId: dto.caseId,
          title: dto.title.trim(),
          court: dto.court.trim(),
          courtroom: dto.courtroom?.trim() || null,
          judge: dto.judge?.trim() || null,
          date: hearingDate,
          status: dto.status ?? HearingStatus.SCHEDULED,
          purpose: dto.purpose?.trim() || null,
          outcome: dto.outcome?.trim() || null,
          nextHearingDate: nextDate,
        },
        include: HEARING_INCLUDE,
      });

      // Keep Case.nextHearingDate aligned when scheduling a future hearing
      const syncDate = nextDate ?? (hearing.status === HearingStatus.SCHEDULED ? hearingDate : null);
      if (syncDate && syncDate >= new Date(Date.now() - 24 * 60 * 60 * 1000)) {
        await this.prisma.case
          .update({
            where: { id: dto.caseId },
            data: { nextHearingDate: syncDate },
          })
          .catch(() => null);
      }

      await this.prisma.timelineEvent
        .create({
          data: {
            organizationId,
            caseId: dto.caseId,
            title: `Hearing scheduled: ${hearing.title}`,
            description: `${hearing.court}${hearing.courtroom ? ` • ${hearing.courtroom}` : ''}`,
            date: hearingDate,
            type: TimelineEventType.HEARING,
          },
        })
        .catch(() => null);

      await this.prisma.notification
        .create({
          data: {
            organizationId,
            userId,
            type: NotificationType.HEARING_REMINDER,
            title: `Hearing: ${hearing.title}`,
            body: `${targetCase.title} at ${hearing.court} on ${hearingDate.toISOString().slice(0, 10)}`,
            entityType: 'Hearing',
            entityId: hearing.id,
            scheduledFor: hearingDate,
          },
        })
        .catch(() => null);

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'HEARING_CREATED',
        entityType: 'Hearing',
        entityId: hearing.id,
        details: { caseId: hearing.caseId, title: hearing.title, date: hearing.date },
      });

      return hearing;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Hearing');
    }
  }

  async update(organizationId: string, userId: string, hearingId: string, dto: UpdateHearingDto) {
    const existing = await this.prisma.hearing.findUnique({ where: { id: hearingId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Hearing');

    if (dto.caseId && dto.caseId !== verified.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }

    const data: Prisma.HearingUpdateInput = {};
    if (dto.caseId !== undefined) data.case = { connect: { id: dto.caseId } };
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.court !== undefined) data.court = dto.court.trim();
    if (dto.courtroom !== undefined) data.courtroom = dto.courtroom?.trim() || null;
    if (dto.judge !== undefined) data.judge = dto.judge?.trim() || null;
    if (dto.date !== undefined) data.date = new Date(dto.date);
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.purpose !== undefined) data.purpose = dto.purpose?.trim() || null;
    if (dto.outcome !== undefined) data.outcome = dto.outcome?.trim() || null;

    if (dto.nextHearingDate === null) {
      data.nextHearingDate = null;
    } else if (dto.nextHearingDate !== undefined) {
      data.nextHearingDate = new Date(dto.nextHearingDate);
    }

    try {
      const updated = await this.prisma.hearing.update({
        where: { id: hearingId },
        data,
        include: HEARING_INCLUDE,
      });

      if (dto.nextHearingDate && updated.caseId) {
        await this.prisma.case
          .update({
            where: { id: updated.caseId },
            data: { nextHearingDate: new Date(dto.nextHearingDate) },
          })
          .catch(() => null);
      } else if (
        updated.caseId &&
        (dto.date !== undefined || dto.status !== undefined || dto.nextHearingDate === null)
      ) {
        await this.syncCaseNextHearingDate(updated.caseId);
        if (verified.caseId !== updated.caseId) {
          await this.syncCaseNextHearingDate(verified.caseId);
        }
      }

      if (dto.date !== undefined || dto.status !== undefined) {
        if (updated.status === HearingStatus.CANCELLED || updated.status === HearingStatus.COMPLETED) {
          await this.prisma.notification
            .deleteMany({
              where: {
                organizationId,
                type: NotificationType.HEARING_REMINDER,
                entityType: 'Hearing',
                entityId: updated.id,
              },
            })
            .catch(() => null);
        } else {
          await this.prisma.notification
            .updateMany({
              where: {
                organizationId,
                type: NotificationType.HEARING_REMINDER,
                entityType: 'Hearing',
                entityId: updated.id,
              },
              data: {
                title: `Hearing: ${updated.title}`,
                body: `${updated.case.title} at ${updated.court} on ${updated.date.toISOString().slice(0, 10)}`,
                scheduledFor: updated.date,
              },
            })
            .catch(() => null);
        }
      }

      if (dto.status !== undefined && dto.status !== verified.status) {
        await this.prisma.timelineEvent
          .create({
            data: {
              organizationId,
              caseId: updated.caseId,
              title: `Hearing ${updated.status.toLowerCase()}: ${updated.title}`,
              description: updated.outcome ?? `Status changed from ${verified.status}`,
              date: new Date(),
              type: TimelineEventType.HEARING,
            },
          })
          .catch(() => null);
      }

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'HEARING_UPDATED',
        entityType: 'Hearing',
        entityId: updated.id,
        details: { changes: { ...dto }, previousStatus: verified.status },
      });

      return updated;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Hearing');
    }
  }

  async remove(organizationId: string, userId: string, hearingId: string) {
    const existing = await this.prisma.hearing.findUnique({ where: { id: hearingId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Hearing');

    await this.prisma.hearing.delete({ where: { id: hearingId } });
    await this.prisma.notification
      .deleteMany({
        where: {
          organizationId,
          type: NotificationType.HEARING_REMINDER,
          entityType: 'Hearing',
          entityId: hearingId,
        },
      })
      .catch(() => null);
    await this.syncCaseNextHearingDate(verified.caseId);

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'HEARING_DELETED',
      entityType: 'Hearing',
      entityId: hearingId,
      details: { title: verified.title, caseId: verified.caseId },
    });

    return { deleted: true, id: hearingId };
  }

  /**
   * Recompute Case.nextHearingDate from remaining upcoming SCHEDULED hearings.
   */
  private async syncCaseNextHearingDate(caseId: string) {
    const threshold = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const nextScheduled = await this.prisma.hearing.findFirst({
      where: {
        caseId,
        status: HearingStatus.SCHEDULED,
        date: { gte: threshold },
      },
      orderBy: { date: 'asc' },
      select: { date: true },
    });

    await this.prisma.case
      .update({
        where: { id: caseId },
        data: { nextHearingDate: nextScheduled?.date ?? null },
      })
      .catch(() => null);
  }

  getStatus() {
    return { module: 'hearings', status: 'ready' };
  }
}
