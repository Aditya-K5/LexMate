import { Injectable } from '@nestjs/common';
import { NotificationType, Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertCaseInOrg,
  assertOrgOwnership,
  assertUserInOrg,
  mapPrismaKnownError,
  writeAuditLog,
} from '../../common/utils/tenant-helpers';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { QueryTasksDto } from './dto/query-tasks.dto';

const TASK_INCLUDE = {
  case: { select: { id: true, title: true, caseNumber: true } },
  assignedTo: { select: { id: true, name: true, email: true } },
} satisfies Prisma.TaskInclude;

@Injectable()
export class TasksService {
  constructor(protected readonly prisma: PrismaService) {}

  async findAll(organizationId: string, query: QueryTasksDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.TaskWhereInput = { organizationId };

    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.caseId) where.caseId = query.caseId;
    if (query.assignedToId) where.assignedToId = query.assignedToId;

    if (query.dueFilter) {
      const now = new Date();
      const startOfDay = new Date(now);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date(now);
      endOfDay.setUTCHours(23, 59, 59, 999);

      if (query.dueFilter === 'overdue') {
        where.dueDate = { lt: startOfDay };
        where.status = { in: [TaskStatus.PENDING, TaskStatus.IN_PROGRESS] };
      } else if (query.dueFilter === 'today') {
        where.dueDate = { gte: startOfDay, lte: endOfDay };
      } else if (query.dueFilter === 'upcoming') {
        where.dueDate = { gte: startOfDay };
      }
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { case: { is: { title: { contains: search, mode: 'insensitive' } } } },
        { assignedTo: { is: { name: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const [total, tasks] = await Promise.all([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
        include: TASK_INCLUDE,
      }),
    ]);

    return {
      data: tasks,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(organizationId: string, taskId: string) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: TASK_INCLUDE,
    });

    return assertOrgOwnership(task, organizationId, 'Task');
  }

  async create(organizationId: string, userId: string, dto: CreateTaskDto) {
    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }
    if (dto.assignedToId) {
      await assertUserInOrg(this.prisma, organizationId, dto.assignedToId, 'Assignee');
    }

    const dueDate = dto.dueDate ? new Date(dto.dueDate) : null;

    try {
      const created = await this.prisma.task.create({
        data: {
          organizationId,
          caseId: dto.caseId ?? null,
          assignedToId: dto.assignedToId ?? null,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          dueDate,
          priority: dto.priority ?? TaskPriority.MEDIUM,
          status: dto.status ?? TaskStatus.PENDING,
        },
        include: TASK_INCLUDE,
      });

      if (created.assignedToId || created.dueDate) {
        await this.prisma.notification
          .create({
            data: {
              organizationId,
              userId: created.assignedToId ?? userId,
              type: NotificationType.TASK_DUE,
              title: `Task: ${created.title}`,
              body: created.dueDate
                ? `Due on ${created.dueDate.toISOString().slice(0, 10)} (${created.priority})`
                : `Assigned task (${created.priority})`,
              entityType: 'Task',
              entityId: created.id,
              scheduledFor: created.dueDate,
            },
          })
          .catch(() => null);
      }

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'TASK_CREATED',
        entityType: 'Task',
        entityId: created.id,
        details: {
          title: created.title,
          priority: created.priority,
          caseId: created.caseId,
          assignedToId: created.assignedToId,
        },
      });

      return created;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Task');
    }
  }

  async update(organizationId: string, userId: string, taskId: string, dto: UpdateTaskDto) {
    const existing = await this.prisma.task.findUnique({ where: { id: taskId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Task');

    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }
    if (dto.assignedToId) {
      await assertUserInOrg(this.prisma, organizationId, dto.assignedToId, 'Assignee');
    }

    const data: Prisma.TaskUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.description !== undefined) data.description = dto.description?.trim() || null;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.status !== undefined) data.status = dto.status;

    if (dto.caseId === null) {
      data.case = { disconnect: true };
    } else if (dto.caseId !== undefined) {
      data.case = { connect: { id: dto.caseId } };
    }

    if (dto.assignedToId === null) {
      data.assignedTo = { disconnect: true };
    } else if (dto.assignedToId !== undefined) {
      data.assignedTo = { connect: { id: dto.assignedToId } };
    }

    if (dto.dueDate === null) {
      data.dueDate = null;
    } else if (dto.dueDate !== undefined) {
      data.dueDate = new Date(dto.dueDate);
    }

    try {
      const updated = await this.prisma.task.update({
        where: { id: taskId },
        data,
        include: TASK_INCLUDE,
      });

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'TASK_UPDATED',
        entityType: 'Task',
        entityId: updated.id,
        details: { changes: { ...dto }, previousStatus: verified.status },
      });

      return updated;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Task');
    }
  }

  async remove(organizationId: string, userId: string, taskId: string) {
    const existing = await this.prisma.task.findUnique({ where: { id: taskId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Task');

    await this.prisma.task.delete({ where: { id: taskId } });

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'TASK_DELETED',
      entityType: 'Task',
      entityId: taskId,
      details: { title: verified.title },
    });

    return { deleted: true, id: taskId };
  }

  getStatus() {
    return { module: 'tasks', status: 'ready' };
  }
}
