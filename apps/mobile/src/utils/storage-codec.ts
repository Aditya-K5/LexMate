/**
 * Pure, side-effect-free storage optimization codec for LexMate mobile persistence.
 *
 * Optimizes disk & memory usage via:
 * 1. Sparse serialization (strips null/undefined/empty-string properties)
 * 2. Bijective key aliasing (`!a`..`!z`, `!A`..`!Z` instead of 10-20 char field names)
 * 3. String interning dictionary for repeated strings (org IDs, courts, UUIDs, ISO dates)
 */

const MAGIC_COMPACT = 'LXC2:';
const MAGIC_PLAIN = 'LXJ2:';

const KEY_TO_ALIAS: Record<string, string> = {
  organizationId: '!o',
  clientId: '!c',
  caseId: '!k',
  assignedLawyerId: '!l',
  assignedToId: '!t',
  caseNumber: '!n',
  caseType: '!y',
  court: '!u',
  judge: '!j',
  courtroom: '!r',
  title: '!i',
  summary: '!s',
  status: '!x',
  nextHearingDate: '!h',
  createdAt: '!a',
  updatedAt: '!b',
  dueDate: '!d',
  paidAmount: '!p',
  paidAt: '!q',
  invoiceNumber: '!v',
  currency: '!e',
  amount: '!m',
  priority: '!z',
  description: '!w',
  fileName: '!f',
  fileSize: '!g',
  mimeType: '!0',
  storageKey: '!1',
  category: '!2',
  localUri: '!3',
  email: '!4',
  phone: '!5',
  address: '!6',
  companyName: '!7',
  notes: '!8',
  entityType: '!9',
  entityId: '!A',
  operation: '!B',
  localId: '!C',
  remoteId: '!D',
  retries: '!E',
  payload: '!F',
  isRead: '!G',
  readAt: '!H',
  scheduledFor: '!I',
  purpose: '!J',
  outcome: '!K',
  activeCasesCount: '!L',
  downloadToken: '!M',
  clients: '!N',
  cases: '!O',
  hearings: '!P',
  tasks: '!Q',
  payments: '!R',
  documents: '!S',
  notifications: '!T',
  outbox: '!U',
  idMap: '!V',
  version: '!W',
  defaultOrgId: '!X',
  lastSyncedAt: '!Y',
  lastError: '!Z',
};

const ALIAS_TO_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(KEY_TO_ALIAS).map(([k, v]) => [v, k]),
);

const isPlainObject = (val: unknown): val is Record<string, unknown> =>
  typeof val === 'object' && val !== null && !Array.isArray(val);

function stripAndAlias(value: unknown, preserveEmpty = false): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripAndAlias(item, preserveEmpty));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      if (!preserveEmpty && (v === null || v === '')) continue;
      const mappedKey = KEY_TO_ALIAS[k] ?? (k.startsWith('!') ? `!${k}` : k);
      out[mappedKey] = stripAndAlias(v, preserveEmpty || k === 'payload');
    }
    return out;
  }
  return value;
}

function unalias(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => unalias(item));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      let restoredKey = ALIAS_TO_KEY[k];
      if (!restoredKey) {
        restoredKey = k.startsWith('!!') ? k.slice(1) : k;
      }
      out[restoredKey] = unalias(v);
    }
    return out;
  }
  return value;
}

function collectStringFreq(value: unknown, counts: Map<string, number>): void {
  if (typeof value === 'string') {
    if (value.length >= 6) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      collectStringFreq(value[i], counts);
    }
    return;
  }
  if (isPlainObject(value)) {
    for (const v of Object.values(value)) {
      collectStringFreq(v, counts);
    }
  }
}

function applyDict(value: unknown, indexMap: Map<string, number>): unknown {
  if (typeof value === 'string') {
    const idx = indexMap.get(value);
    if (idx !== undefined) {
      return `~${idx}`;
    }
    return value.startsWith('~') ? `~${value}` : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => applyDict(item, indexMap));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = applyDict(v, indexMap);
    }
    return out;
  }
  return value;
}

function restoreDict(value: unknown, dict: string[]): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('~~')) {
      return value.slice(1);
    }
    if (value.startsWith('~')) {
      const idx = Number(value.slice(1));
      if (Number.isInteger(idx) && idx >= 0 && idx < dict.length) {
        return dict[idx];
      }
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => restoreDict(item, dict));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = restoreDict(v, dict);
    }
    return out;
  }
  return value;
}

/**
 * Encodes an arbitrary JSON-compatible value into a storage-optimized string.
 */
export function compactEncode(value: unknown): string {
  const aliased = stripAndAlias(value);
  const counts = new Map<string, number>();
  collectStringFreq(aliased, counts);

  // Only intern strings whose total savings exceed dictionary header overhead
  const dict: string[] = [];
  const indexMap = new Map<string, number>();
  let idx = 0;

  for (const [str, count] of counts.entries()) {
    const tokenCost = String(idx).length + 3; // "~idx"
    const headerCost = str.length + 3; // ,"str"
    const savings = count * (str.length - tokenCost) - headerCost;
    if (count >= 2 && savings > 4) {
      dict.push(str);
      indexMap.set(str, idx);
      idx += 1;
    }
  }

  const encoded =
    dict.length > 0
      ? `${MAGIC_COMPACT}${JSON.stringify({ d: dict, p: applyDict(aliased, indexMap) })}`
      : `${MAGIC_PLAIN}${JSON.stringify(aliased)}`;

  return encoded;
}

/**
 * Decodes a string previously produced by `compactEncode` (or plain JSON).
 */
export function compactDecode<T>(raw: string): T {
  if (raw.startsWith(MAGIC_COMPACT)) {
    const parsed = JSON.parse(raw.slice(MAGIC_COMPACT.length)) as { d: string[]; p: unknown };
    const dictRestored = restoreDict(parsed.p, parsed.d ?? []);
    return unalias(dictRestored) as T;
  }
  if (raw.startsWith(MAGIC_PLAIN)) {
    const parsed = JSON.parse(raw.slice(MAGIC_PLAIN.length)) as unknown;
    return unalias(parsed) as T;
  }
  return JSON.parse(raw) as T;
}

/**
 * Computes UTF-8 byte length accurately in Hermes / React Native / Web.
 */
export function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      i += 1;
      bytes += 4;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function formatStorageBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
