/**
 * M2 Intelligence AI - Multi-Device Cloud Sync Engine (Silent Offline-First)
 * Command: M2-CLOUD-SYNC-001
 *
 * Reuses OfflinePersistenceEngine for silent background operation:
 * - Durable pending operation queue persisted in IndexedDB (localStorage fallback)
 *   so closing/restarting offline never loses unsynced work.
 * - Idempotency keys on every push so dropped network ACKs never duplicate records.
 * - Event-driven, battery-friendly lifecycle sync (online, offline, focus, visibilitychange,
 *   storage, pagehide) with a lightweight 120s idle check instead of aggressive 15s polling.
 * - Exponential backoff retry scheduled strictly for pending ops when online.
 * - Incremental pull using ?since=<lastPulledAt> revision checks.
 * - Strict account isolation and auth-failure pause (401/403 never bypasses authorization).
 * - Zero UI exposure and zero credential/email leakage in console logs.
 */

import { AccountManager, type UserProfile } from '../auth/AccountManager.js';
import { AuthClient } from '../auth/AuthClient.js';
import {
  ConversationStore,
  DEV_ENVIRONMENT_CONV_ID,
  type SavedConversation,
} from '../chat/ConversationStore.js';
import { CmdActionStatusStore } from '../chat/CmdActionStatusStore.js';
import {
  OfflinePersistenceEngine,
  normalizeOfflineNamespace,
  sanitizeOfflineErrorMessage,
} from './OfflinePersistenceEngine.js';

export type SyncStatusState = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

export interface SyncStateInfo {
  status: SyncStatusState;
  lastSyncedAt: number | null;
  activeEmail: string | null;
  totalConversationsSynced: number;
  lastError: string | null;
}

interface PendingConversationSyncPayload {
  email: string;
  conversations: SavedConversation[];
  deletedIds: Record<string, number>;
}

const SYNC_OP_TYPE = 'conversations_push';
const SYNC_ENTITY_ID = 'all_conversations';
const PUSH_DEBOUNCE_MS = 450;
const STATUS_CHECK_COOLDOWN_MS = 10_000;
const IDLE_FALLBACK_INTERVAL_MS = 120_000; // battery-friendly 2-minute fallback only while visible & online
const SYNC_CURSOR_RECORD_KEY = 'cloud_sync_cursor_v1';

interface PersistedSyncCursor {
  lastSyncedAt: number | null;
  lastPulledAt: number;
}

export class CloudSyncManager {
  private static instance: CloudSyncManager;

  private syncState: SyncStatusState = 'idle';
  private lastSyncedAt: number | null = null;
  private lastPulledAt: number = 0;
  private lastStatusCheckAt: number = 0;
  private activeEmail: string | null = null;
  private activeNamespace: string = 'guest';
  private lastError: string | null = null;

  private pushDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private periodicInterval: ReturnType<typeof setInterval> | null = null;
  private isSyncing = false;
  private hasPendingLocalChanges = false;
  private isApplyingCloudMerge = false;
  private initialized = false;
  private listenersAttached = false;

  private persistence = OfflinePersistenceEngine.getInstance();
  private listeners: Set<(state: SyncStateInfo) => void> = new Set();

  private constructor() {}

  public static getInstance(): CloudSyncManager {
    if (!CloudSyncManager.instance) {
      CloudSyncManager.instance = new CloudSyncManager();
    }
    return CloudSyncManager.instance;
  }

  private isBrowserOnline(): boolean {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine !== false;
  }

  private canPerformServerSync(): boolean {
    if (!this.activeEmail) return false;
    if (!this.isBrowserOnline()) return false;
    const authState = AuthClient.getInstance().getState();
    // Never hit server sync while strictly offline-cached without a verified server session
    if (authState.offlineSession) return false;
    return authState.authenticated;
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private async loadCursor(namespace: string): Promise<void> {
    const cursor = await this.persistence.getRecord<PersistedSyncCursor>(
      namespace,
      SYNC_CURSOR_RECORD_KEY
    );
    if (cursor && typeof cursor.lastPulledAt === 'number') {
      this.lastPulledAt = cursor.lastPulledAt;
      this.lastSyncedAt = cursor.lastSyncedAt ?? this.lastSyncedAt;
    }
  }

  private async persistCursor(namespace: string): Promise<void> {
    await this.persistence.putRecord<PersistedSyncCursor>(namespace, SYNC_CURSOR_RECORD_KEY, {
      lastSyncedAt: this.lastSyncedAt,
      lastPulledAt: this.lastPulledAt,
    });
  }

  private async enqueueCurrentSnapshot(email: string): Promise<string | null> {
    const ns = normalizeOfflineNamespace(email);
    const convStore = ConversationStore.getInstance();
    const payload: PendingConversationSyncPayload = {
      email,
      conversations: convStore.getAllConversations(),
      deletedIds: convStore.getDeletedIds(),
    };
    const op = await this.persistence.enqueueOperation<PendingConversationSyncPayload>({
      namespace: ns,
      opType: SYNC_OP_TYPE,
      entityId: SYNC_ENTITY_ID,
      payload,
      coalesce: true,
    });
    return op.id;
  }

  private async scheduleNextRetryIfNeeded(): Promise<void> {
    this.clearRetryTimer();
    if (!this.activeEmail || !this.canPerformServerSync()) return;

    const nextAt = await this.persistence.getNextRetryTimestamp(this.activeNamespace);
    if (nextAt === null) return;

    const delay = Math.max(1000, Math.min(5 * 60 * 1000, nextAt - Date.now()));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.canPerformServerSync()) {
        void this.drainPendingQueue();
      }
    }, delay);
  }

  /**
   * Initializes automatic multi-device background synchronization.
   */
  public initialize(): void {
    if (this.initialized) return;
    this.initialized = true;

    const accountManager = AccountManager.getInstance();
    const convStore = ConversationStore.getInstance();
    const authClient = AuthClient.getInstance();

    // 1. Listen for account login / email changes
    accountManager.subscribe((profile: UserProfile) => {
      void this.handleProfileChange(profile);
    });

    // Resume auth-paused operations cleanly once a real server session is re-established
    authClient.subscribe((authState) => {
      if (
        authState.authenticated &&
        !authState.offlineSession &&
        this.activeEmail &&
        this.isBrowserOnline()
      ) {
        void (async () => {
          const resumed = await this.persistence.resumeAuthPausedOperations(this.activeNamespace);
          if (resumed > 0 || this.hasPendingLocalChanges) {
            await this.drainPendingQueue();
          } else {
            await this.checkCloudStatusAndMerge();
          }
        })();
      }
    });

    // Check initial profile state
    const currentProfile = accountManager.getProfile();
    if (currentProfile && currentProfile.email) {
      void this.handleProfileChange(currentProfile);
    }

    // 2. Listen for conversation updates (new messages, new chats, edits, deletions)
    convStore.subscribe(() => {
      if (this.activeEmail && !this.isApplyingCloudMerge) {
        this.hasPendingLocalChanges = true;
        // Persist queued snapshot immediately so app restart offline never loses pending work
        void this.enqueueCurrentSnapshot(this.activeEmail).then(() => {
          if (!this.isSyncing && this.canPerformServerSync()) {
            this.schedulePush();
          }
        });
      }
    });

    // 3. Event-driven lifecycle sync (minimal battery/network footprint)
    if (typeof window !== 'undefined' && !this.listenersAttached) {
      this.listenersAttached = true;

      window.addEventListener('focus', () => {
        if (this.canPerformServerSync()) {
          void this.checkCloudStatusAndMerge();
        }
      });

      window.addEventListener('online', () => {
        this.setSyncState('idle');
        if (this.activeEmail) {
          // Wait briefly for AuthClient's online revalidation if needed, then drain & merge
          setTimeout(() => {
            if (this.canPerformServerSync()) {
              void this.forceSyncNow();
            }
          }, 250);
        }
      });

      window.addEventListener('offline', () => {
        this.clearRetryTimer();
        if (this.pushDebounceTimer) {
          clearTimeout(this.pushDebounceTimer);
          this.pushDebounceTimer = null;
        }
        this.setSyncState('offline');
      });

      // 4. Lightweight 2-minute fallback check ONLY when visible, online, and authenticated
      this.periodicInterval = setInterval(() => {
        if (
          this.canPerformServerSync() &&
          typeof document !== 'undefined' &&
          !document.hidden
        ) {
          void this.checkCloudStatusAndMerge();
        }
      }, IDLE_FALLBACK_INTERVAL_MS);

      // 5. Same-device multi-tab synchronization via storage event
      window.addEventListener('storage', (event) => {
        if (!this.activeEmail || !event.key) return;
        if (
          event.key.startsWith('m2_conversations_v1::') &&
          event.key.endsWith(`::${this.activeNamespace}`)
        ) {
          if (this.canPerformServerSync()) {
            void this.checkCloudStatusAndMerge();
          }
        }
      });

      // 6. Flush pending local changes cleanly on tab hide/close/refresh
      const flushWithKeepalive = () => {
        if (!this.activeEmail || !this.hasPendingLocalChanges) return;
        // Always persist durably locally first
        void this.enqueueCurrentSnapshot(this.activeEmail);
        if (!this.canPerformServerSync()) return;

        try {
          const allConvs = convStore.getAllConversations();
          const deletedIds = convStore.getDeletedIds();
          const idempotencyKey = `keepalive_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
          fetch('/api/sync/push', {
            method: 'POST',
            headers: AuthClient.getInstance().getAuthHeaders({
              'Content-Type': 'application/json',
              'X-M2-Idempotency-Key': idempotencyKey,
            }),
            credentials: 'include',
            body: JSON.stringify({
              email: this.activeEmail,
              conversations: allConvs,
              deletedIds,
              idempotencyKey,
            }),
            keepalive: true,
          }).catch(() => {});
        } catch {
          // Best-effort unload flush; durable queue recovers on next startup
        }
      };

      window.addEventListener('pagehide', flushWithKeepalive);
      window.addEventListener('beforeunload', flushWithKeepalive);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) {
            flushWithKeepalive();
          } else if (this.canPerformServerSync()) {
            void this.checkCloudStatusAndMerge();
          }
        });
      }
    }

    // Periodic silent cache pruning (non-blocking)
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        void this.persistence.pruneExpiredCache();
      }, 5000);
    }
  }

  /**
   * Handles user profile changes (login / switch account / logout).
   * Strictly switches local storage namespaces BEFORE any pull/push so Account A's
   * private data NEVER leaks into or overwrites Account B.
   */
  private async handleProfileChange(profile: UserProfile): Promise<void> {
    const rawEmail = (profile.email || '').trim().toLowerCase();
    const convStore = ConversationStore.getInstance();

    if (profile.provider === 'guest' || !rawEmail || !rawEmail.includes('@')) {
      if (this.pushDebounceTimer) {
        clearTimeout(this.pushDebounceTimer);
        this.pushDebounceTimer = null;
      }
      this.clearRetryTimer();
      this.activeEmail = null;
      this.activeNamespace = 'guest';
      this.hasPendingLocalChanges = false;
      this.lastPulledAt = 0;
      this.lastSyncedAt = null;
      this.lastError = null;
      convStore.switchAccount('guest');
      CmdActionStatusStore.switchAccount('guest');
      this.setSyncState('idle');
      return;
    }

    const nextNs = normalizeOfflineNamespace(rawEmail);
    if (rawEmail !== this.activeEmail) {
      if (this.pushDebounceTimer) {
        clearTimeout(this.pushDebounceTimer);
        this.pushDebounceTimer = null;
      }
      this.clearRetryTimer();

      this.activeEmail = rawEmail;
      this.activeNamespace = nextNs;
      this.hasPendingLocalChanges = false;
      this.lastPulledAt = 0;
      this.lastSyncedAt = null;
      this.lastStatusCheckAt = 0;
      this.lastError = null;

      this.isApplyingCloudMerge = true;
      try {
        convStore.switchAccount(rawEmail);
        CmdActionStatusStore.switchAccount(rawEmail);
      } finally {
        this.isApplyingCloudMerge = false;
      }

      // Restore durable sync cursor & recover interrupted in-flight operations from prior session
      await this.loadCursor(nextNs);
      await this.persistence.recoverInterruptedOperations(nextNs);
      const pendingOps = await this.persistence.getPendingOperations(nextNs);
      if (pendingOps.length > 0) {
        this.hasPendingLocalChanges = true;
      }

      if (!this.canPerformServerSync()) {
        this.setSyncState(this.isBrowserOnline() ? 'idle' : 'offline');
        return;
      }

      // Drain any pending offline ops from previous session BEFORE pulling fresh cloud state
      if (pendingOps.length > 0) {
        await this.drainPendingQueue();
      }

      await this.pullAndMerge(rawEmail);

      // Push account-owned local conversations if present and no pending ops remain
      const hasAccountOwnedChats = convStore
        .getAllConversations()
        .some((c) => c.id !== DEV_ENVIRONMENT_CONV_ID && (c.messages || []).length > 0);
      if (hasAccountOwnedChats || Object.keys(convStore.getDeletedIds()).length > 0) {
        await this.pushToCloud();
      }
    } else if (this.activeEmail && this.canPerformServerSync()) {
      await this.drainPendingQueue();
      await this.checkCloudStatusAndMerge();
    }
  }

  /**
   * Drains durable queued operations in FIFO order, removing each ONLY after
   * explicit server acknowledgement. Pauses on 401/403 without bypassing auth.
   */
  public async drainPendingQueue(): Promise<{
    flushedCount: number;
    remainingCount: number;
    pausedForAuth: boolean;
  }> {
    if (!this.activeEmail || !this.canPerformServerSync() || this.isSyncing) {
      const pending = this.activeEmail
        ? await this.persistence.getPendingOperations(this.activeNamespace)
        : [];
      return { flushedCount: 0, remainingCount: pending.length, pausedForAuth: false };
    }

    const dueOps = await this.persistence.getPendingOperations(this.activeNamespace, {
      dueOnly: true,
    });
    if (dueOps.length === 0) {
      return { flushedCount: 0, remainingCount: 0, pausedForAuth: false };
    }

    this.isSyncing = true;
    this.setSyncState('syncing');
    let flushedCount = 0;
    let pausedForAuth = false;

    try {
      const convStore = ConversationStore.getInstance();

      for (const op of dueOps) {
        if (!this.canPerformServerSync()) break;
        const locked = await this.persistence.markOperationInFlight(op.id);
        if (!locked) continue;

        const payload = (op.payload || {}) as PendingConversationSyncPayload;
        const bodyConversations = Array.isArray(payload.conversations)
          ? payload.conversations
          : convStore.getAllConversations();
        const bodyDeletedIds =
          payload.deletedIds && typeof payload.deletedIds === 'object'
            ? payload.deletedIds
            : convStore.getDeletedIds();

        try {
          const res = await fetch('/api/sync/push', {
            method: 'POST',
            headers: AuthClient.getInstance().getAuthHeaders({
              'Content-Type': 'application/json',
              'X-M2-Idempotency-Key': op.idempotencyKey,
            }),
            credentials: 'include',
            body: JSON.stringify({
              email: this.activeEmail,
              conversations: bodyConversations,
              deletedIds: bodyDeletedIds,
              idempotencyKey: op.idempotencyKey,
            }),
          });

          if (res.status === 401 || res.status === 403) {
            await this.persistence.markOperationRetry(op.id, 'Authorization required', {
              authRequired: true,
            });
            pausedForAuth = true;
            this.lastError = 'Authorization required';
            break;
          }

          if (!res.ok) {
            await this.persistence.markOperationRetry(op.id, `HTTP ${res.status}`);
            this.lastError = `Sync HTTP ${res.status}`;
            continue;
          }

          const data = await res.json();
          if (!data?.success) {
            await this.persistence.markOperationRetry(op.id, data?.error || 'Sync rejected');
            continue;
          }

          // Confirmed server acknowledgement: apply tombstones & remove op from queue
          if (data.deletedIds && typeof data.deletedIds === 'object') {
            this.isApplyingCloudMerge = true;
            try {
              const removedLocally = convStore.mergeDeletedIds(data.deletedIds, true);
              if (removedLocally > 0) {
                convStore.mergeCloudConversations([], false, data.deletedIds);
              }
            } finally {
              this.isApplyingCloudMerge = false;
            }
          }

          await this.persistence.acknowledgeOperation(op.id);
          flushedCount++;
          if (typeof data.lastSyncedAt === 'number') {
            this.lastSyncedAt = data.lastSyncedAt;
            this.lastPulledAt = Math.max(this.lastPulledAt, data.lastSyncedAt);
            await this.persistCursor(this.activeNamespace);
          }
        } catch (err) {
          await this.persistence.markOperationRetry(op.id, sanitizeOfflineErrorMessage(err));
          this.lastError = sanitizeOfflineErrorMessage(err);
          break;
        }
      }

      const remaining = await this.persistence.getPendingOperations(this.activeNamespace);
      this.hasPendingLocalChanges = remaining.length > 0;
      if (pausedForAuth) {
        this.setSyncState('error');
      } else if (remaining.length === 0) {
        this.lastError = null;
        this.setSyncState('synced');
      } else {
        this.setSyncState(this.isBrowserOnline() ? 'error' : 'offline');
      }

      return {
        flushedCount,
        remainingCount: remaining.length,
        pausedForAuth,
      };
    } finally {
      this.isSyncing = false;
      void this.scheduleNextRetryIfNeeded();
    }
  }

  /**
   * Pulls conversation history incrementally from the server and merges cleanly.
   */
  public async pullAndMerge(
    email?: string
  ): Promise<{ success: boolean; count: number; error?: string }> {
    const targetEmail = (email || this.activeEmail || '').trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      return { success: false, count: 0, error: 'No account available for synchronization.' };
    }

    if (!this.isBrowserOnline()) {
      this.setSyncState('offline');
      return { success: false, count: 0, error: 'Network offline.' };
    }

    const authState = AuthClient.getInstance().getState();
    if (authState.offlineSession || !authState.authenticated) {
      return { success: false, count: 0, error: 'Authorization required.' };
    }

    // Flush queued local edits first so fresh local changes are never overwritten
    if (this.hasPendingLocalChanges && targetEmail === this.activeEmail) {
      await this.drainPendingQueue();
    }

    if (this.isSyncing) {
      return { success: false, count: 0, error: 'Synchronization already in progress.' };
    }

    this.isSyncing = true;
    this.setSyncState('syncing');

    try {
      const sinceParam = this.lastPulledAt > 0 ? `&since=${encodeURIComponent(String(this.lastPulledAt))}` : '';
      const res = await fetch(
        `/api/sync/pull?email=${encodeURIComponent(targetEmail)}${sinceParam}`,
        {
          method: 'GET',
          headers: AuthClient.getInstance().getAuthHeaders(),
          credentials: 'include',
        }
      );

      if (res.status === 401 || res.status === 403) {
        this.lastError = 'Authorization required';
        this.setSyncState('error');
        return { success: false, count: 0, error: 'Authorization required.' };
      }

      if (!res.ok) {
        throw new Error(`Sync pull HTTP ${res.status}`);
      }

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to pull updates.');
      }

      if (data.upToDate === true) {
        this.lastSyncedAt = data.lastSyncedAt || this.lastSyncedAt;
        this.lastError = null;
        this.setSyncState('synced');
        return { success: true, count: 0 };
      }

      if (Array.isArray(data.conversations)) {
        const convStore = ConversationStore.getInstance();
        this.isApplyingCloudMerge = true;
        try {
          convStore.mergeCloudConversations(data.conversations, false, data.deletedIds);
        } finally {
          this.isApplyingCloudMerge = false;
        }

        this.lastSyncedAt = data.lastSyncedAt || Date.now();
        this.lastPulledAt = Math.max(this.lastPulledAt, this.lastSyncedAt || 0);
        await this.persistCursor(normalizeOfflineNamespace(targetEmail));
        this.lastError = null;
        this.setSyncState('synced');

        return { success: true, count: data.conversations.length };
      }

      throw new Error('Malformed synchronization response.');
    } catch (err) {
      const msg = sanitizeOfflineErrorMessage(err);
      this.lastError = msg;
      this.setSyncState(this.isBrowserOnline() ? 'error' : 'offline');
      return { success: false, count: 0, error: msg };
    } finally {
      this.isSyncing = false;
      if (this.hasPendingLocalChanges && this.canPerformServerSync()) {
        this.schedulePush();
      }
    }
  }

  private schedulePush(): void {
    if (this.pushDebounceTimer) {
      clearTimeout(this.pushDebounceTimer);
    }
    this.pushDebounceTimer = setTimeout(() => {
      this.pushDebounceTimer = null;
      void this.pushToCloud();
    }, PUSH_DEBOUNCE_MS);
  }

  public async flushPendingPush(): Promise<boolean> {
    if (this.pushDebounceTimer) {
      clearTimeout(this.pushDebounceTimer);
      this.pushDebounceTimer = null;
    }
    if (!this.activeEmail) return false;
    await this.enqueueCurrentSnapshot(this.activeEmail);
    if (!this.canPerformServerSync() || this.isSyncing) return false;
    const res = await this.drainPendingQueue();
    return res.remainingCount === 0 && !res.pausedForAuth;
  }

  /**
   * Queues the latest local snapshot durably and pushes with idempotency protection.
   * Never drops pending operations until confirmed by server acknowledgement.
   */
  public async pushToCloud(): Promise<boolean> {
    if (!this.activeEmail) return false;

    if (this.pushDebounceTimer) {
      clearTimeout(this.pushDebounceTimer);
      this.pushDebounceTimer = null;
    }

    await this.enqueueCurrentSnapshot(this.activeEmail);

    if (!this.isBrowserOnline()) {
      this.hasPendingLocalChanges = true;
      this.setSyncState('offline');
      return false;
    }

    if (!this.canPerformServerSync() || this.isSyncing) {
      this.hasPendingLocalChanges = true;
      return false;
    }

    const res = await this.drainPendingQueue();
    return res.remainingCount === 0 && !res.pausedForAuth;
  }

  /**
   * Lightweight incremental revision check with cooldown protection.
   */
  public async checkCloudStatusAndMerge(): Promise<void> {
    if (!this.activeEmail || this.isSyncing || !this.canPerformServerSync()) return;

    const now = Date.now();
    if (now - this.lastStatusCheckAt < STATUS_CHECK_COOLDOWN_MS && !this.hasPendingLocalChanges) {
      return;
    }
    this.lastStatusCheckAt = now;

    if (this.hasPendingLocalChanges || this.pushDebounceTimer) {
      await this.flushPendingPush();
    }

    try {
      const res = await fetch(`/api/sync/status?email=${encodeURIComponent(this.activeEmail)}`, {
        method: 'GET',
        headers: AuthClient.getInstance().getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) return;

      const data = await res.json();
      if (data.exists && data.lastSyncedAt && data.lastSyncedAt > this.lastPulledAt) {
        await this.pullAndMerge(this.activeEmail);
      }
    } catch {
      // Quiet background check — no noisy UI or console errors
    }
  }

  public async forceSyncNow(): Promise<{ success: boolean; message: string }> {
    if (!this.activeEmail) {
      return { success: false, message: 'Sign in required for synchronization.' };
    }
    if (!this.isBrowserOnline()) {
      this.setSyncState('offline');
      return { success: false, message: 'Currently offline. Pending changes remain saved locally.' };
    }
    if (!this.canPerformServerSync()) {
      return { success: false, message: 'Authorization required.' };
    }

    this.setSyncState('syncing');
    await this.persistence.resumeAuthPausedOperations(this.activeNamespace);
    const drainRes = await this.drainPendingQueue();
    const pullResult = await this.pullAndMerge(this.activeEmail);
    const pushOk = this.hasPendingLocalChanges ? await this.pushToCloud() : true;

    if ((pullResult.success || drainRes.flushedCount > 0) && pushOk && !drainRes.pausedForAuth) {
      this.setSyncState('synced');
      return {
        success: true,
        message: 'Synchronization completed.',
      };
    }

    this.setSyncState(this.isBrowserOnline() ? 'error' : 'offline');
    return {
      success: false,
      message: this.lastError || 'Synchronization paused until connectivity and authorization are available.',
    };
  }

  public getSyncState(): SyncStateInfo {
    const convStore = ConversationStore.getInstance();
    return {
      status: this.syncState,
      lastSyncedAt: this.lastSyncedAt,
      activeEmail: this.activeEmail,
      totalConversationsSynced: convStore.getAllConversations().length,
      lastError: this.lastError,
    };
  }

  private setSyncState(status: SyncStatusState): void {
    this.syncState = status;
    this.notifyListeners();
  }

  public subscribe(listener: (state: SyncStateInfo) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSyncState());
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    const state = this.getSyncState();
    for (const l of this.listeners) {
      try {
        l(state);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  public destroy(): void {
    if (this.pushDebounceTimer) clearTimeout(this.pushDebounceTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.periodicInterval) clearInterval(this.periodicInterval);
    this.listeners.clear();
    this.initialized = false;
  }
}
