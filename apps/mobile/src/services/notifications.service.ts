import { apiClient, PageMeta } from '../lib/api-client';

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
  list: (params: { page?: number; limit?: number; type?: NotificationType; unreadOnly?: boolean } = {}) =>
    apiClient.get<NotificationsListResponse>('/notifications', { params: { ...params } }),

  unreadCount: () => apiClient.get<{ unreadCount: number }>('/notifications/unread-count'),

  sync: () => apiClient.post<{ createdCount: number }>('/notifications/sync'),

  markAsRead: (notificationId: string) =>
    apiClient.patch<NotificationItem>(`/notifications/${notificationId}/read`),

  markAllAsRead: () => apiClient.patch<{ updatedCount: number }>('/notifications/read-all'),

  remove: (notificationId: string) =>
    apiClient.delete<{ deleted: boolean; id: string }>(`/notifications/${notificationId}`),
};
