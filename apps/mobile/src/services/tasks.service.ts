import { localDb } from '../lib/local-storage';
import { hydrateTaskItem, toStoredTask } from '../lib/local-hydrator';
import { syncEngine } from '../lib/sync-engine';
import { apiClient, Paginated } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';
import type { StatusVariant } from '../components/ui/StatusBadge';

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface TaskItem {
  id: string;
  organizationId: string;
  caseId?: string | null;
  assignedToId?: string | null;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  case?: { id: string; title: string; caseNumber: string } | null;
  assignedTo?: { id: string; name: string; email: string } | null;
}

export interface TaskWritePayload {
  title: string;
  description?: string | null;
  caseId?: string | null;
  assignedToId?: string | null;
  dueDate?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
}

export const TASK_FILTERS = ['All', 'Pending', 'In Progress', 'Completed'] as const;
export type TaskFilter = (typeof TASK_FILTERS)[number];

export const TASK_FILTER_STATUS: Record<Exclude<TaskFilter, 'All'>, TaskStatus> = {
  Pending: 'PENDING',
  'In Progress': 'IN_PROGRESS',
  Completed: 'COMPLETED',
};

export const TASK_PRIORITY_OPTIONS: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const TASK_STATUS_OPTIONS: TaskStatus[] = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
];

export const tasksService = {
  list: async (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      caseId?: string;
      assignedToId?: string;
      dueFilter?: 'overdue' | 'today' | 'upcoming';
    } = {},
  ): Promise<Paginated<TaskItem>> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<Paginated<TaskItem>>('/tasks', {
          params: { ...params },
        });

        await localDb.update((db) => {
          const dirtyIds = new Set(
            db.outbox.filter((op) => op.entityType === 'task').map((op) => op.localId),
          );
          (remote.data ?? []).forEach((t) => {
            if (t.organizationId) db.defaultOrgId = t.organizationId;
            if (!dirtyIds.has(t.id)) {
              db.tasks[t.id] = toStoredTask(t, db.defaultOrgId);
            }
          });
        });

        const db = await localDb.load();
        const pendingLocal = Object.values(db.tasks)
          .filter((t) => {
            if (!t.id.startsWith('loc_')) return false;
            if (params.status && t.status !== params.status) return false;
            if (params.priority && t.priority !== params.priority) return false;
            if (params.caseId && t.caseId !== params.caseId) return false;
            return true;
          })
          .map((t) => hydrateTaskItem(db, t));

        if (pendingLocal.length === 0) {
          return remote;
        }

        const merged = [...pendingLocal, ...(remote.data ?? [])];
        return {
          data: merged,
          meta: {
            ...remote.meta,
            total: remote.meta.total + pendingLocal.length,
          },
        };
      } catch {
        // Fall back to offline local storage
      }
    }

    const db = await localDb.load();
    let list = Object.values(db.tasks)
      .map((t) => hydrateTaskItem(db, t))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    if (params.status) list = list.filter((t) => t.status === params.status);
    if (params.priority) list = list.filter((t) => t.priority === params.priority);
    if (params.caseId) {
      const targetCaseId = localDb.resolveId(db, params.caseId) ?? params.caseId;
      list = list.filter((t) => t.caseId === targetCaseId || t.caseId === params.caseId);
    }
    if (params.assignedToId) {
      list = list.filter((t) => t.assignedToId === params.assignedToId);
    }
    if (params.dueFilter) {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;
      list = list.filter((t) => {
        if (!t.dueDate || t.status === 'COMPLETED' || t.status === 'CANCELLED') return false;
        const due = new Date(t.dueDate).getTime();
        if (params.dueFilter === 'overdue') return due < startOfToday;
        if (params.dueFilter === 'today') return due >= startOfToday && due <= endOfToday;
        return due > endOfToday;
      });
    }
    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.case?.title && t.case.title.toLowerCase().includes(q)),
      );
    }

    const page = params.page ?? 1;
    const limit = params.limit ?? 50;
    const paginated = list.slice((page - 1) * limit, page * limit);

    return {
      data: paginated,
      meta: {
        total: list.length,
        page,
        limit,
        totalPages: Math.ceil(list.length / limit) || 1,
      },
    };
  },

  get: async (taskId: string): Promise<TaskItem> => {
    const dbSnapshot = await localDb.load();
    const resolvedId = localDb.resolveId(dbSnapshot, taskId) ?? taskId;
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated && !resolvedId.startsWith('loc_')) {
      try {
        const remote = await apiClient.get<TaskItem>(`/tasks/${resolvedId}`);
        await localDb.update((db) => {
          db.tasks[remote.id] = toStoredTask(remote, db.defaultOrgId);
        });
        return remote;
      } catch {
        // Fall back to local
      }
    }

    const db = await localDb.load();
    const item = db.tasks[resolvedId];
    if (!item) throw new Error('Task not found in local storage');
    return hydrateTaskItem(db, item);
  },

  create: async (payload: TaskWritePayload): Promise<TaskItem> => {
    const now = new Date().toISOString();
    const localId = `loc_task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const { created, resolvedCaseId } = await localDb.update((db) => {
      const targetCaseId = payload.caseId
        ? (localDb.resolveId(db, payload.caseId) ?? payload.caseId)
        : null;
      const foundCase = targetCaseId ? db.cases[targetCaseId] : undefined;

      db.tasks[localId] = {
        id: localId,
        caseId: targetCaseId,
        assignedToId: payload.assignedToId || null,
        title: payload.title.trim(),
        description: payload.description?.trim() || null,
        dueDate: payload.dueDate || null,
        priority: payload.priority ?? 'MEDIUM',
        status: payload.status ?? 'PENDING',
        caseTitleFallback: foundCase?.title,
        caseNumberFallback: foundCase?.caseNumber,
        createdAt: now,
        updatedAt: now,
      };
      return {
        resolvedCaseId: targetCaseId,
        created: hydrateTaskItem(db, db.tasks[localId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'task',
      operation: 'CREATE',
      localId,
      payload: {
        ...payload,
        title: payload.title.trim(),
        caseId: resolvedCaseId ?? undefined,
      },
    });

    return created;
  },

  update: async (taskId: string, payload: Partial<TaskWritePayload>): Promise<TaskItem> => {
    const now = new Date().toISOString();

    const { resolvedId, updated } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, taskId) ?? taskId;
      const existing = db.tasks[targetId];
      if (!existing) {
        return {
          resolvedId: targetId,
          updated: {
            id: targetId,
            organizationId: db.defaultOrgId,
            title: payload.title ?? '',
            priority: payload.priority ?? 'MEDIUM',
            status: payload.status ?? 'PENDING',
            createdAt: now,
            updatedAt: now,
          } as TaskItem,
        };
      }

      db.tasks[targetId] = {
        ...existing,
        ...payload,
        caseId:
          payload.caseId !== undefined
            ? payload.caseId
              ? (localDb.resolveId(db, payload.caseId) ?? payload.caseId)
              : null
            : existing.caseId,
        updatedAt: now,
      };
      return {
        resolvedId: targetId,
        updated: hydrateTaskItem(db, db.tasks[targetId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'task',
      operation: 'UPDATE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: { ...payload },
    });

    return updated;
  },

  remove: async (taskId: string): Promise<{ deleted: boolean; id: string }> => {
    const resolvedId = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, taskId) ?? taskId;
      delete db.tasks[targetId];
      return targetId;
    });

    await syncEngine.enqueue({
      entityType: 'task',
      operation: 'DELETE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: {},
    });

    return { deleted: true, id: resolvedId };
  },
};

export const taskPriorityVariant = (priority: TaskPriority): StatusVariant | undefined => {
  switch (priority) {
    case 'URGENT':
    case 'HIGH':
      return 'DEADLINE';
    case 'MEDIUM':
      return 'ON HOLD';
    case 'LOW':
    default:
      return undefined;
  }
};
