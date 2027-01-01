/**
 * M2 Child Tracking — Client-Side Protected Module Access Session Manager
 *
 * Security invariants:
 * - Holds the server-issued session token strictly in JS memory (never stored in
 *   localStorage, sessionStorage, IndexedDB, cookies, or exported manifests).
 * - Never stores, caches, or logs the user-entered password.
 * - Enforces a 5-minute inactivity auto-lock synced with the server.
 * - Locking the module UI never stops, resets, or affects the background tracking engine.
 */

import { AuthClient } from '../auth/AuthClient.js';

export const CHILD_TRACKING_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const ACTIVITY_PING_THROTTLE_MS = 30 * 1000; // sync active usage to server at most every 30s

export type ChildTrackingLockReason = 'manual' | 'inactivity' | 'expired' | null;

export interface ChildTrackingAccessState {
  loaded: boolean;
  authorized: boolean;
  idleExpiresAt: number | null;
  lockedUntil: number | null;
  remainingLockSeconds: number;
  lockReason: ChildTrackingLockReason;
  error: string | null;
}

export class ChildTrackingAccessClient {
  private static instance: ChildTrackingAccessClient;
  private token: string | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private lockoutInterval: ReturnType<typeof setInterval> | null = null;
  private lastActivityPingAt = 0;
  private listeners = new Set<(state: ChildTrackingAccessState) => void>();

  private state: ChildTrackingAccessState = {
    loaded: false,
    authorized: false,
    idleExpiresAt: null,
    lockedUntil: null,
    remainingLockSeconds: 0,
    lockReason: null,
    error: null,
  };

  private constructor() {}

  public static getInstance(): ChildTrackingAccessClient {
    if (!ChildTrackingAccessClient.instance) {
      ChildTrackingAccessClient.instance = new ChildTrackingAccessClient();
    }
    return ChildTrackingAccessClient.instance;
  }

  public getState(): ChildTrackingAccessState {
    if (this.state.authorized && this.state.idleExpiresAt && Date.now() >= this.state.idleExpiresAt) {
      this.clearLocalSession('inactivity', 'Locked after 5 minutes of inactivity. Enter password to unlock.');
    }
    return { ...this.state };
  }

  public isAuthorized(): boolean {
    const current = this.getState();
    return current.authorized && Boolean(this.token);
  }

  public getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
    const base = AuthClient.getInstance().getAuthHeaders(extra);
    if (this.isAuthorized() && this.token) {
      base['X-M2-Tracking-Access-Token'] = this.token;
    }
    return base;
  }

  public subscribe(listener: (state: ChildTrackingAccessState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = { ...this.state };
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore individual listener errors
      }
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private clearLockoutInterval(): void {
    if (this.lockoutInterval) {
      clearInterval(this.lockoutInterval);
      this.lockoutInterval = null;
    }
  }

  private scheduleIdleAutoLock(idleExpiresAt: number): void {
    this.clearIdleTimer();
    const delay = Math.max(0, idleExpiresAt - Date.now());
    this.idleTimer = setTimeout(() => {
      if (this.state.authorized) {
        void this.lock('inactivity', 'Locked after 5 minutes of inactivity. Enter password to unlock.');
      }
    }, delay);
  }

  private startLockoutCountdown(lockedUntil: number): void {
    this.clearLockoutInterval();
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      if (remaining <= 0) {
        this.clearLockoutInterval();
        this.state = {
          ...this.state,
          lockedUntil: null,
          remainingLockSeconds: 0,
        };
      } else {
        this.state = {
          ...this.state,
          lockedUntil,
          remainingLockSeconds: remaining,
        };
      }
      this.notify();
    };
    tick();
    this.lockoutInterval = setInterval(tick, 1000);
  }

  private clearLocalSession(reason: ChildTrackingLockReason, message: string | null = null): void {
    this.clearIdleTimer();
    this.token = null;
    this.lastActivityPingAt = 0;
    this.state = {
      ...this.state,
      loaded: true,
      authorized: false,
      idleExpiresAt: null,
      lockReason: reason,
      error: message,
    };
    this.notify();
  }

  public async refreshStatus(): Promise<ChildTrackingAccessState> {
    if (typeof fetch !== 'function') {
      this.state = { ...this.state, loaded: true };
      this.notify();
      return this.getState();
    }

    try {
      const headers = AuthClient.getInstance().getAuthHeaders();
      if (this.token) {
        headers['X-M2-Tracking-Access-Token'] = this.token;
      }
      const resp = await fetch('/api/tracking/access/status', {
        method: 'GET',
        headers,
        credentials: 'include',
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.success) {
        const isAuth = Boolean(data.authorized && this.token);
        if (isAuth && typeof data.idleExpiresAt === 'number') {
          this.state = {
            loaded: true,
            authorized: true,
            idleExpiresAt: data.idleExpiresAt,
            lockedUntil: null,
            remainingLockSeconds: 0,
            lockReason: null,
            error: null,
          };
          this.scheduleIdleAutoLock(data.idleExpiresAt);
          this.notify();
        } else {
          const hadToken = Boolean(this.token);
          this.token = null;
          this.clearIdleTimer();
          this.state = {
            ...this.state,
            loaded: true,
            authorized: false,
            idleExpiresAt: null,
            lockReason: hadToken ? 'expired' : this.state.lockReason,
            error: hadToken ? data.reason || 'Session expired. Enter password to unlock.' : this.state.error,
          };
          if (typeof data.lockedUntil === 'number' && data.lockedUntil > Date.now()) {
            this.startLockoutCountdown(data.lockedUntil);
          } else {
            this.clearLockoutInterval();
            this.state.lockedUntil = null;
            this.state.remainingLockSeconds = 0;
            this.notify();
          }
        }
      } else {
        this.state = { ...this.state, loaded: true };
        this.notify();
      }
    } catch {
      this.state = { ...this.state, loaded: true };
      this.notify();
    }

    return this.getState();
  }

  public async unlock(password: string): Promise<{ success: boolean; error?: string }> {
    if (typeof fetch !== 'function') {
      return { success: false, error: 'Verification service is unavailable.' };
    }
    const clean = typeof password === 'string' ? password : '';
    if (!clean.trim()) {
      return { success: false, error: 'Enter the access password.' };
    }

    try {
      const resp = await fetch('/api/tracking/access/unlock', {
        method: 'POST',
        headers: AuthClient.getInstance().getAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'include',
        body: JSON.stringify({ password: clean }),
      });
      const data = await resp.json().catch(() => null);

      if (!resp.ok || !data?.success || !data?.token) {
        const message = data?.error || 'Incorrect password. Please try again.';
        this.state = {
          ...this.state,
          loaded: true,
          authorized: false,
          idleExpiresAt: null,
          error: message,
        };
        if (typeof data?.lockedUntil === 'number' && data.lockedUntil > Date.now()) {
          this.startLockoutCountdown(data.lockedUntil);
        } else {
          this.notify();
        }
        return { success: false, error: message };
      }

      this.clearLockoutInterval();
      this.token = String(data.token);
      const idleExpiresAt =
        typeof data.idleExpiresAt === 'number'
          ? data.idleExpiresAt
          : Date.now() + CHILD_TRACKING_IDLE_TIMEOUT_MS;
      this.lastActivityPingAt = Date.now();
      this.state = {
        loaded: true,
        authorized: true,
        idleExpiresAt,
        lockedUntil: null,
        remainingLockSeconds: 0,
        lockReason: null,
        error: null,
      };
      this.scheduleIdleAutoLock(idleExpiresAt);
      this.notify();
      return { success: true };
    } catch {
      return { success: false, error: 'Unable to verify password right now. Please try again.' };
    }
  }

  public recordActivity(): void {
    if (!this.isAuthorized() || !this.token) return;
    const now = Date.now();
    const nextIdleExpiresAt = now + CHILD_TRACKING_IDLE_TIMEOUT_MS;
    this.state = {
      ...this.state,
      idleExpiresAt: nextIdleExpiresAt,
    };
    this.scheduleIdleAutoLock(nextIdleExpiresAt);

    if (now - this.lastActivityPingAt >= ACTIVITY_PING_THROTTLE_MS && typeof fetch === 'function') {
      this.lastActivityPingAt = now;
      const activeToken = this.token;
      void fetch('/api/tracking/access/activity', {
        method: 'POST',
        headers: AuthClient.getInstance().getAuthHeaders({
          'X-M2-Tracking-Access-Token': activeToken,
        }),
        credentials: 'include',
      })
        .then(async (resp) => {
          if (this.token !== activeToken) return;
          if (!resp.ok) {
            const data = await resp.json().catch(() => null);
            this.clearLocalSession(
              'inactivity',
              data?.error || 'Locked after 5 minutes of inactivity. Enter password to unlock.'
            );
            return;
          }
          const data = await resp.json().catch(() => null);
          if (typeof data?.idleExpiresAt === 'number' && this.token === activeToken) {
            this.state = { ...this.state, idleExpiresAt: data.idleExpiresAt };
            this.scheduleIdleAutoLock(data.idleExpiresAt);
          }
        })
        .catch(() => {
          // Local 5-minute timer remains enforced even if network ping fails briefly
        });
    }
  }

  public async lock(
    reason: ChildTrackingLockReason = 'manual',
    message: string | null = null
  ): Promise<void> {
    const tokenToRevoke = this.token;
    this.clearLocalSession(reason, message);

    if (tokenToRevoke && typeof fetch === 'function') {
      try {
        await fetch('/api/tracking/access/lock', {
          method: 'POST',
          headers: AuthClient.getInstance().getAuthHeaders({
            'X-M2-Tracking-Access-Token': tokenToRevoke,
          }),
          credentials: 'include',
        });
      } catch {
        // Local session is already cleared immediately
      }
    }
  }

  public handleUnauthorizedResponse(message?: string): void {
    this.clearLocalSession(
      'expired',
      message || 'Session locked or expired. Enter password to unlock.'
    );
  }
}
