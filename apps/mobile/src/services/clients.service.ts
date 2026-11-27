import { apiClient, Paginated } from '../lib/api-client';
import type { CaseStatus } from './cases.service';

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

export interface ClientDetail extends Omit<ClientListItem, 'activeCasesCount'> {
  cases: ClientCaseRef[];
}

export interface CreateClientPayload {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  companyName?: string;
  notes?: string;
}

export const clientsService = {
  list: (params: { search?: string; page?: number; limit?: number } = {}) =>
    apiClient.get<Paginated<ClientListItem>>('/clients', { params: { ...params } }),

  get: (clientId: string) => apiClient.get<ClientDetail>(`/clients/${clientId}`),

  create: (payload: CreateClientPayload) => apiClient.post<ClientListItem>('/clients', payload),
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
