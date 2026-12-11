import { localDb } from '../lib/local-storage';
import {
  hydrateNotificationItem,
  toStoredNotification,
} from '../lib/local-hydrator';
import { syncEngine } from '../lib/sync-engine';
import { apiClient, PageMeta, paginateItems } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';
import { formatDateDDMMYYYY } from '../utils/date';
import { syncDeviceReminders } from '../utils/local-notifications';

export type NotificationType =
  | 'HEARING_REMINDER'
  | 'TASK_DUE'
  | 'PAYMENT_DUE'
  | 'CASE_ACTIVITY'
  | 'SYSTEM';

export interface NotificationItem {
  id: string;
  organizationId: string;
  userId?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
  isRead: boolean;
  readAt?: string | null;
  scheduledFor?: string | null;
  createdAt: string;
}

export interface NotificationsListResponse {
  data: NotificationItem[];
  meta: PageMeta & { unreadCount: number };
}

export const notificationsService = {
  list: async (
    params: { page?: number; limit?: number; type?: NotificationType; unreadOnly?: boolean } = {},
  ): Promise<NotificationsListResponse> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<NotificationsListResponse>('/notifications', {
          params: { ...params },
        });
        await localDb.update((db) => {
          (remote.data ?? []).forEach((n) => {
            db.notifications[n.id] = toStoredNotification(n, db.defaultOrgId);
          });
        });
        return remote;
      } catch {
        // Fall back to local notifications
      }
    }

    const db = await localDb.load();
    let list = Object.values(db.notifications)
      .map((n) => hydrateNotificationItem(db, n))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const unreadCount = list.filter((n) => !n.isRead).length;
    if (params.type) list = list.filter((n) => n.type === params.type);
    if (params.unreadOnly) list = list.filter((n) => !n.isRead);

    const result = paginateItems(list, params.page, params.limit);
    return {
      data: result.data,
      meta: { ...result.meta, unreadCount },
    };
  },

  unreadCount: async (): Promise<{ unreadCount: number }> => {
    const { isAuthenticated } = useAuthStore.getState();
    if (isAuthenticated) {
      try {
        return await apiClient.get<{ unreadCount: number }>('/notifications/unread-count');
      } catch {
        // Fall back to local
      }
    }
    const db = await localDb.load();
    const unreadCount = Object.values(db.notifications).filter((n) => !n.isRead).length;
    return { unreadCount };
  },

  /**
   * Synchronizes alerts from cloud if online, or synthesizes due/hearing reminders locally when offline.
   */
  sync: async (): Promise<{ createdCount: number }> => {
    const { isAuthenticated } = useAuthStore.getState();
    if (isAuthenticated) {
      try {
        const res = await apiClient.post<{ createdCount: number }>('/notifications/sync');
        void syncDeviceReminders();
        return res;
      } catch {
        // Fall back to local alert generation
      }
    }

    let createdCount = 0;
    const now = Date.now();
    const inSevenDays = now + 7 * 24 * 60 * 60 * 1000;
    const inThreeDays = now + 3 * 24 * 60 * 60 * 1000;

    await localDb.update((db) => {
      const hearingDaysByCase = new Set<string>();

      Object.values(db.hearings).forEach((h) => {
        if (h.status !== 'SCHEDULED') return;
        hearingDaysByCase.add(`${h.caseId}:${h.date.slice(0, 10)}`);
        const ts = new Date(h.date).getTime();
        const alertId = `loc_notif_h_${h.id}`;
        if (ts >= now - 3600_000 && ts <= inSevenDays && !db.notifications[alertId]) {
          db.notifications[alertId] = {
            id: alertId,
            type: 'HEARING_REMINDER',
            title: `Upcoming Hearing: ${h.title}`,
            body: `${h.court} · ${formatDateDDMMYYYY(h.date)}`,
            entityType: 'Hearing',
            entityId: h.id,
            isRead: false,
            scheduledFor: h.date,
            createdAt: new Date().toISOString(),
          };
          createdCount += 1;
        }
      });

      Object.values(db.cases).forEach((c) => {
        if (!c.nextHearingDate || (c.status !== 'ACTIVE' && c.status !== 'PENDING' && c.status !== 'APPEALED')) {
          return;
        }
        const dayKey = `${c.id}:${c.nextHearingDate.slice(0, 10)}`;
        if (hearingDaysByCase.has(dayKey)) return;

        const ts = new Date(c.nextHearingDate).getTime();
        const alertId = `loc_notif_c_${c.id}_${c.nextHearingDate.slice(0, 10)}`;
        if (ts >= now - 3600_000 && ts <= inSevenDays && !db.notifications[alertId]) {
          db.notifications[alertId] = {
            id: alertId,
            type: 'HEARING_REMINDER',
            title: `Next Hearing: ${c.title}`,
            body: `${c.caseNumber} · ${c.court} · ${formatDateDDMMYYYY(c.nextHearingDate)}`,
            entityType: 'Case',
            entityId: c.id,
            isRead: false,
            scheduledFor: c.nextHearingDate,
            createdAt: new Date().toISOString(),
          };
          createdCount += 1;
        }
      });

      Object.values(db.tasks).forEach((t) => {
        if (t.status === 'COMPLETED' || t.status === 'CANCELLED' || !t.dueDate) return;
        const ts = new Date(t.dueDate).getTime();
        const alertId = `loc_notif_t_${t.id}`;
        if (ts <= inThreeDays && !db.notifications[alertId]) {
          const isOverdue = ts < now;
          db.notifications[alertId] = {
            id: alertId,
            type: 'TASK_DUE',
            title: isOverdue ? `Overdue Task: ${t.title}` : `Task Due Soon: ${t.title}`,
            body: `Priority: ${t.priority} · Due ${formatDateDDMMYYYY(t.dueDate)}`,
            entityType: 'Task',
            entityId: t.id,
            isRead: false,
            scheduledFor: t.dueDate,
            createdAt: new Date().toISOString(),
          };
          createdCount += 1;
        }
      });

      Object.values(db.payments).forEach((p) => {
        if (p.status === 'PAID' || p.status === 'REFUNDED' || !p.dueDate) return;
        const remaining = Math.max(p.amount - p.paidAmount, 0);
        if (remaining <= 0) return;

        const ts = new Date(p.dueDate).getTime();
        const alertId = `loc_notif_p_${p.id}`;
        if (ts <= inThreeDays && !db.notifications[alertId]) {
          const isOverdue = ts < now;
          db.notifications[alertId] = {
            id: alertId,
            type: 'PAYMENT_DUE',
            title: isOverdue
              ? `Overdue Payment: ${p.invoiceNumber || 'Invoice'}`
              : `Payment Due: ${p.invoiceNumber || 'Invoice'}`,
            body: `Remaining ${p.currency} ${remaining.toLocaleString('en-IN')} · Due ${formatDateDDMMYYYY(p.dueDate)}`,
            entityType: 'Payment',
            entityId: p.id,
            isRead: false,
            scheduledFor: p.dueDate,
            createdAt: new Date().toISOString(),
          };
          createdCount += 1;
        }
      });
    });

    void syncDeviceReminders();
    return { createdCount };
  },

  markAsRead: async (notificationId: string): Promise<NotificationItem> => {
    const now = new Date().toISOString();
    const updated = await localDb.update((db) => {
      const target = db.notifications[notificationId];
      if (target) {
        target.isRead = true;
        target.readAt = now;
        return hydrateNotificationItem(db, target);
      }
      return null;
    });

    if (!notificationId.startsWith('loc_')) {
      await syncEngine.enqueue({
        entityType: 'notification',
        operation: 'MARK_READ',
        localId: notificationId,
        remoteId: notificationId,
        payload: {},
      });
    }

    if (updated) return updated;
    return apiClient.patch<NotificationItem>(`/notifications/${notificationId}/read`);
  },

  markAllAsRead: async (): Promise<{ updatedCount: number }> => {
    const now = new Date().toISOString();
    const updatedCount = await localDb.update((db) => {
      let count = 0;
      Object.values(db.notifications).forEach((n) => {
        if (!n.isRead) {
          n.isRead = true;
          n.readAt = now;
          count += 1;
        }
      });
      return count;
    });

    await syncEngine.enqueue({
      entityType: 'notification',
      operation: 'MARK_ALL_READ',
      localId: 'all',
      payload: {},
    });

    return { updatedCount };
  },

  remove: async (notificationId: string): Promise<{ deleted: boolean; id: string }> => {
    await localDb.update((db) => {
      delete db.notifications[notificationId];
    });

    if (!notificationId.startsWith('loc_')) {
      await syncEngine.enqueue({
        entityType: 'notification',
        operation: 'DELETE',
        localId: notificationId,
        remoteId: notificationId,
        payload: {},
      });
    }

    return { deleted: true, id: notificationId };
  },
};
