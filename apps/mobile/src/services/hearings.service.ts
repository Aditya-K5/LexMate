import { apiClient, Paginated } from '../lib/api-client';
import type { StatusVariant } from '../components/ui/StatusBadge';
import type { TaskItem } from './tasks.service';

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
  list: (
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
  ) => apiClient.get<Paginated<HearingItem>>('/hearings', { params: { ...params } }),

  calendar: (params: { fromDate?: string; toDate?: string } = {}) =>
    apiClient.get<CalendarFeed>('/hearings/calendar', { params: { ...params } }),

  get: (hearingId: string) => apiClient.get<HearingItem>(`/hearings/${hearingId}`),

  create: (payload: HearingWritePayload) => apiClient.post<HearingItem>('/hearings', payload),

  update: (hearingId: string, payload: Partial<HearingWritePayload>) =>
    apiClient.patch<HearingItem>(`/hearings/${hearingId}`, payload),

  remove: (hearingId: string) =>
    apiClient.delete<{ deleted: boolean; id: string }>(`/hearings/${hearingId}`),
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

export const formatHearingDate = (isoDate: string): string => {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
