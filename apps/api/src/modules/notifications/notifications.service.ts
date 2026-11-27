import { Injectable } from '@nestjs/common';
import { HearingStatus, NotificationType, PaymentStatus, Prisma, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertOrgOwnership, assertUserInOrg } from '../../common/utils/tenant-helpers';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { QueryNotificationsDto } from './dto/query-notifications.dto';

@Injectable()
export class NotificationsService {
  constructor(protected readonly prisma: PrismaService) {}

  async findAll(organizationId: string, userId: string, query: QueryNotificationsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const skip = (page - 1) * limit;

    const baseScope: Prisma.NotificationWhereInput = {
      organizationId,
      OR: [{ userId }, { userId: null }],
    };

    const where: Prisma.NotificationWhereInput = { ...baseScope };
    if (query.type) where.type = query.type;
    if (query.unreadOnly) where.isRead = false;

    const [total, unreadCount, notifications] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...baseScope, isRead: false } }),
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ isRead: 'asc' }, { createdAt: 'desc' }],
      }),
    ]);

    return {
      data: notifications,
      meta: {
        total,
        unreadCount,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getUnreadCount(organizationId: string, userId: string) {
    const unreadCount = await this.prisma.notification.count({
      where: {
        organizationId,
        isRead: false,
        OR: [{ userId }, { userId: null }],
      },
    });

    return { unreadCount };
  }

  async create(organizationId: string, dto: CreateNotificationDto) {
    if (dto.userId) {
      await assertUserInOrg(this.prisma, organizationId, dto.userId, 'Recipient');
    }

    return this.prisma.notification.create({
      data: {
        organizationId,
        userId: dto.userId ?? null,
        type: dto.type ?? NotificationType.SYSTEM,
        title: dto.title.trim(),
        body: dto.body.trim(),
        entityType: dto.entityType?.trim() || null,
        entityId: dto.entityId?.trim() || null,
        scheduledFor: dto.scheduledFor ? new Date(dto.scheduledFor) : null,
      },
    });
  }

  async markAsRead(organizationId: string, userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Notification');

    if (verified.userId && verified.userId !== userId) {
      return verified;
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        isRead: true,
        readAt: verified.readAt ?? new Date(),
      },
    });
  }

  async markAllAsRead(organizationId: string, userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: {
        organizationId,
        isRead: false,
        OR: [{ userId }, { userId: null }],
      },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });

    return { updatedCount: result.count };
  }

  async remove(organizationId: string, _userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    assertOrgOwnership(existing, organizationId, 'Notification');

    await this.prisma.notification.delete({ where: { id: notificationId } });
    return { deleted: true, id: notificationId };
  }

  /**
   * Scans upcoming hearings (next 7 days), due/overdue tasks (next 3 days),
   * and overdue/pending payments to ensure reminder alerts exist without duplicates.
   */
  async syncUpcomingReminders(organizationId: string, userId: string) {
    const now = new Date();
    const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const inThreeDays = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

    const [hearings, tasks, payments, existingReminders] = await Promise.all([
      this.prisma.hearing.findMany({
        where: {
          organizationId,
          status: HearingStatus.SCHEDULED,
          date: { gte: now, lte: inSevenDays },
        },
        include: { case: { select: { title: true } } },
      }),
      this.prisma.task.findMany({
        where: {
          organizationId,
          status: { in: [TaskStatus.PENDING, TaskStatus.IN_PROGRESS] },
          dueDate: { lte: inThreeDays },
        },
        include: { case: { select: { title: true } } },
      }),
      this.prisma.payment.findMany({
        where: {
          organizationId,
          status: { in: [PaymentStatus.PENDING, PaymentStatus.OVERDUE, PaymentStatus.PARTIAL] },
          dueDate: { lte: inThreeDays },
        },
        include: { client: { select: { name: true } } },
      }),
      this.prisma.notification.findMany({
        where: {
          organizationId,
          entityId: { not: null },
        },
        select: { entityType: true, entityId: true, type: true },
      }),
    ]);

    const seen = new Set(
      existingReminders.map((item) => `${item.type}:${item.entityType}:${item.entityId}`),
    );

    const toCreate: Prisma.NotificationCreateManyInput[] = [];

    for (const h of hearings) {
      const key = `${NotificationType.HEARING_REMINDER}:Hearing:${h.id}`;
      if (!seen.has(key)) {
        toCreate.push({
          organizationId,
          userId,
          type: NotificationType.HEARING_REMINDER,
          title: `Upcoming Hearing: ${h.title}`,
          body: `${h.case.title} at ${h.court} on ${h.date.toISOString().slice(0, 10)}`,
          entityType: 'Hearing',
          entityId: h.id,
          scheduledFor: h.date,
        });
      }
    }

    for (const t of tasks) {
      const key = `${NotificationType.TASK_DUE}:Task:${t.id}`;
      if (!seen.has(key) && t.dueDate) {
        const isOverdue = t.dueDate < now;
        toCreate.push({
          organizationId,
          userId: t.assignedToId ?? userId,
          type: NotificationType.TASK_DUE,
          title: isOverdue ? `Overdue Task: ${t.title}` : `Task Due Soon: ${t.title}`,
          body: `${t.case?.title ? `${t.case.title} • ` : ''}Due ${t.dueDate.toISOString().slice(0, 10)}`,
          entityType: 'Task',
          entityId: t.id,
          scheduledFor: t.dueDate,
        });
      }
    }

    for (const p of payments) {
      const key = `${NotificationType.PAYMENT_DUE}:Payment:${p.id}`;
      if (!seen.has(key) && p.dueDate) {
        const remaining = Math.max(Number(p.amount) - Number(p.paidAmount), 0);
        toCreate.push({
          organizationId,
          userId,
          type: NotificationType.PAYMENT_DUE,
          title: `Payment Reminder: ${p.invoiceNumber ?? 'Invoice'}`,
          body: `${p.client.name} • ${p.currency} ${remaining.toLocaleString()} due ${p.dueDate.toISOString().slice(0, 10)}`,
          entityType: 'Payment',
          entityId: p.id,
          scheduledFor: p.dueDate,
        });
      }
    }

    if (toCreate.length > 0) {
      await this.prisma.notification.createMany({ data: toCreate });
    }

    return { createdCount: toCreate.length };
  }

  getStatus() {
    return { module: 'notifications', status: 'ready' };
  }
}
