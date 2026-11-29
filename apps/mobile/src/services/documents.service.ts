import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { localDb } from '../lib/local-storage';
import { hydrateDocumentItem, toStoredDocument } from '../lib/local-hydrator';
import { syncEngine } from '../lib/sync-engine';
import { apiClient, buildApiUrl, Paginated, paginateItems } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';
import { buildJpegPdfBase64 } from '../utils/image-pdf';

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
  localUri?: string;
}

export interface UploadDocumentPayload {
  file: {
    uri: string;
    name: string;
    mimeType?: string;
    size?: number;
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
  list: async (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      category?: string;
      caseId?: string;
      clientId?: string;
    } = {},
  ): Promise<Paginated<DocumentItem>> => {
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated) {
      try {
        const remote = await apiClient.get<Paginated<DocumentItem>>('/documents', {
          params: { ...params },
        });

        await localDb.update((db) => {
          const dirtyIds = new Set(
            db.outbox.filter((op) => op.entityType === 'document').map((op) => op.localId),
          );
          (remote.data ?? []).forEach((d) => {
            if (d.organizationId) db.defaultOrgId = d.organizationId;
            if (!dirtyIds.has(d.id)) {
              db.documents[d.id] = toStoredDocument(
                d,
                db.defaultOrgId,
                db.documents[d.id]?.localUri,
              );
            }
          });
        });

        const db = await localDb.load();
        const pendingLocal = Object.values(db.documents)
          .filter((d) => {
            if (!d.id.startsWith('loc_')) return false;
            if (params.category && params.category !== 'All' && d.category !== params.category) {
              return false;
            }
            if (params.caseId && d.caseId !== params.caseId) return false;
            if (params.clientId && d.clientId !== params.clientId) return false;
            return true;
          })
          .map((d) => hydrateDocumentItem(db, d));

        if (pendingLocal.length === 0) {
          return remote;
        }

        const merged = [...pendingLocal, ...(remote.data ?? [])];
        return {
          data: merged,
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
    let list = Object.values(db.documents)
      .map((d) => hydrateDocumentItem(db, d))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    if (params.category && params.category !== 'All') {
      list = list.filter((d) => d.category === params.category);
    }
    if (params.caseId) {
      const targetCaseId = localDb.resolveId(db, params.caseId) ?? params.caseId;
      list = list.filter((d) => d.caseId === targetCaseId || d.caseId === params.caseId);
    }
    if (params.clientId) {
      const targetClientId = localDb.resolveId(db, params.clientId) ?? params.clientId;
      list = list.filter((d) => d.clientId === targetClientId || d.clientId === params.clientId);
    }
    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter(
        (d) =>
          d.fileName.toLowerCase().includes(q) ||
          (d.summary && d.summary.toLowerCase().includes(q)) ||
          (d.category && d.category.toLowerCase().includes(q)),
      );
    }

    return paginateItems(list, params.page, params.limit);
  },

  get: async (documentId: string): Promise<DocumentItem> => {
    const dbSnapshot = await localDb.load();
    const resolvedId = localDb.resolveId(dbSnapshot, documentId) ?? documentId;
    const { isAuthenticated } = useAuthStore.getState();

    if (isAuthenticated && !resolvedId.startsWith('loc_')) {
      try {
        const remote = await apiClient.get<DocumentItem>(`/documents/${resolvedId}`);
        await localDb.update((db) => {
          db.documents[remote.id] = toStoredDocument(
            remote,
            db.defaultOrgId,
            db.documents[remote.id]?.localUri,
          );
        });
        return {
          ...remote,
          localUri: dbSnapshot.documents[resolvedId]?.localUri,
        };
      } catch {
        // Fall back to local
      }
    }

    const db = await localDb.load();
    const item = db.documents[resolvedId];
    if (!item) throw new Error('Document not found in local storage');
    return hydrateDocumentItem(db, item);
  },

  /**
   * Copies file binary to compact `kanoondeck_db/docs` folder without duplicating base64 into JSON,
   * indexes metadata in normalized local DB, and queues raw-offset chunked cloud upload.
   */
  upload: async (payload: UploadDocumentPayload): Promise<DocumentItem> => {
    const now = new Date().toISOString();
    const localId = `loc_doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safeName = payload.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');

    let localTargetUri = payload.file.uri;
    let fileSize = payload.file.size ?? 0;

    if (Platform.OS !== 'web') {
      try {
        const docsDir = await localDb.getDocsDir();
        localTargetUri = `${docsDir}${localId}_${safeName}`;
        await FileSystem.copyAsync({
          from: payload.file.uri,
          to: localTargetUri,
        });
        const info = await FileSystem.getInfoAsync(localTargetUri);
        if (info.exists && !info.isDirectory && typeof info.size === 'number') {
          fileSize = info.size;
        }
      } catch (err) {
        console.warn('[DocumentsService] Local file copy fallback:', err);
        localTargetUri = payload.file.uri;
      }
    }

    const { created, resolvedCaseId, resolvedClientId } = await localDb.update((db) => {
      const targetCaseId = payload.caseId
        ? (localDb.resolveId(db, payload.caseId) ?? payload.caseId)
        : null;
      const targetClientId = payload.clientId
        ? (localDb.resolveId(db, payload.clientId) ?? payload.clientId)
        : null;
      const matchedCase = targetCaseId ? db.cases[targetCaseId] : undefined;
      const matchedClient = targetClientId ? db.clients[targetClientId] : undefined;

      db.documents[localId] = {
        id: localId,
        caseId: targetCaseId,
        clientId: targetClientId,
        fileName: payload.file.name,
        fileSize,
        mimeType: payload.file.mimeType || 'application/octet-stream',
        storageKey: `local://${localId}`,
        category: payload.category || (targetCaseId ? 'Case Files' : 'Client Docs'),
        summary: payload.summary?.trim() || null,
        localUri: localTargetUri,
        caseTitleFallback: matchedCase?.title,
        caseNumberFallback: matchedCase?.caseNumber,
        clientNameFallback: matchedClient?.name,
        createdAt: now,
        updatedAt: now,
      };
      return {
        resolvedCaseId: targetCaseId,
        resolvedClientId: targetClientId,
        created: hydrateDocumentItem(db, db.documents[localId]),
      };
    });

    await localDb.enforceDocCacheBudget();

    await syncEngine.enqueue({
      entityType: 'document',
      operation: 'UPLOAD_CHUNKED',
      localId,
      payload: {
        fileName: payload.file.name,
        mimeType: payload.file.mimeType || 'application/octet-stream',
        caseId: resolvedCaseId ?? undefined,
        clientId: resolvedClientId ?? undefined,
        category: payload.category || (resolvedCaseId ? 'Case Files' : 'Client Docs'),
        summary: payload.summary?.trim() || undefined,
        localUri: localTargetUri,
      },
    });

    return created;
  },

  update: async (documentId: string, payload: UpdateDocumentPayload): Promise<DocumentItem> => {
    const now = new Date().toISOString();

    const { resolvedId, updated } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, documentId) ?? documentId;
      const existing = db.documents[targetId];
      if (!existing) {
        return {
          resolvedId: targetId,
          updated: {
            id: targetId,
            organizationId: db.defaultOrgId,
            fileName: payload.fileName ?? '',
            fileSize: 0,
            mimeType: 'application/octet-stream',
            storageKey: '',
            createdAt: now,
            updatedAt: now,
          } as DocumentItem,
        };
      }

      db.documents[targetId] = {
        ...existing,
        ...payload,
        updatedAt: now,
      };
      return {
        resolvedId: targetId,
        updated: hydrateDocumentItem(db, db.documents[targetId]),
      };
    });

    await syncEngine.enqueue({
      entityType: 'document',
      operation: 'UPDATE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: { ...payload },
    });

    return updated;
  },

  remove: async (documentId: string): Promise<{ deleted: boolean; id: string }> => {
    const { resolvedId, localUri } = await localDb.update((db) => {
      const targetId = localDb.resolveId(db, documentId) ?? documentId;
      const uri = db.documents[targetId]?.localUri;
      delete db.documents[targetId];
      return { resolvedId: targetId, localUri: uri };
    });

    if (localUri && Platform.OS !== 'web') {
      await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(() => null);
    }

    await syncEngine.enqueue({
      entityType: 'document',
      operation: 'DELETE',
      localId: resolvedId,
      remoteId: resolvedId.startsWith('loc_') ? undefined : resolvedId,
      payload: {},
    });

    return { deleted: true, id: resolvedId };
  },

  cacheDownloadedUri: async (documentId: string, localUri: string): Promise<void> => {
    await localDb.update((db) => {
      if (db.documents[documentId]) {
        db.documents[documentId].localUri = localUri;
      }
    });
    await localDb.enforceDocCacheBudget();
  },

  /**
   * Assembles one or more captured JPEG photos into a multi-page PDF file in app storage.
   */
  createPdfFromPhotos: async (
    photos: { uri: string; base64?: string | null; width?: number; height?: number }[],
    desiredName: string,
  ): Promise<{ uri: string; name: string; mimeType: string; size: number }> => {
    const pageInputs = await Promise.all(
      photos.map(async (photo) => {
        if (photo.base64) {
          return { base64: photo.base64, width: photo.width, height: photo.height };
        }
        const b64 = await FileSystem.readAsStringAsync(photo.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return { base64: b64, width: photo.width, height: photo.height };
      }),
    );

    const { base64: pdfBase64, size } = buildJpegPdfBase64(pageInputs);
    const cleanBase = desiredName.replace(/\.(pdf|jpe?g|png|webp)$/i, '').trim() || `Scan_${Date.now()}`;
    const fileName = `${cleanBase}.pdf`;

    if (Platform.OS === 'web') {
      return {
        uri: `data:application/pdf;base64,${pdfBase64}`,
        name: fileName,
        mimeType: 'application/pdf',
        size,
      };
    }

    const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? '';
    const safeFile = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const outUri = `${baseDir}scan_${Date.now()}_${safeFile}`;
    await FileSystem.writeAsStringAsync(outUri, pdfBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    return {
      uri: outUri,
      name: fileName,
      mimeType: 'application/pdf',
      size,
    };
  },

  getDownloadUrl: (documentId: string, token: string) =>
    buildApiUrl(`/documents/${documentId}/download`, { token }),
};

export const getDocumentTypeBadge = (fileName: string, mimeType?: string): string => {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType?.includes('pdf')) return 'PDF';
  if (lower.endsWith('.zip') || mimeType?.includes('zip')) return 'ZIP';
  if (lower.endsWith('.doc') || lower.endsWith('.docx') || mimeType?.includes('word')) return 'DOC';
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    mimeType?.startsWith('image/')
  ) {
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
