import { apiClient, PageMeta } from '../lib/api-client';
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
  list: (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: PaymentStatus;
      clientId?: string;
      caseId?: string;
    } = {},
  ) => apiClient.get<PaymentsListResponse>('/payments', { params: { ...params } }),

  get: (paymentId: string) => apiClient.get<PaymentItem>(`/payments/${paymentId}`),

  create: (payload: CreatePaymentPayload) => apiClient.post<PaymentItem>('/payments', payload),

  update: (paymentId: string, payload: UpdatePaymentPayload) =>
    apiClient.patch<PaymentItem>(`/payments/${paymentId}`, payload),

  recordPayment: (paymentId: string, paymentAmount: number) =>
    apiClient.post<PaymentItem>(`/payments/${paymentId}/record`, { paymentAmount }),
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
