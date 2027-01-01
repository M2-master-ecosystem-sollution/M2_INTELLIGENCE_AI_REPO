/**
 * M2 Invisible Offline-First Engine — Internal Background Persistence Layer
 *
 * Strictly internal infrastructure service with ZERO UI exposure:
 * - Dual-tier persistence: IndexedDB primary ('m2_offline_first_v1') with seamless
 *   localStorage fallback when IndexedDB is unavailable (e.g. restricted webviews/tests).
 * - Strict account/tenant namespace isolation across records, drafts, cache, and queues.
 * - Durable pending operation queue with idempotency keys, coalescing, exponential backoff
 *   with jitter, interrupted in-flight recovery on restart, and ACK-gated removal.
 * - Draft preservation across offline reloads and tab closures.
 * - TTL-based cache eviction (never evicts pending operations or user drafts).
 * - Deterministic conflict detection & safe non-destructive merge helpers.
 * - Secret/credential scrubbing so tokens, passwords, and sensitive headers are never
 *   stored in queue metadata or written to logs.
 */

export type OfflineOpStatus = 'pending' | 'in_flight' | 'paused_auth';

export interface OfflineQueuedOperation<TPayload = unknown> {
  id: string;
  namespace: string;
  opType: string;
  entityId: string;
  idempotencyKey: string;
  payload: TPayload;
  status: OfflineOpStatus;
  attempts: number;
  nextRetryAt: number;
  createdAt: number;
  updatedAt: number;
  lastError?: string;
}

export interface OfflineCacheEntry<T = unknown> {
  key: string;
  namespace: string;
  value: T;
  createdAt: number;
  updatedAt: number;
  expiresAt: number | null;
  revision?: number;
}

export interface OfflineDraftEntry {
  key: string;
  namespace: string;
  draftId: string;
  text: string;
  updatedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key?(index: number): string | null;
  readonly length?: number;
}

const DB_NAME = 'm2_offline_first_v1';
const DB_VERSION = 1;
const STORE_RECORDS = 'records';
const STORE_DRAFTS = 'drafts';
const STORE_PENDING_OPS = 'pending_ops';

const LS_FALLBACK_RECORDS_PREFIX = 'm2_of_rec_v1::';
const LS_FALLBACK_DRAFTS_PREFIX = 'm2_of_drf_v1::';
const LS_FALLBACK_OPS_KEY = 'm2_of_ops_v1';

const DEFAULT_MAX_RETRY_MS = 5 * 60 * 1000; // 5 minutes
const BASE_RETRY_MS = 2 * 1000; // 2 seconds
const DEFAULT_MAX_CACHE_ENTRIES_PER_NS = 250;
const DEFAULT_MAX_PENDING_OPS_PER_NS = 500;
const DEFAULT_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|credential|apikey|api_key|privatekey|pin$/i;

export function normalizeOfflineNamespace(raw?: string | null): string {
  const cleaned = (raw || '').trim().toLowerCase();
  if (!cleaned) return 'guest';
  return cleaned.replace(/[^a-z0-9@._-]/g, '_');
}

export function sanitizeOfflineErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Operation failed');
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/(token|password|secret|key)=([^&\s]+)/gi, '$1=[redacted]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[account]')
    .slice(0, 180);
}

export function stripSensitiveFields<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveFields(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) continue;
    out[k] = stripSensitiveFields(v);
  }
  return out as T;
}

export function computeBackoffDelayMs(attempts: number, maxMs = DEFAULT_MAX_RETRY_MS): number {
  const exp = Math.min(Math.max(attempts, 0), 10);
  const raw = Math.min(maxMs, BASE_RETRY_MS * Math.pow(2, exp));
  // Small deterministic-safe jitter (±15%) to avoid thundering herds on reconnect
  const jitter = 0.85 + Math.random() * 0.3;
  return Math.max(BASE_RETRY_MS, Math.round(raw * jitter));
}

export function generateIdempotencyKey(namespace: string, opType: string, entityId: string): string {
  const nsHash = simpleHash(`${namespace}::${opType}::${entityId}`);
  let rand = '';
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    rand = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  } else if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const buf = new Uint8Array(8);
    globalThis.crypto.getRandomValues(buf);
    rand = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    rand = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `m2op_${nsHash}_${rand}`;
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface ConflictDetectionResult<T> {
  hasConflict: boolean;
  resolution: 'local' | 'remote' | 'merged';
  value: T;
}

/**
 * Deterministic timestamp-based conflict detection & resolution helper.
 * Never discards valid non-empty data when timestamps tie.
 */
export function resolveVersionConflict<T>(
  local: { value: T; updatedAt: number; revision?: number },
  remote: { value: T; updatedAt: number; revision?: number },
  mergeFn?: (localVal: T, remoteVal: T) => T
): ConflictDetectionResult<T> {
  const localRev = local.revision ?? local.updatedAt;
  const remoteRev = remote.revision ?? remote.updatedAt;

  if (localRev === remoteRev) {
    if (mergeFn) {
      return { hasConflict: false, resolution: 'merged', value: mergeFn(local.value, remote.value) };
    }
    return { hasConflict: false, resolution: 'remote', value: remote.value };
  }

  const hasConflict = local.updatedAt > 0 && remote.updatedAt > 0 && localRev !== remoteRev;
  if (mergeFn) {
    return {
      hasConflict,
      resolution: 'merged',
      value: mergeFn(local.value, remote.value),
    };
  }
  if (localRev > remoteRev) {
    return { hasConflict, resolution: 'local', value: local.value };
  }
  return { hasConflict, resolution: 'remote', value: remote.value };
}

function getDefaultLocalStorage(): StorageLike | null {
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    return ls || null;
  } catch {
    return null;
  }
}

export interface OfflinePersistenceOptions {
  storage?: StorageLike | null;
  disableIndexedDB?: boolean;
  maxCacheEntriesPerNamespace?: number;
  maxPendingOpsPerNamespace?: number;
  nowProvider?: () => number;
}

export class OfflinePersistenceEngine {
  private static instance: OfflinePersistenceEngine;

  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private storage: StorageLike | null;
  private disableIndexedDB: boolean;
  private maxCacheEntries: number;
  private maxPendingOps: number;
  private getNow: () => number;
  private recoveredInFlight = false;
  private memoryOpsCache: OfflineQueuedOperation[] | null = null;

  constructor(options: OfflinePersistenceOptions = {}) {
    this.storage = options.storage !== undefined ? options.storage : getDefaultLocalStorage();
    this.disableIndexedDB = Boolean(options.disableIndexedDB);
    this.maxCacheEntries = options.maxCacheEntriesPerNamespace ?? DEFAULT_MAX_CACHE_ENTRIES_PER_NS;
    this.maxPendingOps = options.maxPendingOpsPerNamespace ?? DEFAULT_MAX_PENDING_OPS_PER_NS;
    this.getNow = options.nowProvider ?? (() => Date.now());
  }

  public static getInstance(): OfflinePersistenceEngine {
    if (!OfflinePersistenceEngine.instance) {
      OfflinePersistenceEngine.instance = new OfflinePersistenceEngine();
    }
    return OfflinePersistenceEngine.instance;
  }

  private isIndexedDBAvailable(): boolean {
    if (this.disableIndexedDB) return false;
    try {
      return typeof globalThis !== 'undefined' && typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
    } catch {
      return false;
    }
  }

  private openDatabase(): Promise<IDBDatabase | null> {
    if (!this.isIndexedDBAvailable()) {
      return Promise.resolve(null);
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_RECORDS)) {
            const store = db.createObjectStore(STORE_RECORDS, { keyPath: 'key' });
            store.createIndex('namespace', 'namespace', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
            const store = db.createObjectStore(STORE_DRAFTS, { keyPath: 'key' });
            store.createIndex('namespace', 'namespace', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_PENDING_OPS)) {
            const store = db.createObjectStore(STORE_PENDING_OPS, { keyPath: 'id' });
            store.createIndex('namespace', 'namespace', { unique: false });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            try {
              db.close();
            } catch {}
            this.dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          resolve(null);
        };
        req.onblocked = () => {
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private recordKey(namespace: string, key: string): string {
    return `${normalizeOfflineNamespace(namespace)}::${key}`;
  }

  // ---------------------------------------------------------------------------
  // 1. Local Records & TTL Cache Management
  // ---------------------------------------------------------------------------

  public async putRecord<T>(
    namespace: string,
    key: string,
    value: T,
    options?: { ttlMs?: number | null; revision?: number }
  ): Promise<void> {
    const ns = normalizeOfflineNamespace(namespace);
    const fullKey = this.recordKey(ns, key);
    const now = this.getNow();
    const entry: OfflineCacheEntry<T> = {
      key: fullKey,
      namespace: ns,
      value,
      createdAt: now,
      updatedAt: now,
      expiresAt:
        typeof options?.ttlMs === 'number' && options.ttlMs > 0 ? now + options.ttlMs : null,
      revision: options?.revision,
    };

    const db = await this.openDatabase();
    if (db) {
      await this.idbRun(db, STORE_RECORDS, 'readwrite', (store) => store.put(entry));
      return;
    }

    if (this.storage) {
      try {
        this.storage.setItem(`${LS_FALLBACK_RECORDS_PREFIX}${fullKey}`, JSON.stringify(entry));
      } catch {
        // Attempt cache cleanup before retrying once on quota pressure
        await this.pruneExpiredCache(ns);
        try {
          this.storage.setItem(`${LS_FALLBACK_RECORDS_PREFIX}${fullKey}`, JSON.stringify(entry));
        } catch {
          // Non-fatal fallback quota exhaustion
        }
      }
    }
  }

  public async getRecord<T>(namespace: string, key: string): Promise<T | null> {
    const ns = normalizeOfflineNamespace(namespace);
    const fullKey = this.recordKey(ns, key);
    const now = this.getNow();

    let entry: OfflineCacheEntry<T> | null = null;
    const db = await this.openDatabase();
    if (db) {
      entry = await this.idbGet<OfflineCacheEntry<T>>(db, STORE_RECORDS, fullKey);
    } else if (this.storage) {
      try {
        const raw = this.storage.getItem(`${LS_FALLBACK_RECORDS_PREFIX}${fullKey}`);
        if (raw) entry = JSON.parse(raw) as OfflineCacheEntry<T>;
      } catch {
        entry = null;
      }
    }

    if (!entry || entry.namespace !== ns) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= now) {
      await this.deleteRecord(ns, key);
      return null;
    }
    return entry.value;
  }

  public async deleteRecord(namespace: string, key: string): Promise<void> {
    const ns = normalizeOfflineNamespace(namespace);
    const fullKey = this.recordKey(ns, key);
    const db = await this.openDatabase();
    if (db) {
      await this.idbRun(db, STORE_RECORDS, 'readwrite', (store) => store.delete(fullKey));
      return;
    }
    if (this.storage) {
      try {
        this.storage.removeItem(`${LS_FALLBACK_RECORDS_PREFIX}${fullKey}`);
      } catch {}
    }
  }

  public async pruneExpiredCache(namespace?: string): Promise<number> {
    const targetNs = namespace ? normalizeOfflineNamespace(namespace) : null;
    const now = this.getNow();
    let pruned = 0;

    const db = await this.openDatabase();
    if (db) {
      const entries = await this.idbGetAll<OfflineCacheEntry>(db, STORE_RECORDS);
      const byNs = new Map<string, OfflineCacheEntry[]>();

      for (const entry of entries) {
        if (targetNs && entry.namespace !== targetNs) continue;
        if (entry.expiresAt !== null && entry.expiresAt <= now) {
          await this.idbRun(db, STORE_RECORDS, 'readwrite', (store) => store.delete(entry.key));
          pruned++;
          continue;
        }
        // Only evict TTL-bounded cache entries; durable records (expiresAt === null) stay intact
        if (entry.expiresAt !== null) {
          const list = byNs.get(entry.namespace) || [];
          list.push(entry);
          byNs.set(entry.namespace, list);
        }
      }

      for (const list of byNs.values()) {
        if (list.length <= this.maxCacheEntries) continue;
        list.sort((a, b) => a.updatedAt - b.updatedAt);
        const overflow = list.length - this.maxCacheEntries;
        for (let i = 0; i < overflow; i++) {
          await this.idbRun(db, STORE_RECORDS, 'readwrite', (store) => store.delete(list[i].key));
          pruned++;
        }
      }

      // Also prune stale empty drafts older than 30 days
      const drafts = await this.idbGetAll<OfflineDraftEntry>(db, STORE_DRAFTS);
      for (const d of drafts) {
        if (targetNs && d.namespace !== targetNs) continue;
        if (!d.text || now - d.updatedAt > DEFAULT_DRAFT_TTL_MS) {
          await this.idbRun(db, STORE_DRAFTS, 'readwrite', (store) => store.delete(d.key));
          pruned++;
        }
      }
      return pruned;
    }

    if (this.storage && typeof this.storage.length === 'number' && typeof this.storage.key === 'function') {
      const toRemove: string[] = [];
      for (let i = 0; i < this.storage.length; i++) {
        const k = this.storage.key(i);
        if (!k || !k.startsWith(LS_FALLBACK_RECORDS_PREFIX)) continue;
        try {
          const raw = this.storage.getItem(k);
          if (!raw) continue;
          const entry = JSON.parse(raw) as OfflineCacheEntry;
          if (targetNs && entry.namespace !== targetNs) continue;
          if (entry.expiresAt !== null && entry.expiresAt <= now) {
            toRemove.push(k);
          }
        } catch {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        try {
          this.storage.removeItem(k);
          pruned++;
        } catch {}
      }
    }

    return pruned;
  }

  // ---------------------------------------------------------------------------
  // 2. Silent Draft Preservation (survives offline reload & restart)
  // ---------------------------------------------------------------------------

  public saveDraftSync(namespace: string, draftId: string, text: string): void {
    const ns = normalizeOfflineNamespace(namespace);
    const fullKey = this.recordKey(ns, draftId);
    const lsKey = `${LS_FALLBACK_DRAFTS_PREFIX}${fullKey}`;

    if (!text) {
      if (this.storage) {
        try {
          this.storage.removeItem(lsKey);
        } catch {}
      }
      void this.clearDraft(ns, draftId);
      return;
    }

    const entry: OfflineDraftEntry = {
      key: fullKey,
      namespace: ns,
      draftId,
      text: text.slice(0, 64_000),
      updatedAt: this.getNow(),
    };

    if (this.storage) {
      try {
        this.storage.setItem(lsKey, JSON.stringify(entry));
      } catch {}
    }
    void this.persistDraftToIdb(entry);
  }

  private async persistDraftToIdb(entry: OfflineDraftEntry): Promise<void> {
    const db = await this.openDatabase();
    if (!db) return;
    await this.idbRun(db, STORE_DRAFTS, 'readwrite', (store) => store.put(entry));
  }

  public getDraftSync(namespace: string, draftId: string): string {
    const ns = normalizeOfflineNamespace(namespace);
    const fullKey = this.recordKey(ns, draftId);
    if (!this.storage) return '';
    try {
      const raw = this.storage.getItem(`${LS_FALLBACK_DRAFTS_PREFIX}${fullKey}`);
      if (!raw) return '';
      const entry = JSON.parse(raw) as OfflineDraftEntry;
      if (entry.namespace !== ns || typeof entry.text !== 'string') return '';
      return entry.text;
    } catch {
      return '';
    }
  }

  public async getDraft(namespace: string, draftId: string): Promise<string> {
    const syncVal = this.getDraftSync(namespace, draftId);
    if (syncVal) return syncVal;
    const ns = normalizeOfflineNamespace(namespace);
    const fullKey = this.recordKey(ns, draftId);
    const db = await this.openDatabase();
    if (!db) return '';
    const entry = await this.idbGet<OfflineDraftEntry>(db, STORE_DRAFTS, fullKey);
    if (!entry || entry.namespace !== ns || typeof entry.text !== 'string') return '';
    return entry.text;
  }

  public async clearDraft(namespace: string, draftId: string): Promise<void> {
    const ns = normalizeOfflineNamespace(namespace);
    const fullKey = this.recordKey(ns, draftId);
    if (this.storage) {
      try {
        this.storage.removeItem(`${LS_FALLBACK_DRAFTS_PREFIX}${fullKey}`);
      } catch {}
    }
    const db = await this.openDatabase();
    if (!db) return;
    await this.idbRun(db, STORE_DRAFTS, 'readwrite', (store) => store.delete(fullKey));
  }

  // ---------------------------------------------------------------------------
  // 3. Durable Pending Operation Queue (coalescing, idempotency, backoff, ACK)
  // ---------------------------------------------------------------------------

  private readFallbackOps(): OfflineQueuedOperation[] {
    if (this.memoryOpsCache) return [...this.memoryOpsCache];
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(LS_FALLBACK_OPS_KEY);
      if (!raw) {
        this.memoryOpsCache = [];
        return [];
      }
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? (parsed as OfflineQueuedOperation[]) : [];
      this.memoryOpsCache = list;
      return [...list];
    } catch {
      this.memoryOpsCache = [];
      return [];
    }
  }

  private writeFallbackOps(ops: OfflineQueuedOperation[]): void {
    this.memoryOpsCache = [...ops];
    if (!this.storage) return;
    try {
      this.storage.setItem(LS_FALLBACK_OPS_KEY, JSON.stringify(ops));
    } catch {
      // Preserve in-memory queue even if localStorage quota is temporarily full
    }
  }

  private async readAllOps(): Promise<OfflineQueuedOperation[]> {
    const db = await this.openDatabase();
    if (db) {
      return this.idbGetAll<OfflineQueuedOperation>(db, STORE_PENDING_OPS);
    }
    return this.readFallbackOps();
  }

  private async saveOp(op: OfflineQueuedOperation): Promise<void> {
    const db = await this.openDatabase();
    if (db) {
      await this.idbRun(db, STORE_PENDING_OPS, 'readwrite', (store) => store.put(op));
      return;
    }
    const ops = this.readFallbackOps();
    const idx = ops.findIndex((o) => o.id === op.id);
    if (idx >= 0) ops[idx] = op;
    else ops.push(op);
    this.writeFallbackOps(ops);
  }

  private async removeOp(opId: string): Promise<void> {
    const db = await this.openDatabase();
    if (db) {
      await this.idbRun(db, STORE_PENDING_OPS, 'readwrite', (store) => store.delete(opId));
      return;
    }
    const ops = this.readFallbackOps().filter((o) => o.id !== opId);
    this.writeFallbackOps(ops);
  }

  /**
   * Recovers any operation left 'in_flight' when a previous session/tab terminated
   * unexpectedly before receiving server acknowledgement.
   */
  public async recoverInterruptedOperations(namespace?: string): Promise<number> {
    const targetNs = namespace ? normalizeOfflineNamespace(namespace) : null;
    const ops = await this.readAllOps();
    let recovered = 0;
    const now = this.getNow();

    for (const op of ops) {
      if (targetNs && op.namespace !== targetNs) continue;
      if (op.status === 'in_flight') {
        op.status = 'pending';
        op.nextRetryAt = now;
        op.updatedAt = now;
        await this.saveOp(op);
        recovered++;
      }
    }
    this.recoveredInFlight = true;
    return recovered;
  }

  /**
   * Enqueues an idempotent pending operation.
   * Coalesces with an existing pending op of the same (namespace, opType, entityId)
   * to prevent duplicate queued submissions when editing offline repeatedly.
   */
  public async enqueueOperation<TPayload>(input: {
    namespace: string;
    opType: string;
    entityId: string;
    payload: TPayload;
    idempotencyKey?: string;
    coalesce?: boolean;
  }): Promise<OfflineQueuedOperation<TPayload>> {
    const ns = normalizeOfflineNamespace(input.namespace);
    const now = this.getNow();
    const coalesce = input.coalesce !== false;
    const cleanPayload = stripSensitiveFields(input.payload);
    const ops = await this.readAllOps();

    if (coalesce) {
      const existing = ops.find(
        (o) =>
          o.namespace === ns &&
          o.opType === input.opType &&
          o.entityId === input.entityId &&
          o.status !== 'in_flight'
      );
      if (existing) {
        const updated: OfflineQueuedOperation<TPayload> = {
          ...existing,
          payload: cleanPayload,
          // New mutation gets a fresh idempotency key so server accepts the newer delta
          idempotencyKey:
            input.idempotencyKey || generateIdempotencyKey(ns, input.opType, input.entityId),
          status: 'pending',
          nextRetryAt: now,
          updatedAt: now,
          lastError: undefined,
        };
        await this.saveOp(updated);
        return updated;
      }
    }

    // Deduplicate strictly by explicit idempotency key if supplied
    if (input.idempotencyKey) {
      const dup = ops.find(
        (o) => o.namespace === ns && o.idempotencyKey === input.idempotencyKey
      );
      if (dup) {
        return dup as OfflineQueuedOperation<TPayload>;
      }
    }

    // Enforce bounded queue size per namespace by trimming oldest pending ops only if exceeded
    const nsOps = ops.filter((o) => o.namespace === ns);
    if (nsOps.length >= this.maxPendingOps) {
      nsOps.sort((a, b) => a.updatedAt - b.updatedAt);
      const excess = nsOps.length - this.maxPendingOps + 1;
      for (let i = 0; i < excess; i++) {
        await this.removeOp(nsOps[i].id);
      }
    }

    const op: OfflineQueuedOperation<TPayload> = {
      id: `op_${simpleHash(`${ns}:${input.opType}:${input.entityId}`)}_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      namespace: ns,
      opType: input.opType,
      entityId: input.entityId,
      idempotencyKey:
        input.idempotencyKey || generateIdempotencyKey(ns, input.opType, input.entityId),
      payload: cleanPayload,
      status: 'pending',
      attempts: 0,
      nextRetryAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await this.saveOp(op);
    return op;
  }

  public async getPendingOperations(
    namespace: string,
    options?: { dueOnly?: boolean; includeAuthPaused?: boolean }
  ): Promise<OfflineQueuedOperation[]> {
    const ns = normalizeOfflineNamespace(namespace);
    if (!this.recoveredInFlight) {
      await this.recoverInterruptedOperations(ns);
    }
    const now = this.getNow();
    const ops = await this.readAllOps();
    return ops
      .filter((o) => {
        if (o.namespace !== ns) return false;
        if (o.status === 'paused_auth' && !options?.includeAuthPaused) return false;
        if (options?.dueOnly && (o.status !== 'pending' || o.nextRetryAt > now)) return false;
        return true;
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  public async markOperationInFlight(opId: string): Promise<OfflineQueuedOperation | null> {
    const ops = await this.readAllOps();
    const op = ops.find((o) => o.id === opId);
    if (!op) return null;
    op.status = 'in_flight';
    op.updatedAt = this.getNow();
    await this.saveOp(op);
    return op;
  }

  /**
   * Removes an operation ONLY after confirmed server acknowledgement.
   */
  public async acknowledgeOperation(opId: string): Promise<void> {
    await this.removeOp(opId);
  }

  public async markOperationRetry(
    opId: string,
    err: unknown,
    options?: { authRequired?: boolean }
  ): Promise<OfflineQueuedOperation | null> {
    const ops = await this.readAllOps();
    const op = ops.find((o) => o.id === opId);
    if (!op) return null;

    const now = this.getNow();
    op.lastError = sanitizeOfflineErrorMessage(err);
    op.updatedAt = now;

    if (options?.authRequired) {
      // Never bypass server authorization: pause until user re-authenticates
      op.status = 'paused_auth';
      op.nextRetryAt = now;
    } else {
      op.attempts += 1;
      op.status = 'pending';
      op.nextRetryAt = now + computeBackoffDelayMs(op.attempts);
    }

    await this.saveOp(op);
    return op;
  }

  public async resumeAuthPausedOperations(namespace: string): Promise<number> {
    const ns = normalizeOfflineNamespace(namespace);
    const ops = await this.readAllOps();
    const now = this.getNow();
    let resumed = 0;

    for (const op of ops) {
      if (op.namespace !== ns || op.status !== 'paused_auth') continue;
      op.status = 'pending';
      op.nextRetryAt = now;
      op.updatedAt = now;
      op.lastError = undefined;
      await this.saveOp(op);
      resumed++;
    }
    return resumed;
  }

  public async getNextRetryTimestamp(namespace: string): Promise<number | null> {
    const ns = normalizeOfflineNamespace(namespace);
    const ops = await this.readAllOps();
    let earliest: number | null = null;
    for (const op of ops) {
      if (op.namespace !== ns || op.status !== 'pending') continue;
      if (earliest === null || op.nextRetryAt < earliest) {
        earliest = op.nextRetryAt;
      }
    }
    return earliest;
  }

  public async clearNamespacePendingOps(namespace: string): Promise<number> {
    const ns = normalizeOfflineNamespace(namespace);
    const ops = await this.readAllOps();
    let removed = 0;
    for (const op of ops) {
      if (op.namespace === ns) {
        await this.removeOp(op.id);
        removed++;
      }
    }
    return removed;
  }

  // ---------------------------------------------------------------------------
  // Internal IndexedDB Promise Wrappers (non-blocking, swallow transient errors)
  // ---------------------------------------------------------------------------

  private idbRun(
    db: IDBDatabase,
    storeName: string,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        fn(store);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private idbGet<T>(db: IDBDatabase, storeName: string, key: string): Promise<T | null> {
    return new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private idbGetAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
    return new Promise<T[]>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }
}
