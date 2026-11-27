import { apiClient, buildApiUrl, Paginated } from '../lib/api-client';

export interface DocumentItem {
  id: string;
  organizationId: string;
  caseId?: string | null;
  clientId?: string | null;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storageKey: string;
  category?: string | null;
  summary?: string | null;
  createdAt: string;
  updatedAt: string;
  case?: { id: string; title: string; caseNumber: string } | null;
  client?: { id: string; name: string } | null;
  downloadToken?: string;
}

export interface UploadDocumentPayload {
  file: {
    uri: string;
    name: string;
    mimeType?: string;
  };
  caseId?: string;
  clientId?: string;
  category?: string;
  summary?: string;
}

export interface UpdateDocumentPayload {
  fileName?: string;
  caseId?: string | null;
  clientId?: string | null;
  category?: string | null;
  summary?: string | null;
}

export const DOCUMENT_CATEGORIES = ['All', 'Case Files', 'Client Docs', 'Templates'] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const documentsService = {
  list: (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      category?: string;
      caseId?: string;
      clientId?: string;
    } = {},
  ) => apiClient.get<Paginated<DocumentItem>>('/documents', { params: { ...params } }),

  get: (documentId: string) => apiClient.get<DocumentItem>(`/documents/${documentId}`),

  upload: (payload: UploadDocumentPayload) => {
    const formData = new FormData();
    formData.append('file', {
      uri: payload.file.uri,
      name: payload.file.name,
      type: payload.file.mimeType || 'application/octet-stream',
    } as unknown as Blob);

    if (payload.caseId) formData.append('caseId', payload.caseId);
    if (payload.clientId) formData.append('clientId', payload.clientId);
    if (payload.category) formData.append('category', payload.category);
    if (payload.summary) formData.append('summary', payload.summary);

    return apiClient.postForm<DocumentItem>('/documents/upload', formData);
  },

  update: (documentId: string, payload: UpdateDocumentPayload) =>
    apiClient.patch<DocumentItem>(`/documents/${documentId}`, payload),

  remove: (documentId: string) =>
    apiClient.delete<{ deleted: boolean; id: string }>(`/documents/${documentId}`),

  getDownloadUrl: (documentId: string, token: string) =>
    buildApiUrl(`/documents/${documentId}/download`, { token }),
};

export const getDocumentTypeBadge = (fileName: string, mimeType?: string): string => {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType?.includes('pdf')) return 'PDF';
  if (lower.endsWith('.zip') || mimeType?.includes('zip')) return 'ZIP';
  if (lower.endsWith('.doc') || lower.endsWith('.docx') || mimeType?.includes('word')) return 'DOC';
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || mimeType?.startsWith('image/')) {
    return 'IMG';
  }
  return 'FILE';
};

export const formatFileSize = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
