import { localDb } from '../lib/local-storage';
import { hydratePaymentItem, toStoredPayment } from '../lib/local-hydrator';
import { syncEngine } from '../lib/sync-engine';
import { apiClient, PageMeta } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';
import type { StatusVariant } from '../components/ui/StatusBadge';

export type PaymentStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'REFUNDED';

export interface PaymentItem {
  id: string;
  organizationId: string;
  clientId: string;
  caseId?: string | null;
  amount: number;
  paidAmount: number;
  currency: string;
  status: PaymentStatus;
  dueDate?: string | null;
  paidAt?: string | null;
  invoiceNumber?: string | null;
  createdAt: string;
  updatedAt: string;
  client: { id: string; name: string; email?: string | null; phone?: string | null };
  case?: { id: string; title: string; caseNumber: string } | null;
}

export interface PaymentsSummary {
  totalAmount: number;
  totalCollected: number;
  totalPending: number;
  overdueCount: number;
  currency: string;
}

export interface PaymentsListResponse {
  data: PaymentItem[];
  summary: PaymentsSummary;
  meta: PageMeta;
}

export interface CreatePaymentPayload {
  clientId: string;
  caseId?: string;
  amount: number;
  paidAmount?: number;
  currency?: string;
  status?: PaymentStatus;
  dueDate?: string;
  invoiceNumber?: string;
}

export type UpdatePaymentPayload = Partial<{
  caseId: string | null;
  amount: number;
  paidAmount: number;
  currency: string;
  status: PaymentStatus;
  dueDate: string | null;
  paidAt: string | null;
  invoiceNumber: string | null;
}>;

export const PAYMENT_FILTERS = ['All', 'Pending', 'Partial', 'Paid', 'Overdue'] as const;
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number];

export const PAYMENT_FILTER_STATUS: Record<Exclude<PaymentFilter, 'All'>, PaymentStatus> = {
  Pending: 'PENDING',
  Partial: 'PARTIAL',
  Paid: 'PAID',
  Overdue: 'OVERDUE',
};

export const PAYMENT_STATUS_OPTIONS: PaymentStatus[] = [
  'PENDING',
  'PARTIAL',
  'PAID',
  'OVERDUE',
  'REFUNDED',
];

export const paymentsService = {
  list: async (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: PaymentStatus;
      clientId?: string;
      caseId?: string;
    } = {},
  ): Promise<PaymentsListResponse> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<PaymentsListResponse>('/payments', {
          params: { ...params },
        });

        await localDb.update((db) => {
          const dirtyIds = new Set(
            db.outbox.filter((op) => op.entityType === 'payment').map((op) => op.localId),
          );
          (remote.data ?? []).forEach((p) => {
            if (p.organizationId) db.defaultOrgId = p.organizationId;
            if (!dirtyIds.has(p.id)) {
              db.payments[p.id] = toStoredPayment(p, db.defaultOrgId);
            }
          });
        });

        const db = await localDb.load();
        const pendingLocal = Object.values(db.payments)
          .filter((p) => {
            if (!p.id.startsWith('loc_')) return false;
            if (params.status && p.status !== params.status) return false;
            if (params.clientId && p.clientId !== params.clientId) return false;
            if (params.caseId && p.caseId !== params.caseId) return false;
            return true;
          })
          .map((p) => hydratePaymentItem(db, p));

        if (pendingLocal.length === 0) {
          return remote;
        }

        const merged = [...pendingLocal, ...(remote.data ?? [])];
        const extraTotal = pendingLocal.reduce((s, p) => s + p.amount, 0);
        const extraCollected = pendingLocal.reduce((s, p) => s + p.paidAmount, 0);
        return {
          data: merged,
          summary: {
            ...remote.summary,
            totalAmount: remote.summary.totalAmount + extraTotal,
            totalCollected: remote.summary.totalCollected + extraCollected,
            totalPending: remote.summary.totalPending + Math.max(0, extraTotal - extraCollected),
            overdueCount:
              remote.summary.overdueCount + pendingLocal.filter((p) => p.status === 'OVERDUE').length,
          },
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
    let list = Object.values(db.payments)
      .map((p) => hydratePaymentItem(db, p))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    if (params.status) list = list.filter((p) => p.status === params.status);
    if (params.clientId) {
      const targetClientId = localDb.resolveId(db, params.clientId) ?? params.clientId;
      list = list.filter((p) => p.clientId === targetClientId || p.clientId === params.clientId);
    }
    if (params.caseId) {
      const targetCaseId = localDb.resolveId(db, params.caseId) ?? params.caseId;
      list = list.filter((p) => p.caseId === targetCaseId || p.caseId === params.caseId);
    }
    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.client.name.toLowerCase().includes(q) ||
          (p.invoiceNumber && p.invoiceNumber.toLowerCase().includes(q)) ||
          (p.case?.title && p.case.title.toLowerCase().includes(q)),
      );
    }

    const totalAmount = list.reduce((sum, p) => sum + (p.amount || 0), 0);
    const totalCollected = list.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
    const totalPending = Math.max(0, totalAmount - totalCollected);
    const overdueCount = list.filter((p) => p.status === 'OVERDUE').length;

    const page = params.page ?? 1;
    const limit = params.limit ?? 50;
    const paginated = list.slice((page - 1) * limit, page * limit);

    return {
      data: paginated,
      summary: {
        totalAmount,
        totalCollected,
        totalPending,
        overdueCount,
        currency: list[0]?.currency ?? 'INR',
      },
      meta: {
        total: list.length,
        page,
        limit,
        totalPages: Math.ceil(list.length / limit) || 1,
      },
    };
  },

  get: async (paymentId: string): Promise<PaymentItem> => {
    const dbSnapshot = await localDb.load();
    const resolvedId = localDb.resolveId(dbSnapshot, paymentId) ?? paymentId;
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated && !resolvedId.startsWith('loc_')) {
      try {
        const remote = await apiClient.get<PaymentItem>(`/payments/${resolvedId}`);
        await localDb.update((db) => {
          db.payments[remote.id] = toStoredPayment(remote, db.defaultOrgId);
        });
        return remote;
      } catch {
        // Fall back
      }
    }

    const db = await localDb.load();
    const item = db.payments[resolvedId];
    if (!item) throw new Error('Payment not found in local storage');
    return hydratePaymentItem(db, item);
  },

  create: async (payload: CreatePaymentPayload): Promise<PaymentItem> => {
    const now = new Date().toISOString();
    const localId = `loc_pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const { created, resolvedClientId, resolvedCaseId, invoiceNumber } = await localDb.update((db) => {
      const targetClientId = localDb.resolveId(db, payload.clientId) ?? payload.clientId;
      const targetCaseId = payload.caseId
        ? (localDb.resolveId(db, payload.caseId) ?? payload.caseId)
        : null;
      const client = db.clients[targetClientId];
      const matchedCase = targetCaseId ? db.cases[targetCaseId] : undefined;
      const paid = payload.paidAmount ?? 0;
      const status: PaymentStatus =
        payload.status ?? (paid >= payload.amount ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING');
      const inv =
        payload.invoiceNumber?.trim() || `INV-${Math.floor(1000 + Math.random() * 9000)}`;

      db.payments[localId] = {
        id: localId,
        clientId: targetClientId,
        caseId: targetCaseId,
        amount: payload.amount,
        paidAmount: paid,
        currency: payload.currency ?? 'INR',
        status,
        dueDate: payload.dueDate || null,
        paidAt: status === 'PAID' ? now : null,
        invoiceNumber: inv,
        clientNameFallback: client?.name,
        caseTitleFallback: matchedCase?.title,
        caseNumberFallback: matchedCase?.caseNumber,
        createdAt: now,
        updatedAt: now,
      };
      return {
        resolvedClientId: targetClientId,
        resolvedCaseId: targetCaseId,
        invoiceNumber: inv,
        created: hydratePaymentItem(db, db.payments[localId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'payment',
      operation: 'CREATE',
      localId,
      payload: {
        ...payload,
        clientId: resolvedClientId,
        caseId: resolvedCaseId ?? undefined,
        invoiceNumber,
      },
    });

    return created;
  },

  update: async (paymentId: string, payload: UpdatePaymentPayload): Promise<PaymentItem> => {
    const now = new Date().toISOString();

    const { resolvedId, updated } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, paymentId) ?? paymentId;
      const existing = db.payments[targetId];
      if (!existing) {
        return {
          resolvedId: targetId,
          updated: {
            id: targetId,
            organizationId: db.defaultOrgId,
            clientId: '',
            amount: payload.amount ?? 0,
            paidAmount: payload.paidAmount ?? 0,
            currency: payload.currency ?? 'INR',
            status: payload.status ?? 'PENDING',
            createdAt: now,
            updatedAt: now,
            client: { id: '', name: 'Client' },
          } as PaymentItem,
        };
      }

      db.payments[targetId] = {
        ...existing,
        ...payload,
        updatedAt: now,
      };
      return {
        resolvedId: targetId,
        updated: hydratePaymentItem(db, db.payments[targetId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'payment',
      operation: 'UPDATE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: { ...payload },
    });

    return updated;
  },

  recordPayment: async (paymentId: string, paymentAmount: number): Promise<PaymentItem> => {
    const now = new Date().toISOString();
    const { resolvedId, updated } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, paymentId) ?? paymentId;
      const existing = db.payments[targetId];
      if (!existing) {
        return { resolvedId: targetId, updated: null as PaymentItem | null };
      }

      const newPaid = Math.min(existing.amount, (existing.paidAmount || 0) + paymentAmount);
      const status: PaymentStatus =
        newPaid >= existing.amount ? 'PAID' : newPaid > 0 ? 'PARTIAL' : existing.status;

      db.payments[targetId] = {
        ...existing,
        paidAmount: newPaid,
        status,
        paidAt: now,
        updatedAt: now,
      };
      return {
        resolvedId: targetId,
        updated: hydratePaymentItem(db, db.payments[targetId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'payment',
      operation: 'RECORD_PAYMENT',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: { paymentAmount },
    });

    if (updated) return updated;
    return apiClient.post<PaymentItem>(`/payments/${resolvedId}/record`, { paymentAmount });
  },
};

export const paymentStatusVariant = (status: PaymentStatus): StatusVariant | undefined => {
  switch (status) {
    case 'PAID':
      return 'COMPLETED';
    case 'PARTIAL':
      return 'ON HOLD';
    case 'OVERDUE':
    case 'PENDING':
      return 'DEADLINE';
    case 'REFUNDED':
    default:
      return undefined;
  }
};
