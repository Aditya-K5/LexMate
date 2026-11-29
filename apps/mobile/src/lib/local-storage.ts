import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import {
  compactDecode,
  compactEncode,
  utf8ByteLength,
} from '../utils/storage-codec';
import type { CaseStatus } from '../services/cases.service';
import type { HearingStatus } from '../services/hearings.service';
import type { TaskPriority, TaskStatus } from '../services/tasks.service';
import type { PaymentStatus } from '../services/payments.service';
import type { NotificationType } from '../services/notifications.service';

const DB_DIR = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? ''}kanoondeck_db/`;
const DB_FILE = `${DB_DIR}store.lxc`;
const DOCS_DIR = `${DB_DIR}docs/`;
const WEB_DB_KEY = 'kanoondeck_db_v2';
const WEB_MODE_KEY = 'kanoondeck_app_mode_v2';
const MODE_FILE = `${DB_DIR}mode.txt`;

const MAX_NOTIFICATIONS = 100;
const MAX_DOC_CACHE_BYTES = 25 * 1024 * 1024; // 25 MB LRU cap for local document cache

export type SyncEntityType =
  | 'client'
  | 'case'
  | 'hearing'
  | 'task'
  | 'payment'
  | 'document'
  | 'timeline'
  | 'notification';

export type SyncOperation =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'RECORD_PAYMENT'
  | 'UPLOAD_CHUNKED'
  | 'MARK_READ'
  | 'MARK_ALL_READ';

export interface OutboxItem {
  id: string;
  entityType: SyncEntityType;
  operation: SyncOperation;
  localId: string;
  remoteId?: string;
  payload: Record<string, unknown>;
  createdAt: number;
  retries: number;
}

export interface StoredClient {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  companyName?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredCase {
  id: string;
  organizationId?: string;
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
  assignedLawyerName?: string | null;
  clientNameFallback?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredHearing {
  id: string;
  organizationId?: string;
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
  caseTitleFallback?: string;
  caseNumberFallback?: string;
  caseTypeFallback?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredTask {
  id: string;
  organizationId?: string;
  caseId?: string | null;
  assignedToId?: string | null;
  assignedToName?: string | null;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  caseTitleFallback?: string;
  caseNumberFallback?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredPayment {
  id: string;
  organizationId?: string;
  clientId: string;
  caseId?: string | null;
  amount: number;
  paidAmount: number;
  currency: string;
  status: PaymentStatus;
  dueDate?: string | null;
  paidAt?: string | null;
  invoiceNumber?: string | null;
  clientNameFallback?: string;
  caseTitleFallback?: string;
  caseNumberFallback?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredDocument {
  id: string;
  organizationId?: string;
  caseId?: string | null;
  clientId?: string | null;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storageKey: string;
  category?: string | null;
  summary?: string | null;
  localUri?: string;
  caseTitleFallback?: string;
  caseNumberFallback?: string;
  clientNameFallback?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredNotification {
  id: string;
  organizationId?: string;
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

export interface StoredTimelineEvent {
  id: string;
  caseId: string;
  title: string;
  description?: string | null;
  date: string;
  type: 'HEARING' | 'FILING' | 'ORDER' | 'MEETING' | 'NOTE';
}

export interface LocalDatabase {
  version: number;
  defaultOrgId: string;
  lastSyncedAt: number | null;
  clients: Record<string, StoredClient>;
  cases: Record<string, StoredCase>;
  hearings: Record<string, StoredHearing>;
  tasks: Record<string, StoredTask>;
  payments: Record<string, StoredPayment>;
  documents: Record<string, StoredDocument>;
  notifications: Record<string, StoredNotification>;
  timelineEvents: Record<string, StoredTimelineEvent>;
  outbox: OutboxItem[];
  idMap: Record<string, string>;
}

export interface StorageStats {
  rawJsonBytes: number;
  storedBytes: number;
  docCacheBytes: number;
  savedPercent: number;
  pendingSyncCount: number;
  lastSyncedAt: number | null;
  entityCounts: {
    clients: number;
    cases: number;
    hearings: number;
    tasks: number;
    payments: number;
    documents: number;
    notifications: number;
  };
}

const createEmptyDb = (): LocalDatabase => ({
  version: 2,
  defaultOrgId: 'local_org',
  lastSyncedAt: null,
  clients: {},
  cases: {},
  hearings: {},
  tasks: {},
  payments: {},
  documents: {},
  notifications: {},
  timelineEvents: {},
  outbox: [],
  idMap: {},
});

class LocalDatabaseManager {
  private dbCache: LocalDatabase | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private lastEncodedBytes = 0;

  async getDocsDir(): Promise<string> {
    if (Platform.OS !== 'web' && DOCS_DIR) {
      await FileSystem.makeDirectoryAsync(DOCS_DIR, { intermediates: true }).catch(() => null);
    }
    return DOCS_DIR;
  }

  private async ensureNativeDir(): Promise<void> {
    if (Platform.OS !== 'web' && DB_DIR) {
      await FileSystem.makeDirectoryAsync(DB_DIR, { intermediates: true }).catch(() => null);
    }
  }

  async load(): Promise<LocalDatabase> {
    if (this.dbCache) {
      return this.dbCache;
    }

    try {
      let raw: string | null = null;
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          raw = window.localStorage.getItem(WEB_DB_KEY);
        }
      } else {
        await this.ensureNativeDir();
        const info = await FileSystem.getInfoAsync(DB_FILE);
        if (info.exists) {
          raw = await FileSystem.readAsStringAsync(DB_FILE, {
            encoding: FileSystem.EncodingType.UTF8,
          });
        }
      }

      if (raw) {
        this.lastEncodedBytes = utf8ByteLength(raw);
        const decoded = compactDecode<Partial<LocalDatabase>>(raw);
        this.dbCache = {
          ...createEmptyDb(),
          ...decoded,
          clients: decoded.clients ?? {},
          cases: decoded.cases ?? {},
          hearings: decoded.hearings ?? {},
          tasks: decoded.tasks ?? {},
          payments: decoded.payments ?? {},
          documents: decoded.documents ?? {},
          notifications: decoded.notifications ?? {},
          timelineEvents: decoded.timelineEvents ?? {},
          outbox: Array.isArray(decoded.outbox) ? decoded.outbox : [],
          idMap: decoded.idMap ?? {},
        };
        return this.dbCache;
      }
    } catch (err) {
      console.warn('[LocalDB] Load fallback to empty DB:', err);
    }

    this.dbCache = createEmptyDb();
    return this.dbCache;
  }

  private async persist(db: LocalDatabase): Promise<void> {
    this.dbCache = db;
    this.writeChain = this.writeChain
      .then(async () => {
        const encoded = compactEncode(db);
        this.lastEncodedBytes = utf8ByteLength(encoded);

        if (Platform.OS === 'web') {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(WEB_DB_KEY, encoded);
          }
          return;
        }

        await this.ensureNativeDir();
        await FileSystem.writeAsStringAsync(DB_FILE, encoded, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      })
      .catch((err) => {
        console.warn('[LocalDB] Failed to persist compact snapshot:', err);
      });

    await this.writeChain;
  }

  /**
   * Executes an atomic read-modify-write mutation against the normalized database.
   */
  async update<T>(mutator: (db: LocalDatabase) => T | Promise<T>): Promise<T> {
    const db = await this.load();
    const result = await mutator(db);
    this.trimInMemoryBounds(db);
    await this.persist(db);
    return result;
  }

  /**
   * Enforces notification cap & vacuums orphaned ID mappings to minimize footprint.
   */
  private trimInMemoryBounds(db: LocalDatabase): void {
    const notifEntries = Object.values(db.notifications);
    if (notifEntries.length > MAX_NOTIFICATIONS) {
      notifEntries.sort((a, b) => {
        if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      const keep = notifEntries.slice(0, MAX_NOTIFICATIONS);
      db.notifications = Object.fromEntries(keep.map((n) => [n.id, n]));
    }

    // Vacuum idMap entries no longer referenced anywhere in outbox
    if (Object.keys(db.idMap).length > 0 && db.outbox.length === 0) {
      db.idMap = {};
    }
  }

  /**
   * Appends an item to the sync outbox with coalescing so repeated offline edits
   * never bloat the sync queue or trigger redundant cloud requests.
   */
  enqueueOutbox(
    db: LocalDatabase,
    item: Omit<OutboxItem, 'id' | 'createdAt' | 'retries'>,
  ): void {
    if (item.operation === 'DELETE') {
      if (item.localId.startsWith('loc_')) {
        // Local-only item never synced to cloud: drop all pending ops for it!
        db.outbox = db.outbox.filter((op) => op.localId !== item.localId);
        return;
      }
      // Remove redundant pending UPDATEs before queuing DELETE
      db.outbox = db.outbox.filter(
        (op) => !(op.entityType === item.entityType && op.localId === item.localId),
      );
    }

    if (item.operation === 'UPDATE') {
      const existingCreate = db.outbox.find(
        (op) =>
          op.entityType === item.entityType &&
          op.localId === item.localId &&
          op.operation === 'CREATE',
      );
      if (existingCreate) {
        existingCreate.payload = { ...existingCreate.payload, ...item.payload };
        return;
      }

      const existingUpdate = db.outbox.find(
        (op) =>
          op.entityType === item.entityType &&
          op.localId === item.localId &&
          op.operation === 'UPDATE',
      );
      if (existingUpdate) {
        existingUpdate.payload = { ...existingUpdate.payload, ...item.payload };
        return;
      }
    }

    if (item.operation === 'MARK_ALL_READ') {
      const alreadyQueued = db.outbox.some((op) => op.operation === 'MARK_ALL_READ');
      if (alreadyQueued) return;
    }

    db.outbox.push({
      ...item,
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
      retries: 0,
    });
  }

  /**
   * Resolves a potentially local ID through `idMap` to its cloud UUID if synced.
   */
  resolveId(db: LocalDatabase, id?: string | null): string | undefined {
    if (!id) return undefined;
    return db.idMap[id] ?? id;
  }

  /**
   * Remaps a temporary local ID (`loc_*`) to its canonical server UUID across ALL
   * normalized tables and pending outbox payloads.
   */
  remapLocalId(
    db: LocalDatabase,
    entityType: SyncEntityType,
    localId: string,
    remoteId: string,
  ): void {
    db.idMap[localId] = remoteId;

    if (entityType === 'client') {
      const rec = db.clients[localId];
      if (rec) {
        delete db.clients[localId];
        db.clients[remoteId] = { ...rec, id: remoteId };
      }
      Object.values(db.cases).forEach((c) => {
        if (c.clientId === localId) c.clientId = remoteId;
      });
      Object.values(db.payments).forEach((p) => {
        if (p.clientId === localId) p.clientId = remoteId;
      });
      Object.values(db.documents).forEach((d) => {
        if (d.clientId === localId) d.clientId = remoteId;
      });
    } else if (entityType === 'case') {
      const rec = db.cases[localId];
      if (rec) {
        delete db.cases[localId];
        db.cases[remoteId] = { ...rec, id: remoteId };
      }
      Object.values(db.hearings).forEach((h) => {
        if (h.caseId === localId) h.caseId = remoteId;
      });
      Object.values(db.tasks).forEach((t) => {
        if (t.caseId === localId) t.caseId = remoteId;
      });
      Object.values(db.payments).forEach((p) => {
        if (p.caseId === localId) p.caseId = remoteId;
      });
      Object.values(db.documents).forEach((d) => {
        if (d.caseId === localId) d.caseId = remoteId;
      });
      Object.values(db.timelineEvents).forEach((ev) => {
        if (ev.caseId === localId) ev.caseId = remoteId;
      });
    } else if (entityType === 'timeline') {
      const rec = db.timelineEvents[localId];
      if (rec) {
        delete db.timelineEvents[localId];
        db.timelineEvents[remoteId] = { ...rec, id: remoteId };
      }
    } else if (entityType === 'hearing') {
      const rec = db.hearings[localId];
      if (rec) {
        delete db.hearings[localId];
        db.hearings[remoteId] = { ...rec, id: remoteId };
      }
    } else if (entityType === 'task') {
      const rec = db.tasks[localId];
      if (rec) {
        delete db.tasks[localId];
        db.tasks[remoteId] = { ...rec, id: remoteId };
      }
    } else if (entityType === 'payment') {
      const rec = db.payments[localId];
      if (rec) {
        delete db.payments[localId];
        db.payments[remoteId] = { ...rec, id: remoteId };
      }
    } else if (entityType === 'document') {
      const rec = db.documents[localId];
      if (rec) {
        delete db.documents[localId];
        db.documents[remoteId] = { ...rec, id: remoteId };
      }
    }

    // Rewrite references inside pending outbox items
    for (const op of db.outbox) {
      if (op.localId === localId) {
        op.localId = remoteId;
        op.remoteId = remoteId;
      }
      if (entityType === 'client' && op.payload.clientId === localId) {
        op.payload.clientId = remoteId;
      }
      if (entityType === 'case' && op.payload.caseId === localId) {
        op.payload.caseId = remoteId;
      }
    }
  }

  /**
   * Evicts oldest cached document files if `kanoondeck_db/docs` exceeds budget,
   * while preserving files referenced by unsynced pending document uploads.
   */
  async enforceDocCacheBudget(): Promise<number> {
    if (Platform.OS === 'web' || !DOCS_DIR) return 0;

    try {
      await this.getDocsDir();
      const db = await this.load();
      const pendingUris = new Set(
        db.outbox
          .filter((op) => op.entityType === 'document' && op.operation === 'UPLOAD_CHUNKED')
          .map((op) => db.documents[op.localId]?.localUri)
          .filter(Boolean) as string[],
      );

      const names = await FileSystem.readDirectoryAsync(DOCS_DIR);
      const entries: { uri: string; size: number; modTime: number; isPending: boolean }[] = [];
      let totalSize = 0;

      for (const name of names) {
        const uri = `${DOCS_DIR}${name}`;
        const info = await FileSystem.getInfoAsync(uri);
        if (info.exists && !info.isDirectory) {
          const size = info.size ?? 0;
          totalSize += size;
          entries.push({
            uri,
            size,
            modTime: info.modificationTime ?? 0,
            isPending: pendingUris.has(uri),
          });
        }
      }

      if (totalSize <= MAX_DOC_CACHE_BYTES) {
        return totalSize;
      }

      // Evict oldest non-pending files first until within budget
      entries.sort((a, b) => a.modTime - b.modTime);
      for (const entry of entries) {
        if (totalSize <= MAX_DOC_CACHE_BYTES) break;
        if (entry.isPending) continue;
        await FileSystem.deleteAsync(entry.uri, { idempotent: true }).catch(() => null);
        totalSize -= entry.size;
      }

      return totalSize;
    } catch {
      return 0;
    }
  }

  /**
   * Compacts database file, prunes orphaned document files, and returns live storage metrics.
   */
  async compactAndOptimize(): Promise<StorageStats> {
    if (Platform.OS !== 'web' && DOCS_DIR) {
      try {
        const db = await this.load();
        const activeUris = new Set(
          Object.values(db.documents)
            .map((d) => d.localUri)
            .filter(Boolean) as string[],
        );
        const names = await FileSystem.readDirectoryAsync(DOCS_DIR).catch(() => [] as string[]);
        for (const name of names) {
          const uri = `${DOCS_DIR}${name}`;
          if (!activeUris.has(uri)) {
            await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => null);
          }
        }
      } catch {
        // Ignore
      }
    }

    await this.update(() => undefined);
    await this.enforceDocCacheBudget();
    return this.getStorageStats();
  }

  /**
   * Computes unoptimized raw size vs compact normalized storage size.
   */
  async getStorageStats(): Promise<StorageStats> {
    const db = await this.load();
    const docCacheBytes = await this.getDocCacheTotalBytes();

    // Estimate naive unnormalized payload size if every child duplicated parent refs
    const rawJsonBytes = utf8ByteLength(JSON.stringify(db));
    const encoded = compactEncode(db);
    const storedBytes = this.lastEncodedBytes || utf8ByteLength(encoded);

    const savedPercent =
      rawJsonBytes > 0
        ? Math.max(0, Math.min(99, Math.round(((rawJsonBytes - storedBytes) / rawJsonBytes) * 100)))
        : 0;

    return {
      rawJsonBytes,
      storedBytes,
      docCacheBytes,
      savedPercent,
      pendingSyncCount: db.outbox.length,
      lastSyncedAt: db.lastSyncedAt,
      entityCounts: {
        clients: Object.keys(db.clients).length,
        cases: Object.keys(db.cases).length,
        hearings: Object.keys(db.hearings).length,
        tasks: Object.keys(db.tasks).length,
        payments: Object.keys(db.payments).length,
        documents: Object.keys(db.documents).length,
        notifications: Object.keys(db.notifications).length,
      },
    };
  }

  private async getDocCacheTotalBytes(): Promise<number> {
    if (Platform.OS === 'web' || !DOCS_DIR) return 0;
    try {
      const names = await FileSystem.readDirectoryAsync(DOCS_DIR).catch(() => [] as string[]);
      let total = 0;
      for (const name of names) {
        const info = await FileSystem.getInfoAsync(`${DOCS_DIR}${name}`);
        if (info.exists && !info.isDirectory) {
          total += info.size ?? 0;
        }
      }
      return total;
    } catch {
      return 0;
    }
  }

  async getAppMode(): Promise<'GUEST' | 'AUTHENTICATED' | null> {
    try {
      if (Platform.OS === 'web') {
        const val = typeof window !== 'undefined' ? window.localStorage?.getItem(WEB_MODE_KEY) : null;
        return val === 'GUEST' || val === 'AUTHENTICATED' ? val : null;
      }
      const info = await FileSystem.getInfoAsync(MODE_FILE);
      if (!info.exists) return null;
      const val = (await FileSystem.readAsStringAsync(MODE_FILE)).trim();
      return val === 'GUEST' || val === 'AUTHENTICATED' ? val : null;
    } catch {
      return null;
    }
  }

  async setAppMode(mode: 'GUEST' | 'AUTHENTICATED' | null): Promise<void> {
    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          if (mode === null) window.localStorage.removeItem(WEB_MODE_KEY);
          else window.localStorage.setItem(WEB_MODE_KEY, mode);
        }
        return;
      }
      await this.ensureNativeDir();
      if (mode === null) {
        await FileSystem.deleteAsync(MODE_FILE, { idempotent: true });
      } else {
        await FileSystem.writeAsStringAsync(MODE_FILE, mode);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Clears remote-synced cache entries on account switch while preserving any unsynced local work.
   */
  async clearSyncedRemoteCache(): Promise<void> {
    await this.update((db) => {
      const keepLocal = <T extends { id: string }>(table: Record<string, T>): Record<string, T> => {
        const out: Record<string, T> = {};
        Object.values(table).forEach((item) => {
          if (item.id.startsWith('loc_')) out[item.id] = item;
        });
        return out;
      };

      db.clients = keepLocal(db.clients);
      db.cases = keepLocal(db.cases);
      db.hearings = keepLocal(db.hearings);
      db.tasks = keepLocal(db.tasks);
      db.payments = keepLocal(db.payments);
      db.documents = keepLocal(db.documents);
      db.notifications = keepLocal(db.notifications);
      db.timelineEvents = keepLocal(db.timelineEvents);
      db.lastSyncedAt = null;
      db.defaultOrgId = 'local_org';
    });
  }
}

export const localDb = new LocalDatabaseManager();
