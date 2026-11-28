import { localDb } from '../lib/local-storage';
import {
  hydrateHearingItem,
  hydrateTaskItem,
  toStoredHearing,
  toStoredTask,
} from '../lib/local-hydrator';
import { syncEngine } from '../lib/sync-engine';
import { apiClient, Paginated, paginateItems } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';
import type { StatusVariant } from '../components/ui/StatusBadge';
import type { TaskItem } from './tasks.service';

import { formatDateDDMMYYYY } from '../utils/date';

export type HearingStatus = 'SCHEDULED' | 'ADJOURNED' | 'COMPLETED' | 'CANCELLED';

export interface HearingCaseRef {
  id: string;
  title: string;
  caseNumber: string;
  caseType: string;
  client?: { id: string; name: string; phone: string } | null;
}

export interface HearingItem {
  id: string;
  organizationId: string;
  caseId: string;
  title: string;
  court: string;
  courtroom?: string | null;
  judge?: string | null;
  date: string;
  status: HearingStatus;
  purpose?: string | null;
  outcome?: string | null;
  nextHearingDate?: string | null;
  createdAt: string;
  updatedAt: string;
  case: HearingCaseRef;
}

export interface CalendarFeed {
  hearings: HearingItem[];
  tasks: TaskItem[];
}

export interface HearingWritePayload {
  caseId: string;
  title: string;
  court: string;
  courtroom?: string | null;
  judge?: string | null;
  date: string;
  status?: HearingStatus;
  purpose?: string | null;
  outcome?: string | null;
  nextHearingDate?: string | null;
}

export const hearingsService = {
  list: async (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      caseId?: string;
      status?: HearingStatus;
      date?: string;
      fromDate?: string;
      toDate?: string;
    } = {},
  ): Promise<Paginated<HearingItem>> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<Paginated<HearingItem>>('/hearings', {
          params: { ...params },
        });

        await localDb.update((db) => {
          const dirtyIds = new Set(
            db.outbox.filter((op) => op.entityType === 'hearing').map((op) => op.localId),
          );
          (remote.data ?? []).forEach((h) => {
            if (h.organizationId) db.defaultOrgId = h.organizationId;
            if (!dirtyIds.has(h.id)) {
              db.hearings[h.id] = toStoredHearing(h, db.defaultOrgId);
            }
          });
        });

        const db = await localDb.load();
        const pendingLocal = Object.values(db.hearings)
          .filter((h) => {
            if (!h.id.startsWith('loc_')) return false;
            if (params.caseId && h.caseId !== params.caseId) return false;
            if (params.status && h.status !== params.status) return false;
            return true;
          })
          .map((h) => hydrateHearingItem(db, h));

        if (pendingLocal.length === 0) {
          return remote;
        }

        const merged = [...pendingLocal, ...(remote.data ?? [])].sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
        );
        return {
          data: merged,
          meta: {
            ...remote.meta,
            total: remote.meta.total + pendingLocal.length,
          },
        };
      } catch {
        // Fall back to offline
      }
    }

    const db = await localDb.load();
    let list = Object.values(db.hearings)
      .map((h) => hydrateHearingItem(db, h))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    if (params.caseId) {
      const targetCaseId = localDb.resolveId(db, params.caseId) ?? params.caseId;
      list = list.filter((h) => h.caseId === targetCaseId || h.caseId === params.caseId);
    }
    if (params.status) {
      list = list.filter((h) => h.status === params.status);
    }
    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (h) =>
          h.title.toLowerCase().includes(q) ||
          h.court.toLowerCase().includes(q) ||
          h.case.title.toLowerCase().includes(q) ||
          h.case.caseNumber.toLowerCase().includes(q),
      );
    }
    if (params.fromDate && params.toDate) {
      const from = new Date(params.fromDate).getTime();
      const to = new Date(params.toDate).getTime();
      list = list.filter((h) => {
        const t = new Date(h.date).getTime();
        return t >= from && t <= to;
      });
    } else if (params.date) {
      const day = params.date.slice(0, 10);
      list = list.filter((h) => h.date.slice(0, 10) === day);
    }

    return paginateItems(list, params.page, params.limit);
  },

  calendar: async (params: { fromDate?: string; toDate?: string } = {}): Promise<CalendarFeed> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<CalendarFeed>('/hearings/calendar', {
          params: { ...params },
        });

        let deletedHearings = new Set<string>();
        let deletedTasks = new Set<string>();
        await localDb.update((db) => {
          const dirtyHearings = new Set(
            db.outbox.filter((op) => op.entityType === 'hearing').map((op) => op.localId),
          );
          const dirtyTasks = new Set(
            db.outbox.filter((op) => op.entityType === 'task').map((op) => op.localId),
          );
          const pendingCaseOps = new Set(
            db.outbox.filter((op) => op.entityType === 'case').map((op) => op.localId),
          );
          deletedHearings = new Set(
            db.outbox
              .filter((op) => op.entityType === 'hearing' && op.operation === 'DELETE')
              .map((op) => op.remoteId ?? op.localId),
          );
          deletedTasks = new Set(
            db.outbox
              .filter((op) => op.entityType === 'task' && op.operation === 'DELETE')
              .map((op) => op.remoteId ?? op.localId),
          );
          for (const [hId, h] of Object.entries(db.hearings)) {
            if (hId.startsWith('loc_hr_auto_') || hId.startsWith('loc_hr_sync_')) {
              const resolvedCid = localDb.resolveId(db, h.caseId) ?? h.caseId;
              if (!pendingCaseOps.has(h.caseId) && !pendingCaseOps.has(resolvedCid)) {
                delete db.hearings[hId];
              }
            }
          }
          (remote.hearings ?? []).forEach((h) => {
            if (!dirtyHearings.has(h.id)) {
              db.hearings[h.id] = toStoredHearing(h, db.defaultOrgId);
            }
          });
          (remote.tasks ?? []).forEach((t) => {
            if (!dirtyTasks.has(t.id)) {
              db.tasks[t.id] = toStoredTask(t, db.defaultOrgId);
            }
          });
        });

        const visibleRemoteHearings = (remote.hearings ?? []).filter(
          (h) => !deletedHearings.has(h.id),
        );
        const visibleRemoteTasks = (remote.tasks ?? []).filter(
          (t) => !deletedTasks.has(t.id),
        );

        const db = await localDb.load();
        const from = params.fromDate ? new Date(params.fromDate).getTime() : Number.MIN_SAFE_INTEGER;
        const to = params.toDate ? new Date(params.toDate).getTime() : Number.MAX_SAFE_INTEGER;

        const pendingHearings = Object.values(db.hearings)
          .filter((h) => {
            if (!h.id.startsWith('loc_')) return false;
            const t = new Date(h.date).getTime();
            return t >= from && t <= to;
          })
          .map((h) => hydrateHearingItem(db, h));

        const pendingTasks = Object.values(db.tasks)
          .filter((task) => {
            if (!task.id.startsWith('loc_') || !task.dueDate) return false;
            const t = new Date(task.dueDate).getTime();
            return t >= from && t <= to;
          })
          .map((task) => hydrateTaskItem(db, task));

        if (pendingHearings.length === 0 && pendingTasks.length === 0) {
          return { hearings: visibleRemoteHearings, tasks: visibleRemoteTasks };
        }

        return {
          hearings: [...pendingHearings, ...visibleRemoteHearings],
          tasks: [...pendingTasks, ...visibleRemoteTasks],
        };
      } catch {
        // Use local storage
      }
    }

    const db = await localDb.load();
    let hearings = Object.values(db.hearings)
      .map((h) => hydrateHearingItem(db, h))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    let tasks = Object.values(db.tasks)
      .filter((t) => Boolean(t.dueDate))
      .map((t) => hydrateTaskItem(db, t));

    if (params.fromDate && params.toDate) {
      const from = new Date(params.fromDate).getTime();
      const to = new Date(params.toDate).getTime();
      hearings = hearings.filter((h) => {
        const t = new Date(h.date).getTime();
        return t >= from && t <= to;
      });
      tasks = tasks.filter((task) => {
        if (!task.dueDate) return false;
        const t = new Date(task.dueDate).getTime();
        return t >= from && t <= to;
      });
    }

    return { hearings, tasks };
  },

  get: async (hearingId: string): Promise<HearingItem> => {
    const dbSnapshot = await localDb.load();
    const resolvedId = localDb.resolveId(dbSnapshot, hearingId) ?? hearingId;
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated && !resolvedId.startsWith('loc_')) {
      try {
        const remote = await apiClient.get<HearingItem>(`/hearings/${resolvedId}`);
        await localDb.update((db) => {
          db.hearings[remote.id] = toStoredHearing(remote, db.defaultOrgId);
        });
        return remote;
      } catch {
        // Fall back to local
      }
    }

    const db = await localDb.load();
    const item = db.hearings[resolvedId];
    if (!item) throw new Error('Hearing not found in local storage');
    return hydrateHearingItem(db, item);
  },

  create: async (payload: HearingWritePayload): Promise<HearingItem> => {
    const now = new Date().toISOString();
    const localId = `loc_hr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const { created, resolvedCaseId } = await localDb.update((db) => {
      const targetCaseId = localDb.resolveId(db, payload.caseId) ?? payload.caseId;
      const matchedCase = db.cases[targetCaseId];

      db.hearings[localId] = {
        id: localId,
        caseId: targetCaseId,
        title: payload.title.trim(),
        court: payload.court.trim(),
        courtroom: payload.courtroom?.trim() || null,
        judge: payload.judge?.trim() || null,
        date: payload.date,
        status: payload.status ?? 'SCHEDULED',
        purpose: payload.purpose?.trim() || null,
        outcome: payload.outcome?.trim() || null,
        nextHearingDate: payload.nextHearingDate || null,
        caseTitleFallback: matchedCase?.title,
        caseNumberFallback: matchedCase?.caseNumber,
        caseTypeFallback: matchedCase?.caseType,
        createdAt: now,
        updatedAt: now,
      };

      // Update linked case's nextHearingDate locally if newer/scheduled
      if (matchedCase && (!matchedCase.nextHearingDate || payload.date > matchedCase.nextHearingDate)) {
        matchedCase.nextHearingDate = payload.date;
      }

      return {
        resolvedCaseId: targetCaseId,
        created: hydrateHearingItem(db, db.hearings[localId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'hearing',
      operation: 'CREATE',
      localId,
      payload: {
        ...payload,
        caseId: resolvedCaseId,
        title: payload.title.trim(),
        court: payload.court.trim(),
      },
    });

    return created;
  },

  update: async (
    hearingId: string,
    payload: Partial<HearingWritePayload>,
  ): Promise<HearingItem> => {
    const now = new Date().toISOString();

    const { resolvedId, updated } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, hearingId) ?? hearingId;
      const existing = db.hearings[targetId];
      if (!existing) {
        return {
          resolvedId: targetId,
          updated: {
            id: targetId,
            organizationId: db.defaultOrgId,
            caseId: payload.caseId ?? '',
            title: payload.title ?? '',
            court: payload.court ?? '',
            date: payload.date ?? now,
            status: payload.status ?? 'SCHEDULED',
            createdAt: now,
            updatedAt: now,
            case: { id: payload.caseId ?? '', title: '', caseNumber: '', caseType: '' },
          } as HearingItem,
        };
      }

      const nextCaseId = payload.caseId
        ? (localDb.resolveId(db, payload.caseId) ?? payload.caseId)
        : existing.caseId;

      db.hearings[targetId] = {
        ...existing,
        ...payload,
        caseId: nextCaseId,
        updatedAt: now,
      };

      const recomputeCaseNextHearing = (cid: string) => {
        const linkedCase = db.cases[cid];
        if (!linkedCase) return;
        const thresholdMs = Date.now() - 24 * 60 * 60 * 1000;
        const nextScheduled = Object.values(db.hearings)
          .filter(
            (h) =>
              h.caseId === cid &&
              h.status === 'SCHEDULED' &&
              new Date(h.date).getTime() >= thresholdMs,
          )
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
        db.cases[cid] = {
          ...linkedCase,
          nextHearingDate: nextScheduled?.date ?? null,
          updatedAt: now,
        };
      };

      if (payload.nextHearingDate) {
        const linkedCase = db.cases[nextCaseId];
        if (linkedCase) {
          db.cases[nextCaseId] = {
            ...linkedCase,
            nextHearingDate: payload.nextHearingDate,
            updatedAt: now,
          };
        }
      } else if (
        payload.date !== undefined ||
        payload.status !== undefined ||
        payload.nextHearingDate === null ||
        nextCaseId !== existing.caseId
      ) {
        recomputeCaseNextHearing(nextCaseId);
        if (nextCaseId !== existing.caseId) {
          recomputeCaseNextHearing(existing.caseId);
        }
      }

      return {
        resolvedId: targetId,
        updated: hydrateHearingItem(db, db.hearings[targetId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'hearing',
      operation: 'UPDATE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: { ...payload },
    });

    return updated;
  },

  remove: async (hearingId: string): Promise<{ deleted: boolean; id: string }> => {
    const now = new Date().toISOString();
    const resolvedId = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, hearingId) ?? hearingId;
      const existing = db.hearings[targetId];
      delete db.hearings[targetId];
      if (existing?.caseId && db.cases[existing.caseId]) {
        const thresholdMs = Date.now() - 24 * 60 * 60 * 1000;
        const nextScheduled = Object.values(db.hearings)
          .filter(
            (h) =>
              h.caseId === existing.caseId &&
              h.status === 'SCHEDULED' &&
              new Date(h.date).getTime() >= thresholdMs,
          )
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
        db.cases[existing.caseId] = {
          ...db.cases[existing.caseId],
          nextHearingDate: nextScheduled?.date ?? null,
          updatedAt: now,
        };
      }
      return targetId;
    });

    await syncEngine.enqueue({
      entityType: 'hearing',
      operation: 'DELETE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: {},
    });

    return { deleted: true, id: resolvedId };
  },
};

export const HEARING_STATUS_OPTIONS: HearingStatus[] = [
  'SCHEDULED',
  'ADJOURNED',
  'COMPLETED',
  'CANCELLED',
];

export const HEARING_STATUS_LABELS: Record<HearingStatus, string> = {
  SCHEDULED: 'Scheduled',
  ADJOURNED: 'Adjourned',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const hearingStatusVariant = (status: HearingStatus): StatusVariant | undefined => {
  switch (status) {
    case 'SCHEDULED':
      return 'HEARING';
    case 'ADJOURNED':
      return 'ON HOLD';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'CANCELLED':
    default:
      return undefined;
  }
};

export const formatHearingTime = (isoDate: string): string => {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
};

export const formatHearingDate = (isoDate: string): string => formatDateDDMMYYYY(isoDate);
