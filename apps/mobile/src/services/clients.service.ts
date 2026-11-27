import { apiClient, Paginated } from '../lib/api-client';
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
  list: (params: { search?: string; page?: number; limit?: number } = {}) =>
    apiClient.get<Paginated<ClientListItem>>('/clients', { params: { ...params } }),

  get: (clientId: string) => apiClient.get<ClientDetail>(`/clients/${clientId}`),

  create: (payload: CreateClientPayload) => apiClient.post<ClientListItem>('/clients', payload),

  update: (clientId: string, payload: UpdateClientPayload) =>
    apiClient.patch<ClientListItem>(`/clients/${clientId}`, payload),

  remove: (clientId: string) =>
    apiClient.delete<{ deleted: boolean; id: string }>(`/clients/${clientId}`),
};

/**
 * Derives up-to-two-letter initials for AvatarCircle from a client name.
 */
export const clientInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return '?';
  }

  const first = parts[0]?.[0] ?? '';
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';

  return `${first}${second}`.toUpperCase();
};
