import { apiClient, Paginated } from '../lib/api-client';
import type { StatusVariant } from '../components/ui/StatusBadge';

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
  caseNumber: string;
  caseType: string;
  court: string;
  title: string;
  judge?: string;
  summary?: string;
  status?: CaseStatus;
  nextHearingDate?: string | null;
}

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
  list: (params: ListCasesParams = {}) =>
    apiClient.get<Paginated<CaseListItem>>('/cases', { params: { ...params } }),

  get: (caseId: string) => apiClient.get<CaseDetail>(`/cases/${caseId}`),

  create: (payload: CaseWritePayload) => apiClient.post<CaseListItem>('/cases', payload),

  update: (caseId: string, payload: Partial<CaseWritePayload>) =>
    apiClient.patch<CaseListItem>(`/cases/${caseId}`, payload),
};

// ==========================================
// Figma filter pills <-> API status mapping
// ==========================================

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

export const formatCaseDate = (value?: string | null): string => {
  if (!value) {
    return '—';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }

  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const formatCaseCurrency = (amount: number, currency = 'INR'): string => {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(0)}`;
  }
};
