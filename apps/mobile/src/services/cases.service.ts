import { localDb } from '../lib/local-storage';
import {
  hydrateCaseDetail,
  hydrateCaseListItem,
  toStoredCase,
  toStoredDocument,
  toStoredHearing,
  toStoredTask,
} from '../lib/local-hydrator';
import { syncEngine } from '../lib/sync-engine';
import { apiClient, Paginated, paginateItems } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';
import type { StatusVariant } from '../components/ui/StatusBadge';
import { formatDateDDMMYYYY, normalizeHearingIso } from '../utils/date';
import { getNumberLocale, usePrefsStore } from '../stores/prefs.store';

export type CaseStatus = 'ACTIVE' | 'PENDING' | 'DISPOSED' | 'APPEALED' | 'ARCHIVED';

export interface CaseClientRef {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
}

export interface CaseListItem {
  id: string;
  organizationId: string;
  clientId: string;
  caseNumber: string;
  caseType: string;
  court: string;
  judge?: string | null;
  status: CaseStatus;
  title: string;
  summary?: string | null;
  nextHearingDate?: string | null;
  assignedLawyerId?: string | null;
  createdAt: string;
  updatedAt: string;
  client: CaseClientRef;
  assignedLawyer?: { id: string; name: string } | null;
  hearings?: Array<
    CaseHearing & {
      organizationId?: string;
      caseId?: string;
      nextHearingDate?: string | null;
      createdAt?: string;
      updatedAt?: string;
    }
  >;
}

export interface CaseHearing {
  id: string;
  title: string;
  court: string;
  courtroom?: string | null;
  judge?: string | null;
  date: string;
  status: 'SCHEDULED' | 'ADJOURNED' | 'COMPLETED' | 'CANCELLED';
  purpose?: string | null;
  outcome?: string | null;
}

export interface CaseDocument {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  category?: string | null;
  createdAt: string;
}

export interface CaseTask {
  id: string;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
}

export interface CaseTimelineEvent {
  id: string;
  title: string;
  description?: string | null;
  date: string;
  type: 'HEARING' | 'FILING' | 'ORDER' | 'MEETING' | 'NOTE';
}

export interface CaseFinancials {
  totalFee: number;
  paid: number;
  pending: number;
  currency: string;
  paymentCount: number;
}

export interface CaseDetail extends CaseListItem {
  client: CaseClientRef & { companyName?: string | null; address?: string | null };
  assignedLawyer?: { id: string; name: string; email: string } | null;
  hearings: CaseHearing[];
  documents: CaseDocument[];
  tasks: CaseTask[];
  timelineEvents: CaseTimelineEvent[];
  financials: CaseFinancials;
}

export interface CaseWritePayload {
  clientId: string;
  caseNumber?: string;
  caseType: string;
  court: string;
  title: string;
  judge?: string;
  summary?: string;
  status?: CaseStatus;
  nextHearingDate?: string | null;
}

export const computeNextSequentialCaseNumber = (
  existingCases: Iterable<{ caseNumber: string; createdAt?: string }>,
  year = new Date().getFullYear(),
): string => {
  const prefix = `${year}-`;
  let countInYear = 0;
  let maxSuffix = 0;
  const suffixRegex = new RegExp(`^${year}-(\\d+)$`);
  const usedNumbers = new Set<string>();

  for (const item of existingCases) {
    usedNumbers.add(item.caseNumber);
    if (item.createdAt) {
      const d = new Date(item.createdAt);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() === year) {
        countInYear += 1;
      }
    }
    const match = suffixRegex.exec(item.caseNumber);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSuffix) {
        maxSuffix = parsed;
      }
    }
  }

  let nextSeq = Math.max(countInYear, maxSuffix) + 1;
  let candidate = `${prefix}${String(nextSeq).padStart(3, '0')}`;
  while (usedNumbers.has(candidate)) {
    nextSeq += 1;
    candidate = `${prefix}${String(nextSeq).padStart(3, '0')}`;
  }
  return candidate;
};

export interface ListCasesParams {
  search?: string;
  status?: CaseStatus;
  clientId?: string;
  page?: number;
  limit?: number;
  sortBy?: 'createdAt' | 'updatedAt' | 'nextHearingDate' | 'title' | 'caseNumber';
  sortOrder?: 'asc' | 'desc';
}

export const casesService = {
  list: async (params: ListCasesParams = {}): Promise<Paginated<CaseListItem>> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<Paginated<CaseListItem>>('/cases', {
          params: { ...params },
        });

        let deletedIds = new Set<string>();
        await localDb.update((db) => {
          const dirtyIds = new Set(
            db.outbox.filter((op) => op.entityType === 'case').map((op) => op.localId),
          );
          deletedIds = new Set(
            db.outbox
              .filter((op) => op.entityType === 'case' && op.operation === 'DELETE')
              .map((op) => op.remoteId ?? op.localId),
          );
          const remoteIds = new Set((remote.data ?? []).map((c) => c.id));
          if (
            !params.search &&
            !params.status &&
            !params.clientId &&
            (params.page ?? 1) === 1 &&
            (remote.meta?.total ?? 0) <= (remote.data?.length ?? 0)
          ) {
            for (const existingId of Object.keys(db.cases)) {
              if (!existingId.startsWith('loc_') && !dirtyIds.has(existingId) && !remoteIds.has(existingId)) {
                delete db.cases[existingId];
              }
            }
          }
          (remote.data ?? []).forEach((c) => {
            if (c.organizationId) db.defaultOrgId = c.organizationId;
            if (!dirtyIds.has(c.id)) {
              db.cases[c.id] = toStoredCase(c, db.defaultOrgId);
            }
          });
        });

        const visibleRemote = (remote.data ?? []).filter((c) => !deletedIds.has(c.id));
        const filteredRemote: Paginated<CaseListItem> =
          visibleRemote.length === (remote.data ?? []).length
            ? remote
            : {
                data: visibleRemote,
                meta: {
                  ...remote.meta,
                  total: Math.max(0, remote.meta.total - ((remote.data?.length ?? 0) - visibleRemote.length)),
                },
              };

        const db = await localDb.load();
        const pendingLocal = Object.values(db.cases)
          .filter((c) => {
            if (!c.id.startsWith('loc_')) return false;
            if (params.status && c.status !== params.status) return false;
            if (params.clientId && c.clientId !== params.clientId) return false;
            return true;
          })
          .map((c) => hydrateCaseListItem(db, c));

        if (pendingLocal.length === 0) {
          return filteredRemote;
        }

        const merged = [...pendingLocal, ...visibleRemote];
        return {
          data: merged,
          meta: {
            ...filteredRemote.meta,
            total: filteredRemote.meta.total + pendingLocal.length,
          },
        };
      } catch {
        // Fall back to offline local storage
      }
    }

    const db = await localDb.load();
    let list = Object.values(db.cases).map((c) => hydrateCaseListItem(db, c));

    if (params.status) {
      list = list.filter((c) => c.status === params.status);
    }
    if (params.clientId) {
      const targetClientId = localDb.resolveId(db, params.clientId) ?? params.clientId;
      list = list.filter((c) => c.clientId === targetClientId || c.clientId === params.clientId);
    }
    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.caseNumber.toLowerCase().includes(q) ||
          c.court.toLowerCase().includes(q) ||
          c.client.name.toLowerCase().includes(q),
      );
    }

    const sortDir = params.sortOrder === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (params.sortBy === 'title') return a.title.localeCompare(b.title) * sortDir;
      if (params.sortBy === 'caseNumber') return a.caseNumber.localeCompare(b.caseNumber) * sortDir;
      if (params.sortBy === 'nextHearingDate') {
        const ta = a.nextHearingDate ? new Date(a.nextHearingDate).getTime() : Number.MAX_SAFE_INTEGER;
        const tb = b.nextHearingDate ? new Date(b.nextHearingDate).getTime() : Number.MAX_SAFE_INTEGER;
        return (ta - tb) * sortDir;
      }
      const key = params.sortBy === 'updatedAt' ? 'updatedAt' : 'createdAt';
      return (new Date(a[key]).getTime() - new Date(b[key]).getTime()) * sortDir;
    });

    return paginateItems(list, params.page, params.limit);
  },

  get: async (caseId: string): Promise<CaseDetail> => {
    const dbSnapshot = await localDb.load();
    const resolvedId = localDb.resolveId(dbSnapshot, caseId) ?? caseId;
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated && !resolvedId.startsWith('loc_')) {
      try {
        const remote = await apiClient.get<CaseDetail>(`/cases/${resolvedId}`);
        await localDb.update((db) => {
          db.defaultOrgId = remote.organizationId || db.defaultOrgId;
          db.cases[remote.id] = toStoredCase(remote, db.defaultOrgId);
          remote.hearings.forEach((h) => {
            if (!db.hearings[h.id]) {
              db.hearings[h.id] = toStoredHearing(
                {
                  ...h,
                  organizationId: remote.organizationId,
                  caseId: remote.id,
                  createdAt: remote.createdAt,
                  updatedAt: remote.updatedAt,
                  case: {
                    id: remote.id,
                    title: remote.title,
                    caseNumber: remote.caseNumber,
                    caseType: remote.caseType,
                  },
                },
                db.defaultOrgId,
              );
            }
          });
          remote.documents.forEach((d) => {
            if (!db.documents[d.id]) {
              db.documents[d.id] = toStoredDocument(
                {
                  ...d,
                  organizationId: remote.organizationId,
                  caseId: remote.id,
                  clientId: remote.clientId,
                  storageKey: '',
                  updatedAt: d.createdAt,
                },
                db.defaultOrgId,
              );
            }
          });
          remote.tasks.forEach((t) => {
            if (!db.tasks[t.id]) {
              db.tasks[t.id] = toStoredTask(
                {
                  ...t,
                  organizationId: remote.organizationId,
                  caseId: remote.id,
                  updatedAt: t.createdAt,
                },
                db.defaultOrgId,
              );
            }
          });
          remote.timelineEvents.forEach((ev) => {
            if (!db.timelineEvents[ev.id]) {
              db.timelineEvents[ev.id] = {
                id: ev.id,
                caseId: remote.id,
                title: ev.title,
                description: ev.description ?? null,
                date: ev.date,
                type: ev.type,
              };
            }
          });
        });

        // Merge any unsynced local child records (loc_*) so just-created offline items appear immediately
        const liveDb = await localDb.load();
        const pendingEvents = Object.values(liveDb.timelineEvents)
          .filter((ev) => ev.id.startsWith('loc_') && ev.caseId === remote.id)
          .map((ev) => ({
            id: ev.id,
            title: ev.title,
            description: ev.description ?? null,
            date: ev.date,
            type: ev.type,
          }));
        const pendingTasks = Object.values(liveDb.tasks)
          .filter((t) => t.id.startsWith('loc_') && t.caseId === remote.id)
          .map((t) => ({
            id: t.id,
            title: t.title,
            description: t.description ?? null,
            dueDate: t.dueDate ?? null,
            priority: t.priority,
            status: t.status,
            createdAt: t.createdAt,
          }));

        return {
          ...remote,
          timelineEvents: [...pendingEvents, ...(remote.timelineEvents ?? [])],
          tasks: [...pendingTasks, ...(remote.tasks ?? [])],
        };
      } catch {
        // Fall back to local
      }
    }

    const db = await localDb.load();
    const item = db.cases[resolvedId];
    if (!item) {
      throw new Error('Case not found in local storage');
    }

    return hydrateCaseDetail(db, item);
  },

  getNextCaseNumber: async (): Promise<string> => {
    const year = new Date().getFullYear();
    const db = await localDb.load();
    const localCandidate = computeNextSequentialCaseNumber(Object.values(db.cases), year);
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<{ caseNumber: string }>('/cases/next-number');
        const suffixRegex = new RegExp(`^${year}-(\\d+)$`);
        const remoteMatch = suffixRegex.exec(remote.caseNumber);
        const localMatch = suffixRegex.exec(localCandidate);
        if (remoteMatch && localMatch) {
          const bestSeq = Math.max(
            Number.parseInt(remoteMatch[1], 10),
            Number.parseInt(localMatch[1], 10),
          );
          return `${year}-${String(bestSeq).padStart(3, '0')}`;
        }
        return remote.caseNumber;
      } catch {
        // Offline or unreachable — fall back to local calculation
      }
    }

    return localCandidate;
  },

  create: async (payload: CaseWritePayload): Promise<CaseListItem> => {
    const now = new Date().toISOString();
    const localId = `loc_case_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const explicitCaseNumber = payload.caseNumber?.trim();

    const { created, resolvedClientId } = await localDb.update((db) => {
      const targetClientId = localDb.resolveId(db, payload.clientId) ?? payload.clientId;
      const client = db.clients[targetClientId];
      const assignedCaseNumber =
        explicitCaseNumber || computeNextSequentialCaseNumber(Object.values(db.cases));

      const nextHearingIso = payload.nextHearingDate
        ? normalizeHearingIso(payload.nextHearingDate)
        : null;

      db.cases[localId] = {
        id: localId,
        clientId: targetClientId,
        caseNumber: assignedCaseNumber,
        caseType: payload.caseType.trim(),
        court: payload.court.trim(),
        judge: payload.judge?.trim() || null,
        status: payload.status ?? 'ACTIVE',
        title: payload.title.trim(),
        summary: payload.summary?.trim() || null,
        nextHearingDate: nextHearingIso,
        clientNameFallback: client?.name,
        createdAt: now,
        updatedAt: now,
      };

      if (nextHearingIso) {
        const autoHearingId = `loc_hr_auto_${localId}`;
        db.hearings[autoHearingId] = {
          id: autoHearingId,
          caseId: localId,
          title: `${payload.title.trim()} — Hearing`,
          court: payload.court.trim(),
          judge: payload.judge?.trim() || null,
          date: nextHearingIso,
          status: 'SCHEDULED',
          purpose: 'Scheduled on case creation',
          caseTitleFallback: payload.title.trim(),
          caseNumberFallback: assignedCaseNumber,
          caseTypeFallback: payload.caseType.trim(),
          createdAt: now,
          updatedAt: now,
        };
      }
      return {
        resolvedClientId: targetClientId,
        created: hydrateCaseListItem(db, db.cases[localId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'case',
      operation: 'CREATE',
      localId,
      payload: {
        ...payload,
        clientId: resolvedClientId,
        ...(explicitCaseNumber ? { caseNumber: explicitCaseNumber } : { caseNumber: undefined }),
        caseType: payload.caseType.trim(),
        court: payload.court.trim(),
        title: payload.title.trim(),
      },
    });

    return created;
  },

  update: async (caseId: string, payload: Partial<CaseWritePayload>): Promise<CaseListItem> => {
    const now = new Date().toISOString();
    const normalizedNextHearing =
      payload.nextHearingDate === null
        ? null
        : payload.nextHearingDate !== undefined
          ? payload.nextHearingDate.trim()
            ? normalizeHearingIso(payload.nextHearingDate)
            : null
          : undefined;
    const normalizedPayload: Partial<CaseWritePayload> = {
      ...payload,
      ...(normalizedNextHearing !== undefined ? { nextHearingDate: normalizedNextHearing } : {}),
    };

    const { resolvedId, updated } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, caseId) ?? caseId;
      const existing = db.cases[targetId];
      if (!existing) {
        return {
          resolvedId: targetId,
          updated: {
            id: targetId,
            organizationId: db.defaultOrgId,
            clientId: normalizedPayload.clientId ?? '',
            caseNumber: normalizedPayload.caseNumber ?? '',
            caseType: normalizedPayload.caseType ?? '',
            court: normalizedPayload.court ?? '',
            status: normalizedPayload.status ?? 'ACTIVE',
            title: normalizedPayload.title ?? '',
            createdAt: now,
            updatedAt: now,
            client: { id: normalizedPayload.clientId ?? '', name: 'Client' },
          } as CaseListItem,
        };
      }

      const nextCase = {
        ...existing,
        ...normalizedPayload,
        clientId: normalizedPayload.clientId
          ? (localDb.resolveId(db, normalizedPayload.clientId) ?? normalizedPayload.clientId)
          : existing.clientId,
        updatedAt: now,
      };
      db.cases[targetId] = nextCase;

      if (normalizedNextHearing !== undefined) {
        const scheduledHearings = Object.values(db.hearings)
          .filter((h) => h.caseId === targetId && h.status === 'SCHEDULED')
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

        if (normalizedNextHearing === null) {
          for (const h of scheduledHearings) {
            db.hearings[h.id] = { ...h, status: 'CANCELLED', updatedAt: now };
          }
        } else {
          const primary =
            scheduledHearings.find(
              (h) => h.id === `loc_hr_auto_${targetId}` || h.purpose === 'Scheduled on case creation',
            ) ?? scheduledHearings[0];

          if (primary) {
            db.hearings[primary.id] = {
              ...primary,
              title: primary.title.endsWith(' — Hearing')
                ? `${nextCase.title} — Hearing`
                : primary.title,
              court: nextCase.court,
              judge: nextCase.judge ?? null,
              date: normalizedNextHearing,
              updatedAt: now,
            };
          } else {
            const syncHearingId = `loc_hr_sync_${targetId}_${Date.now()}`;
            db.hearings[syncHearingId] = {
              id: syncHearingId,
              caseId: targetId,
              title: `${nextCase.title} — Hearing`,
              court: nextCase.court,
              judge: nextCase.judge ?? null,
              date: normalizedNextHearing,
              status: 'SCHEDULED',
              purpose: 'Scheduled via case details',
              caseTitleFallback: nextCase.title,
              caseNumberFallback: nextCase.caseNumber,
              caseTypeFallback: nextCase.caseType,
              createdAt: now,
              updatedAt: now,
            };
          }
        }
      }

      return {
        resolvedId: targetId,
        updated: hydrateCaseListItem(db, db.cases[targetId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'case',
      operation: 'UPDATE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: normalizedPayload,
    });

    return updated;
  },

  remove: async (caseId: string): Promise<{ deleted: boolean; id: string }> => {
    const resolvedId = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, caseId) ?? caseId;
      delete db.cases[targetId];

      for (const [hearingId, hearing] of Object.entries(db.hearings)) {
        if (hearing.caseId === targetId) {
          delete db.hearings[hearingId];
        }
      }
      for (const [eventId, event] of Object.entries(db.timelineEvents)) {
        if (event.caseId === targetId) {
          delete db.timelineEvents[eventId];
        }
      }
      for (const [taskId, task] of Object.entries(db.tasks)) {
        if (task.caseId === targetId) {
          db.tasks[taskId] = { ...task, caseId: null };
        }
      }
      for (const [docId, doc] of Object.entries(db.documents)) {
        if (doc.caseId === targetId) {
          db.documents[docId] = { ...doc, caseId: null };
        }
      }
      for (const [payId, payment] of Object.entries(db.payments)) {
        if (payment.caseId === targetId) {
          db.payments[payId] = { ...payment, caseId: null };
        }
      }

      return targetId;
    });

    await syncEngine.enqueue({
      entityType: 'case',
      operation: 'DELETE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: {},
    });

    return { deleted: true, id: resolvedId };
  },

  addTimelineEvent: async (
    caseId: string,
    payload: {
      title: string;
      description?: string;
      date?: string;
      type?: CaseTimelineEvent['type'];
    },
  ): Promise<CaseTimelineEvent> => {
    const localId = `loc_tl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const isoDate = payload.date || new Date().toISOString();
    const type = payload.type ?? 'NOTE';
    const title = payload.title.trim();
    const description = payload.description?.trim() || null;

    const resolvedCaseId = await localDb.update((db) => {
      const targetCaseId = localDb.resolveId(db, caseId) ?? caseId;
      db.timelineEvents[localId] = {
        id: localId,
        caseId: targetCaseId,
        title,
        description,
        date: isoDate,
        type,
      };
      return targetCaseId;
    });

    await syncEngine.enqueue({
      entityType: 'timeline',
      operation: 'CREATE',
      localId,
      payload: {
        caseId: resolvedCaseId,
        title,
        description: description ?? undefined,
        date: isoDate,
        type,
      },
    });

    return {
      id: localId,
      title,
      description,
      date: isoDate,
      type,
    };
  },
};

export const CASE_FILTERS = ['All', 'Ongoing', 'Completed', 'On Hold'] as const;
export type CaseFilter = (typeof CASE_FILTERS)[number];

export const CASE_FILTER_STATUS: Record<Exclude<CaseFilter, 'All'>, CaseStatus> = {
  Ongoing: 'ACTIVE',
  Completed: 'DISPOSED',
  'On Hold': 'PENDING',
};

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  ACTIVE: 'Ongoing',
  PENDING: 'On Hold',
  DISPOSED: 'Completed',
  APPEALED: 'Appealed',
  ARCHIVED: 'Archived',
};

export const CASE_STATUS_VARIANTS: Record<CaseStatus, StatusVariant | undefined> = {
  ACTIVE: 'ONGOING',
  PENDING: 'ON HOLD',
  DISPOSED: 'COMPLETED',
  APPEALED: 'HEARING',
  ARCHIVED: undefined,
};

export const CASE_STATUS_OPTIONS: CaseStatus[] = [
  'ACTIVE',
  'PENDING',
  'DISPOSED',
  'APPEALED',
  'ARCHIVED',
];

export const caseStatusLabel = (status: CaseStatus): string =>
  CASE_STATUS_LABELS[status] ?? status;

export const caseStatusVariant = (status: CaseStatus): StatusVariant | undefined =>
  CASE_STATUS_VARIANTS[status];

export const formatCaseDate = (value?: string | null): string => formatDateDDMMYYYY(value);

export const formatCaseCurrency = (amount: number, currency?: string): string => {
  const prefs = usePrefsStore.getState();
  const activeCurrency = currency || prefs.currency || 'INR';
  const locale = getNumberLocale(prefs.language);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: activeCurrency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${activeCurrency} ${amount.toFixed(0)}`;
  }
};
