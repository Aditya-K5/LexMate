import { localDb } from '../lib/local-storage';
import {
  hydrateClientDetail,
  hydrateClientListItem,
  toStoredCase,
  toStoredClient,
  toStoredDocument,
  toStoredPayment,
} from '../lib/local-hydrator';
import { syncEngine } from '../lib/sync-engine';
import { apiClient, Paginated, paginateItems } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';
import type { CaseStatus } from './cases.service';
import type { PaymentStatus } from './payments.service';

export interface ClientListItem {
  id: string;
  name: string;
  email?: string | null;
  phone: string;
  address?: string | null;
  companyName?: string | null;
  notes?: string | null;
  activeCasesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClientCaseRef {
  id: string;
  title: string;
  caseNumber: string;
  court: string;
  status: CaseStatus;
  nextHearingDate?: string | null;
  createdAt: string;
}

export interface ClientDocumentRef {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  category?: string | null;
  caseId?: string | null;
  createdAt: string;
}

export interface ClientPaymentRef {
  id: string;
  caseId?: string | null;
  amount: number;
  paidAmount: number;
  currency: string;
  status: PaymentStatus;
  dueDate?: string | null;
  paidAt?: string | null;
  invoiceNumber?: string | null;
  createdAt: string;
  case?: { id: string; title: string; caseNumber: string } | null;
}

export interface ClientFinancialSummary {
  totalFee: number;
  totalPaid: number;
  totalDue: number;
  currency: string;
}

export interface ClientDetail extends Omit<ClientListItem, 'activeCasesCount'> {
  cases: ClientCaseRef[];
  documents: ClientDocumentRef[];
  payments: ClientPaymentRef[];
  financialSummary: ClientFinancialSummary;
}

export interface CreateClientPayload {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  companyName?: string;
  notes?: string;
}

export type UpdateClientPayload = Partial<{
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  companyName: string | null;
  notes: string | null;
}>;

export const clientsService = {
  list: async (
    params: { search?: string; page?: number; limit?: number } = {},
  ): Promise<Paginated<ClientListItem>> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<Paginated<ClientListItem>>('/clients', {
          params: { ...params },
        });

        let deletedIds = new Set<string>();
        await localDb.update((db) => {
          const dirtyIds = new Set(
            db.outbox.filter((op) => op.entityType === 'client').map((op) => op.localId),
          );
          deletedIds = new Set(
            db.outbox
              .filter((op) => op.entityType === 'client' && op.operation === 'DELETE')
              .map((op) => op.remoteId ?? op.localId),
          );
          const remoteIds = new Set((remote.data ?? []).map((c) => c.id));
          if (
            !params.search &&
            (params.page ?? 1) === 1 &&
            (remote.meta?.total ?? 0) <= (remote.data?.length ?? 0)
          ) {
            for (const existingId of Object.keys(db.clients)) {
              if (!existingId.startsWith('loc_') && !dirtyIds.has(existingId) && !remoteIds.has(existingId)) {
                delete db.clients[existingId];
              }
            }
          }
          (remote.data ?? []).forEach((c) => {
            if (!dirtyIds.has(c.id)) {
              db.clients[c.id] = toStoredClient(c);
            }
          });
        });

        const visibleRemote = (remote.data ?? []).filter((c) => !deletedIds.has(c.id));
        const filteredRemote: Paginated<ClientListItem> =
          visibleRemote.length === (remote.data ?? []).length
            ? remote
            : {
                data: visibleRemote,
                meta: {
                  ...remote.meta,
                  total: Math.max(0, remote.meta.total - ((remote.data?.length ?? 0) - visibleRemote.length)),
                },
              };

        // Include any unsynced local clients so offline creations stay visible until synced
        const db = await localDb.load();
        const pendingLocal = Object.values(db.clients)
          .filter((c) => c.id.startsWith('loc_'))
          .map((c) => hydrateClientListItem(db, c));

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
        // Offline/network fallback handled below
      }
    }

    const db = await localDb.load();
    let list = Object.values(db.clients)
      .map((c) => hydrateClientListItem(db, c))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.email && c.email.toLowerCase().includes(q)) ||
          (c.companyName && c.companyName.toLowerCase().includes(q)),
      );
    }

    return paginateItems(list, params.page, params.limit);
  },

  get: async (clientId: string): Promise<ClientDetail> => {
    const dbSnapshot = await localDb.load();
    const resolvedId = localDb.resolveId(dbSnapshot, clientId) ?? clientId;
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated && !resolvedId.startsWith('loc_')) {
      try {
        const remote = await apiClient.get<ClientDetail>(`/clients/${resolvedId}`);
        await localDb.update((db) => {
          db.clients[remote.id] = {
            id: remote.id,
            name: remote.name,
            phone: remote.phone,
            email: remote.email ?? null,
            address: remote.address ?? null,
            companyName: remote.companyName ?? null,
            notes: remote.notes ?? null,
            createdAt: remote.createdAt,
            updatedAt: remote.updatedAt,
          };
          remote.cases.forEach((c) => {
            if (!db.cases[c.id]) {
              db.cases[c.id] = toStoredCase(
                {
                  id: c.id,
                  organizationId: db.defaultOrgId,
                  clientId: remote.id,
                  caseNumber: c.caseNumber,
                  caseType: 'Civil',
                  court: c.court,
                  status: c.status,
                  title: c.title,
                  nextHearingDate: c.nextHearingDate ?? null,
                  createdAt: c.createdAt,
                  updatedAt: c.createdAt,
                  client: { id: remote.id, name: remote.name },
                },
                db.defaultOrgId,
              );
            }
          });
          remote.documents.forEach((d) => {
            if (!db.documents[d.id]) {
              db.documents[d.id] = toStoredDocument(
                {
                  id: d.id,
                  organizationId: db.defaultOrgId,
                  clientId: remote.id,
                  caseId: d.caseId ?? null,
                  fileName: d.fileName,
                  fileSize: d.fileSize,
                  mimeType: d.mimeType,
                  storageKey: '',
                  category: d.category ?? null,
                  createdAt: d.createdAt,
                  updatedAt: d.createdAt,
                },
                db.defaultOrgId,
              );
            }
          });
          remote.payments.forEach((p) => {
            if (!db.payments[p.id]) {
              db.payments[p.id] = toStoredPayment(
                {
                  id: p.id,
                  organizationId: db.defaultOrgId,
                  clientId: remote.id,
                  caseId: p.caseId ?? null,
                  amount: p.amount,
                  paidAmount: p.paidAmount,
                  currency: p.currency,
                  status: p.status,
                  dueDate: p.dueDate ?? null,
                  paidAt: p.paidAt ?? null,
                  invoiceNumber: p.invoiceNumber ?? null,
                  createdAt: p.createdAt,
                  updatedAt: p.createdAt,
                  client: { id: remote.id, name: remote.name },
                  case: p.case ?? null,
                },
                db.defaultOrgId,
              );
            }
          });
        });
        return remote;
      } catch {
        // Offline fallback below
      }
    }

    const db = await localDb.load();
    const client = db.clients[resolvedId];
    if (!client) {
      throw new Error('Client not found in local storage');
    }

    return hydrateClientDetail(db, client);
  },

  create: async (payload: CreateClientPayload): Promise<ClientListItem> => {
    const now = new Date().toISOString();
    const localId = `loc_cli_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const created = await localDb.update((db) => {
      db.clients[localId] = {
        id: localId,
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        email: payload.email?.trim() || null,
        address: payload.address?.trim() || null,
        companyName: payload.companyName?.trim() || null,
        notes: payload.notes?.trim() || null,
        createdAt: now,
        updatedAt: now,
      };
      return hydrateClientListItem(db, db.clients[localId]);
    });

    await syncEngine.enqueue({
      entityType: 'client',
      operation: 'CREATE',
      localId,
      payload: {
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        ...(payload.email?.trim() ? { email: payload.email.trim() } : {}),
        ...(payload.address?.trim() ? { address: payload.address.trim() } : {}),
        ...(payload.companyName?.trim() ? { companyName: payload.companyName.trim() } : {}),
        ...(payload.notes?.trim() ? { notes: payload.notes.trim() } : {}),
      },
    });

    return created;
  },

  update: async (clientId: string, payload: UpdateClientPayload): Promise<ClientListItem> => {
    const now = new Date().toISOString();

    const { resolvedId, updated } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, clientId) ?? clientId;
      const existing = db.clients[targetId];
      if (!existing) {
        return {
          resolvedId: targetId,
          updated: {
            id: targetId,
            name: payload.name ?? '',
            phone: payload.phone ?? '',
            activeCasesCount: 0,
            createdAt: now,
            updatedAt: now,
          } as ClientListItem,
        };
      }

      db.clients[targetId] = {
        ...existing,
        ...payload,
        updatedAt: now,
      };
      return {
        resolvedId: targetId,
        updated: hydrateClientListItem(db, db.clients[targetId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'client',
      operation: 'UPDATE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: { ...payload },
    });

    return updated;
  },

  remove: async (clientId: string): Promise<{ deleted: boolean; id: string }> => {
    const resolvedId = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, clientId) ?? clientId;
      delete db.clients[targetId];
      return targetId;
    });

    await syncEngine.enqueue({
      entityType: 'client',
      operation: 'DELETE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: {},
    });

    return { deleted: true, id: resolvedId };
  },
};

export const clientInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${second}`.toUpperCase();
};
