import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import {
  localDb,
  OutboxItem,
  StorageStats,
  SyncEntityType,
} from './local-storage';
import {
  toStoredCase,
  toStoredClient,
  toStoredDocument,
  toStoredHearing,
  toStoredPayment,
  toStoredTask,
} from './local-hydrator';
import { ApiError, apiClient, isOfflineOrNetworkError } from './api-client';
import { SecureStorage } from './secure-store';
import type { CaseListItem } from '../services/cases.service';
import type { ClientListItem } from '../services/clients.service';
import type { HearingItem } from '../services/hearings.service';
import type { TaskItem } from '../services/tasks.service';
import type { PaymentItem } from '../services/payments.service';
import type { DocumentItem } from '../services/documents.service';

const TOKEN_KEY = 'kanoondeck_auth_token';
const RECORD_CHUNK_SIZE = 5;
const FILE_CHUNK_RAW_BYTES = 192 * 1024; // 192 KB raw bytes -> ~256 KB base64 per chunk

const ENTITY_ORDER: Record<SyncEntityType, number> = {
  client: 1,
  case: 2,
  timeline: 3,
  hearing: 3,
  task: 4,
  payment: 5,
  document: 6,
  notification: 7,
};

export interface SyncStatus {
  isSyncing: boolean;
  isOnline: boolean;
  pendingCount: number;
  currentChunk: number;
  totalChunks: number;
  syncedInSession: number;
  totalInSession: number;
  lastSyncedAt: number | null;
  lastError: string | null;
  storageStats: StorageStats | null;
}

type SyncListener = (status: SyncStatus) => void;

class SyncEngine {
  private isRunning = false;
  private listeners: Set<SyncListener> = new Set();
  private status: SyncStatus = {
    isSyncing: false,
    isOnline: true,
    pendingCount: 0,
    currentChunk: 0,
    totalChunks: 0,
    syncedInSession: 0,
    totalInSession: 0,
    lastSyncedAt: null,
    lastError: null,
    storageStats: null,
  };

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.status);
    void this.refreshStatus();
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = { ...this.status };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  async refreshStatus(): Promise<SyncStatus> {
    const stats = await localDb.getStorageStats();
    this.status.pendingCount = stats.pendingSyncCount;
    this.status.lastSyncedAt = stats.lastSyncedAt;
    this.status.storageStats = stats;
    this.notify();
    return { ...this.status };
  }

  async optimizeStorage(): Promise<StorageStats> {
    const stats = await localDb.compactAndOptimize();
    this.status.pendingCount = stats.pendingSyncCount;
    this.status.lastSyncedAt = stats.lastSyncedAt;
    this.status.storageStats = stats;
    this.notify();
    return stats;
  }

  async enqueue(item: Omit<OutboxItem, 'id' | 'createdAt' | 'retries'>): Promise<void> {
    await localDb.update((db) => {
      localDb.enqueueOutbox(db, item);
    });
    await this.refreshStatus();

    try {
      const rawPrefs = await SecureStorage.getItem('kanoondeck_user_settings');
      if (rawPrefs && (JSON.parse(rawPrefs) as { autoSync?: boolean }).autoSync === false) {
        return;
      }
    } catch {
      // Ignore preference read errors and proceed with default auto-sync
    }

    // Fire background chunked sync if signed in
    void this.syncNow();
  }

  /**
   * Processes pending local mutations in dependency-ordered chunks (clients -> cases -> children -> docs).
   * Safe to invoke anytime: exits cleanly if unauthenticated or offline without losing local records.
   */
  async syncNow(): Promise<boolean> {
    const token = await SecureStorage.getItem(TOKEN_KEY);
    if (!token) {
      await this.refreshStatus();
      return false;
    }

    if (this.isRunning) {
      return false;
    }

    this.isRunning = true;
    this.status.isSyncing = true;
    this.status.lastError = null;
    this.notify();

    try {
      const initialDb = await localDb.load();
      if (initialDb.outbox.length === 0) {
        await localDb.update((db) => {
          db.lastSyncedAt = Date.now();
        });
        this.status.isOnline = true;
        await this.refreshStatus();
        return true;
      }

      const totalOps = initialDb.outbox.length;
      const totalChunks = Math.ceil(totalOps / RECORD_CHUNK_SIZE);
      this.status.totalInSession = totalOps;
      this.status.syncedInSession = 0;
      this.status.totalChunks = totalChunks;
      this.status.currentChunk = 0;
      this.notify();

      let chunkIdx = 0;

      while (true) {
        const db = await localDb.load();
        if (db.outbox.length === 0) break;

        chunkIdx += 1;
        this.status.currentChunk = chunkIdx;
        this.notify();

        // Sort dependency-first within queue and slice one chunk
        const sorted = [...db.outbox].sort(
          (a, b) =>
            (ENTITY_ORDER[a.entityType] ?? 99) - (ENTITY_ORDER[b.entityType] ?? 99) ||
            a.createdAt - b.createdAt,
        );
        const chunk = sorted.slice(0, RECORD_CHUNK_SIZE);

        let hitNetworkError = false;
        let hitAuthError = false;

        for (const item of chunk) {
          try {
            await this.processItem(item);
            this.status.syncedInSession += 1;
            this.status.isOnline = true;
            await localDb.update((liveDb) => {
              liveDb.outbox = liveDb.outbox.filter((op) => op.id !== item.id);
              liveDb.lastSyncedAt = Date.now();
            });
          } catch (err) {
            if (isOfflineOrNetworkError(err)) {
              hitNetworkError = true;
              this.status.isOnline = false;
              this.status.lastError = 'Offline — pending changes saved locally';
              break;
            }
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
              hitAuthError = true;
              this.status.lastError = 'Sign in required to sync changes';
              break;
            }

            // Validation or 404 error: retry up to 3 times, otherwise quarantine/drop
            const msg = err instanceof Error ? err.message : 'Sync validation error';
            this.status.lastError = msg;
            await localDb.update((liveDb) => {
              const target = liveDb.outbox.find((op) => op.id === item.id);
              if (target) {
                target.retries += 1;
                if (target.retries >= 3) {
                  liveDb.outbox = liveDb.outbox.filter((op) => op.id !== item.id);
                }
              }
            });
          }
        }

        await this.refreshStatus();

        if (hitNetworkError || hitAuthError) {
          return false;
        }
      }

      // Compact storage & enforce doc cache limits after successful sync
      await this.optimizeStorage();
      return true;
    } finally {
      this.isRunning = false;
      this.status.isSyncing = false;
      this.status.currentChunk = 0;
      this.status.totalChunks = 0;
      this.notify();
    }
  }

  private async processItem(item: OutboxItem): Promise<void> {
    const db = await localDb.load();
    const resolve = (id?: unknown) =>
      typeof id === 'string' ? localDb.resolveId(db, id) : undefined;

    const payload = { ...item.payload };
    if (payload.clientId) payload.clientId = resolve(payload.clientId);
    if (payload.caseId) payload.caseId = resolve(payload.caseId);

    const targetId = resolve(item.remoteId ?? item.localId);

    switch (item.entityType) {
      case 'client': {
        if (item.operation === 'CREATE') {
          const created = await apiClient.post<ClientListItem>('/clients', payload);
          await localDb.update((liveDb) => {
            localDb.remapLocalId(liveDb, 'client', item.localId, created.id);
            liveDb.clients[created.id] = toStoredClient(created);
          });
        } else if (item.operation === 'UPDATE' && targetId && !targetId.startsWith('loc_')) {
          const updated = await apiClient.patch<ClientListItem>(`/clients/${targetId}`, payload);
          await localDb.update((liveDb) => {
            liveDb.clients[updated.id] = toStoredClient(updated);
          });
        } else if (item.operation === 'DELETE' && targetId && !targetId.startsWith('loc_')) {
          await apiClient.delete(`/clients/${targetId}`);
        }
        break;
      }

      case 'case': {
        const upsertCaseHearings = (
          liveDb: Parameters<Parameters<typeof localDb.update>[0]>[0],
          syncedCase: CaseListItem,
          localCaseId?: string,
        ) => {
          if (localCaseId) {
            delete liveDb.hearings[`loc_hr_auto_${localCaseId}`];
          }
          for (const key of Object.keys(liveDb.hearings)) {
            if (
              key.startsWith(`loc_hr_auto_${syncedCase.id}`) ||
              key.startsWith(`loc_hr_sync_${syncedCase.id}`)
            ) {
              delete liveDb.hearings[key];
            }
          }
          for (const h of syncedCase.hearings ?? []) {
            liveDb.hearings[h.id] = toStoredHearing(
              {
                id: h.id,
                organizationId: h.organizationId || syncedCase.organizationId || liveDb.defaultOrgId,
                caseId: syncedCase.id,
                title: h.title,
                court: h.court,
                courtroom: h.courtroom ?? null,
                judge: h.judge ?? null,
                date: h.date,
                status: h.status,
                purpose: h.purpose ?? null,
                outcome: h.outcome ?? null,
                nextHearingDate: h.nextHearingDate ?? null,
                createdAt: h.createdAt ?? syncedCase.createdAt,
                updatedAt: h.updatedAt ?? syncedCase.updatedAt,
                case: {
                  id: syncedCase.id,
                  title: syncedCase.title,
                  caseNumber: syncedCase.caseNumber,
                  caseType: syncedCase.caseType,
                },
              },
              liveDb.defaultOrgId,
            );
          }
        };

        if (item.operation === 'CREATE') {
          const created = await apiClient.post<CaseListItem>('/cases', payload);
          await localDb.update((liveDb) => {
            localDb.remapLocalId(liveDb, 'case', item.localId, created.id);
            liveDb.defaultOrgId = created.organizationId || liveDb.defaultOrgId;
            liveDb.cases[created.id] = toStoredCase(created, liveDb.defaultOrgId);
            upsertCaseHearings(liveDb, created, item.localId);
          });
        } else if (item.operation === 'UPDATE' && targetId && !targetId.startsWith('loc_')) {
          const updated = await apiClient.patch<CaseListItem>(`/cases/${targetId}`, payload);
          await localDb.update((liveDb) => {
            liveDb.cases[updated.id] = toStoredCase(updated, liveDb.defaultOrgId);
            upsertCaseHearings(liveDb, updated);
          });
        } else if (item.operation === 'DELETE' && targetId && !targetId.startsWith('loc_')) {
          await apiClient.delete(`/cases/${targetId}`);
        }
        break;
      }

      case 'timeline': {
        const targetCaseId = typeof payload.caseId === 'string' ? payload.caseId : undefined;
        if (item.operation === 'CREATE' && targetCaseId && !targetCaseId.startsWith('loc_')) {
          const created = await apiClient.post<{
            id: string;
            title: string;
            description?: string | null;
            date: string;
            type: 'HEARING' | 'FILING' | 'ORDER' | 'MEETING' | 'NOTE';
          }>(`/cases/${targetCaseId}/timeline`, {
            title: payload.title,
            description: payload.description,
            date: payload.date,
            type: payload.type,
          });
          await localDb.update((liveDb) => {
            localDb.remapLocalId(liveDb, 'timeline', item.localId, created.id);
            liveDb.timelineEvents[created.id] = {
              id: created.id,
              caseId: targetCaseId,
              title: created.title,
              description: created.description ?? null,
              date: created.date,
              type: created.type,
            };
          });
        }
        break;
      }

      case 'hearing': {
        if (item.operation === 'CREATE') {
          const created = await apiClient.post<HearingItem>('/hearings', payload);
          await localDb.update((liveDb) => {
            localDb.remapLocalId(liveDb, 'hearing', item.localId, created.id);
            liveDb.hearings[created.id] = toStoredHearing(created, liveDb.defaultOrgId);
          });
        } else if (item.operation === 'UPDATE' && targetId && !targetId.startsWith('loc_')) {
          const updated = await apiClient.patch<HearingItem>(`/hearings/${targetId}`, payload);
          await localDb.update((liveDb) => {
            liveDb.hearings[updated.id] = toStoredHearing(updated, liveDb.defaultOrgId);
          });
        } else if (item.operation === 'DELETE' && targetId && !targetId.startsWith('loc_')) {
          await apiClient.delete(`/hearings/${targetId}`);
        }
        break;
      }

      case 'task': {
        if (item.operation === 'CREATE') {
          const created = await apiClient.post<TaskItem>('/tasks', payload);
          await localDb.update((liveDb) => {
            localDb.remapLocalId(liveDb, 'task', item.localId, created.id);
            liveDb.tasks[created.id] = toStoredTask(created, liveDb.defaultOrgId);
          });
        } else if (item.operation === 'UPDATE' && targetId && !targetId.startsWith('loc_')) {
          const updated = await apiClient.patch<TaskItem>(`/tasks/${targetId}`, payload);
          await localDb.update((liveDb) => {
            liveDb.tasks[updated.id] = toStoredTask(updated, liveDb.defaultOrgId);
          });
        } else if (item.operation === 'DELETE' && targetId && !targetId.startsWith('loc_')) {
          await apiClient.delete(`/tasks/${targetId}`);
        }
        break;
      }

      case 'payment': {
        if (item.operation === 'CREATE') {
          const created = await apiClient.post<PaymentItem>('/payments', payload);
          await localDb.update((liveDb) => {
            localDb.remapLocalId(liveDb, 'payment', item.localId, created.id);
            liveDb.payments[created.id] = toStoredPayment(created, liveDb.defaultOrgId);
          });
        } else if (item.operation === 'UPDATE' && targetId && !targetId.startsWith('loc_')) {
          const updated = await apiClient.patch<PaymentItem>(`/payments/${targetId}`, payload);
          await localDb.update((liveDb) => {
            liveDb.payments[updated.id] = toStoredPayment(updated, liveDb.defaultOrgId);
          });
        } else if (
          item.operation === 'RECORD_PAYMENT' &&
          targetId &&
          !targetId.startsWith('loc_')
        ) {
          const updated = await apiClient.post<PaymentItem>(
            `/payments/${targetId}/record`,
            { paymentAmount: Number(payload.paymentAmount ?? 0) },
          );
          await localDb.update((liveDb) => {
            liveDb.payments[updated.id] = toStoredPayment(updated, liveDb.defaultOrgId);
          });
        }
        break;
      }

      case 'document': {
        if (item.operation === 'UPLOAD_CHUNKED') {
          await this.uploadDocumentInChunks(item.localId, payload);
        } else if (item.operation === 'UPDATE' && targetId && !targetId.startsWith('loc_')) {
          const updated = await apiClient.patch<DocumentItem>(`/documents/${targetId}`, payload);
          await localDb.update((liveDb) => {
            liveDb.documents[updated.id] = toStoredDocument(
              updated,
              liveDb.defaultOrgId,
              liveDb.documents[updated.id]?.localUri,
            );
          });
        } else if (item.operation === 'DELETE' && targetId && !targetId.startsWith('loc_')) {
          await apiClient.delete(`/documents/${targetId}`);
        }
        break;
      }

      case 'notification': {
        if (item.operation === 'MARK_READ' && targetId && !targetId.startsWith('loc_')) {
          await apiClient.patch(`/notifications/${targetId}/read`);
        } else if (item.operation === 'MARK_ALL_READ') {
          await apiClient.patch('/notifications/read-all');
        } else if (item.operation === 'DELETE' && targetId && !targetId.startsWith('loc_')) {
          await apiClient.delete(`/notifications/${targetId}`);
        }
        break;
      }
    }
  }

  /**
   * Streams binary chunks straight from local disk (`FILE_CHUNK_RAW_BYTES` = 192 KB per request)
   * without storing large base64 strings inside the JSON outbox, then frees temporary local copy.
   */
  private async uploadDocumentInChunks(
    localDocId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const db = await localDb.load();
    const doc = db.documents[localDocId];
    const localUri = (typeof payload.localUri === 'string' ? payload.localUri : doc?.localUri) ?? '';
    const fileName = String(payload.fileName ?? doc?.fileName ?? 'document');
    const mimeType = typeof payload.mimeType === 'string' ? payload.mimeType : doc?.mimeType;
    const caseId = typeof payload.caseId === 'string' ? payload.caseId : undefined;
    const clientId = typeof payload.clientId === 'string' ? payload.clientId : undefined;
    const category = typeof payload.category === 'string' ? payload.category : undefined;
    const summary = typeof payload.summary === 'string' ? payload.summary : undefined;

    if (!localUri || Platform.OS === 'web') {
      // Fallback: metadata-only sync if no native binary path
      const created = await apiClient.post<DocumentItem>('/documents', {
        fileName,
        mimeType,
        fileSize: doc?.fileSize ?? 0,
        caseId,
        clientId,
        category,
        summary,
      });
      await localDb.update((liveDb) => {
        localDb.remapLocalId(liveDb, 'document', localDocId, created.id);
        liveDb.documents[created.id] = toStoredDocument(created, liveDb.defaultOrgId);
      });
      return;
    }

    const info = await FileSystem.getInfoAsync(localUri);
    if (!info.exists || info.isDirectory) {
      return;
    }

    const totalSize = info.size ?? 0;
    const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const totalChunks = Math.max(1, Math.ceil(totalSize / FILE_CHUNK_RAW_BYTES));
    let createdDoc: DocumentItem | undefined;

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
      const position = chunkIndex * FILE_CHUNK_RAW_BYTES;
      const length = Math.min(FILE_CHUNK_RAW_BYTES, Math.max(0, totalSize - position));
      const dataBase64 = await FileSystem.readAsStringAsync(localUri, {
        encoding: FileSystem.EncodingType.Base64,
        position,
        length,
      });

      const res = await apiClient.post<{
        completed: boolean;
        receivedChunks: number;
        totalChunks: number;
        document?: DocumentItem;
      }>(
        '/documents/upload-chunk',
        {
          uploadId,
          chunkIndex,
          totalChunks,
          dataBase64,
          fileName,
          mimeType,
          caseId,
          clientId,
          category,
          summary,
        },
        { timeoutMs: 20000 },
      );

      if (res.completed && res.document) {
        createdDoc = res.document;
      }
    }

    if (createdDoc) {
      const finalizedDoc = createdDoc;
      await localDb.update((liveDb) => {
        localDb.remapLocalId(liveDb, 'document', localDocId, finalizedDoc.id);
        liveDb.documents[finalizedDoc.id] = toStoredDocument(
          finalizedDoc,
          liveDb.defaultOrgId,
          undefined,
        );
      });
      // Reclaim local mobile storage once safely uploaded to cloud
      await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(() => null);
    }
  }
}

export const syncEngine = new SyncEngine();
