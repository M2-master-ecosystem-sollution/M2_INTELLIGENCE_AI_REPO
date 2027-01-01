/**
 * M2 Child Tracking — Independent Server-Side Protected Module Access Gate
 *
 * Enforces password-protected access to the M2 Child Tracking management UI,
 * configuration, diagnostics, discovery, and export history without interfering
 * with independent background tracking, heartbeat, registration, or telemetry APIs.
 *
 * Security properties:
 * - Never stores or logs the plaintext password anywhere in source, disk, or responses.
 * - Verifies password using salted scrypt-v1 + constant-time comparison (or optional
 *   process.env.M2_CHILD_TRACKING_ACCESS_PASSWORD override).
 * - Issues HMAC-SHA256 signed session tokens scoped strictly to 'child_tracking'.
 * - Enforces a strict 5-minute sliding inactivity timeout on the server (status polls
 *   never extend the session; only explicit activity pings or protected console calls do).
 * - Enforces per-IP rate limiting and a 5-minute temporary lockout after 5 failed attempts.
 */

import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';

export const CHILD_TRACKING_INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const CHILD_TRACKING_MAX_SESSION_MS = 60 * 60 * 1000; // 1 hour hard cap
export const CHILD_TRACKING_MAX_FAILED_ATTEMPTS = 5;
export const CHILD_TRACKING_LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes

// Ephemeral in-memory fallback signing key (never hardcoded or written to disk)
const EPHEMERAL_ACCESS_SECRET = crypto.randomBytes(32);

function getAccessSigningSecret(): Buffer {
  const configured = process.env.M2_SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(`m2-ct-access::${configured}`).digest();
  }
  return EPHEMERAL_ACCESS_SECRET;
}

interface StoredAccessVault {
  algorithm: 'scrypt-v1';
  salt: string;
  hash: string;
}

// Salted scrypt-v1 digest for the authorized M2 Child Tracking module password
const DEFAULT_ACCESS_VAULT: StoredAccessVault = {
  algorithm: 'scrypt-v1',
  salt: 'f2be6794eeb38da2f4b95384ff32ca81',
  hash: '9355d77c164ed12d91c42b5ab15ae51812cdf7a277fb0bd1cb66a1902ccf122ab598628b3dfaef076ec5a7ac4760b322ac622ff3a107b7ef3a6c89b863514d8b',
};

interface AccessSessionClaims {
  jti: string;
  scope: 'child_tracking';
  iat: number;
  maxExp: number;
}

interface ActiveSessionState {
  lastActivityAt: number;
  maxExp: number;
}

interface FailedAttemptRecord {
  count: number;
  lockedUntil: number;
}

export interface AccessAuditEntry {
  id: string;
  timestamp: number;
  action: 'UNLOCK_SUCCESS' | 'UNLOCK_DENIED' | 'LOCKED_OUT' | 'MANUAL_LOCK' | 'IDLE_EXPIRED';
  outcome: 'success' | 'denied';
}

const activeSessions = new Map<string, ActiveSessionState>();
const revokedTokenJtis = new Map<string, number>();
const failedAttemptsByIp = new Map<string, FailedAttemptRecord>();
const accessAuditLog: AccessAuditEntry[] = [];

function recordAudit(action: AccessAuditEntry['action'], outcome: AccessAuditEntry['outcome']): void {
  accessAuditLog.unshift({
    id: `ctaud_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: Date.now(),
    action,
    outcome,
  });
  if (accessAuditLog.length > 50) {
    accessAuditLog.length = 50;
  }
}

function pruneExpiredState(now: number): void {
  for (const [jti, state] of activeSessions.entries()) {
    if (now >= state.maxExp || now - state.lastActivityAt >= CHILD_TRACKING_INACTIVITY_TIMEOUT_MS) {
      activeSessions.delete(jti);
      revokedTokenJtis.set(jti, state.maxExp);
    }
  }
  for (const [jti, exp] of revokedTokenJtis.entries()) {
    if (exp <= now) {
      revokedTokenJtis.delete(jti);
    }
  }
  for (const [ip, rec] of failedAttemptsByIp.entries()) {
    if (rec.lockedUntil > 0 && rec.lockedUntil <= now && rec.count === 0) {
      failedAttemptsByIp.delete(ip);
    }
  }
}

function verifyPasswordConstantTime(candidate: string): boolean {
  if (typeof candidate !== 'string') return false;
  const clean = candidate.trim();
  if (clean.length === 0 || clean.length > 128) return false;

  const envOverride = process.env.M2_CHILD_TRACKING_ACCESS_PASSWORD?.trim();
  if (envOverride && envOverride.length > 0) {
    const envHash = crypto.createHash('sha256').update(envOverride).digest();
    const candHash = crypto.createHash('sha256').update(clean).digest();
    return crypto.timingSafeEqual(envHash, candHash);
  }

  try {
    const derived = crypto.scryptSync(clean, DEFAULT_ACCESS_VAULT.salt, 64);
    const stored = Buffer.from(DEFAULT_ACCESS_VAULT.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function signAccessToken(now: number): {
  token: string;
  idleExpiresAt: number;
  maxExpiresAt: number;
} {
  const jti = `m2cta_${crypto.randomBytes(14).toString('hex')}`;
  const maxExp = now + CHILD_TRACKING_MAX_SESSION_MS;
  const claims: AccessSessionClaims = {
    jti,
    scope: 'child_tracking',
    iat: now,
    maxExp,
  };
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'M2-CT-ACCESS' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAccessSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  activeSessions.set(jti, { lastActivityAt: now, maxExp });
  return {
    token: `${headerB64}.${payloadB64}.${sig}`,
    idleExpiresAt: Math.min(maxExp, now + CHILD_TRACKING_INACTIVITY_TIMEOUT_MS),
    maxExpiresAt: maxExp,
  };
}

export function extractChildTrackingAccessToken(req: Request): string | null {
  const header = req.headers['x-m2-tracking-access-token'];
  if (typeof header === 'string' && header.trim().length > 0) {
    return header.trim();
  }
  return null;
}

function getClientIpKey(req: Request): string {
  const xff =
    typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : '';
  return xff || req.ip || 'unknown';
}

export function verifyChildTrackingAccessToken(
  rawToken: string | null | undefined,
  options: { touchActivity?: boolean; now?: number } = {}
): {
  valid: boolean;
  claims?: AccessSessionClaims;
  idleExpiresAt?: number;
  remainingIdleMs?: number;
  reason?: string;
} {
  const now = options.now ?? Date.now();
  pruneExpiredState(now);

  if (!rawToken || typeof rawToken !== 'string') {
    return { valid: false, reason: 'Protected module access verification required.' };
  }

  const parts = rawToken.trim().split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Invalid protected module session.' };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getAccessSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'Invalid protected module session.' };
  }

  let claims: AccessSessionClaims;
  try {
    claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as AccessSessionClaims;
  } catch {
    return { valid: false, reason: 'Invalid protected module session.' };
  }

  if (claims.scope !== 'child_tracking' || !claims.jti || !claims.maxExp) {
    return { valid: false, reason: 'Invalid protected module session.' };
  }

  if (revokedTokenJtis.has(claims.jti)) {
    return { valid: false, reason: 'Module is locked. Enter password to unlock.' };
  }

  if (now >= claims.maxExp) {
    activeSessions.delete(claims.jti);
    revokedTokenJtis.set(claims.jti, now + 60_000);
    return { valid: false, reason: 'Session expired. Enter password to unlock.' };
  }

  const sessionState = activeSessions.get(claims.jti);
  if (!sessionState) {
    return { valid: false, reason: 'Session expired or module is locked. Enter password to unlock.' };
  }

  if (now - sessionState.lastActivityAt >= CHILD_TRACKING_INACTIVITY_TIMEOUT_MS) {
    activeSessions.delete(claims.jti);
    revokedTokenJtis.set(claims.jti, sessionState.maxExp);
    recordAudit('IDLE_EXPIRED', 'denied');
    return { valid: false, reason: 'Locked after 5 minutes of inactivity. Enter password to unlock.' };
  }

  if (options.touchActivity) {
    sessionState.lastActivityAt = now;
  }

  const idleExpiresAt = Math.min(
    sessionState.maxExp,
    sessionState.lastActivityAt + CHILD_TRACKING_INACTIVITY_TIMEOUT_MS
  );
  return {
    valid: true,
    claims,
    idleExpiresAt,
    remainingIdleMs: Math.max(0, idleExpiresAt - now),
  };
}

/**
 * Middleware protecting UI console endpoints (discovery & export history)
 * while leaving all background tracking, heartbeat, registration, and location APIs untouched.
 */
export function createChildTrackingAccessMiddleware(options?: {
  nowProvider?: () => number;
}): (req: Request, res: Response, next: NextFunction) => void {
  const getNow = options?.nowProvider ?? (() => Date.now());
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractChildTrackingAccessToken(req);
    const check = verifyChildTrackingAccessToken(token, { touchActivity: true, now: getNow() });
    if (!check.valid) {
      res.status(401).json({
        success: false,
        code: 'TRACKING_ACCESS_REQUIRED',
        error: check.reason || 'M2 Child Tracking is locked. Enter password to unlock.',
      });
      return;
    }
    next();
  };
}

export const requireChildTrackingAccess = createChildTrackingAccessMiddleware();

export function createChildTrackingAccessRouter(options?: {
  nowProvider?: () => number;
}): express.Router {
  const router = express.Router();
  const getNow = options?.nowProvider ?? (() => Date.now());

  router.get('/status', (req, res) => {
    const now = getNow();
    pruneExpiredState(now);
    const token = extractChildTrackingAccessToken(req);
    const check = verifyChildTrackingAccessToken(token, { touchActivity: false, now });
    const ipKey = getClientIpKey(req);
    const attemptState = failedAttemptsByIp.get(ipKey);
    const lockedUntil =
      attemptState && attemptState.lockedUntil > now ? attemptState.lockedUntil : null;

    return res.json({
      success: true,
      configured: true,
      authorized: check.valid,
      inactivityTimeoutMs: CHILD_TRACKING_INACTIVITY_TIMEOUT_MS,
      idleExpiresAt: check.valid ? check.idleExpiresAt ?? null : null,
      remainingIdleMs: check.valid ? check.remainingIdleMs ?? 0 : 0,
      lockedUntil,
      remainingLockSeconds: lockedUntil ? Math.ceil((lockedUntil - now) / 1000) : 0,
      reason: check.valid ? null : token ? check.reason ?? null : null,
    });
  });

  router.post('/unlock', (req, res) => {
    const now = getNow();
    pruneExpiredState(now);
    const ipKey = getClientIpKey(req);
    const record = failedAttemptsByIp.get(ipKey) || { count: 0, lockedUntil: 0 };

    if (record.lockedUntil > now) {
      const waitSeconds = Math.ceil((record.lockedUntil - now) / 1000);
      return res.status(429).json({
        success: false,
        code: 'TRACKING_ACCESS_LOCKED_OUT',
        error: `Too many incorrect attempts. Try again in ${waitSeconds}s.`,
        lockedUntil: record.lockedUntil,
        remainingLockSeconds: waitSeconds,
      });
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyPasswordConstantTime(password)) {
      record.count += 1;
      if (record.count >= CHILD_TRACKING_MAX_FAILED_ATTEMPTS) {
        record.lockedUntil = now + CHILD_TRACKING_LOCKOUT_DURATION_MS;
        record.count = 0;
        failedAttemptsByIp.set(ipKey, record);
        recordAudit('LOCKED_OUT', 'denied');
        return res.status(429).json({
          success: false,
          code: 'TRACKING_ACCESS_LOCKED_OUT',
          error: 'Too many incorrect attempts. Access temporarily locked for 5 minutes.',
          lockedUntil: record.lockedUntil,
          remainingLockSeconds: Math.ceil(CHILD_TRACKING_LOCKOUT_DURATION_MS / 1000),
        });
      }
      failedAttemptsByIp.set(ipKey, record);
      recordAudit('UNLOCK_DENIED', 'denied');
      const remaining = CHILD_TRACKING_MAX_FAILED_ATTEMPTS - record.count;
      return res.status(401).json({
        success: false,
        code: 'INVALID_TRACKING_PASSWORD',
        error: `Incorrect password. Please try again. (${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.)`,
        remainingAttempts: remaining,
      });
    }

    failedAttemptsByIp.delete(ipKey);
    const session = signAccessToken(now);
    recordAudit('UNLOCK_SUCCESS', 'success');

    return res.json({
      success: true,
      authorized: true,
      token: session.token,
      inactivityTimeoutMs: CHILD_TRACKING_INACTIVITY_TIMEOUT_MS,
      idleExpiresAt: session.idleExpiresAt,
      maxExpiresAt: session.maxExpiresAt,
    });
  });

  router.post('/activity', (req, res) => {
    const now = getNow();
    const token = extractChildTrackingAccessToken(req);
    const check = verifyChildTrackingAccessToken(token, { touchActivity: true, now });
    if (!check.valid) {
      return res.status(401).json({
        success: false,
        code: 'TRACKING_ACCESS_REQUIRED',
        authorized: false,
        error: check.reason || 'Session locked. Enter password to unlock.',
      });
    }
    return res.json({
      success: true,
      authorized: true,
      inactivityTimeoutMs: CHILD_TRACKING_INACTIVITY_TIMEOUT_MS,
      idleExpiresAt: check.idleExpiresAt ?? null,
      remainingIdleMs: check.remainingIdleMs ?? 0,
    });
  });

  router.post('/lock', (req, res) => {
    const token = extractChildTrackingAccessToken(req);
    const check = verifyChildTrackingAccessToken(token, { touchActivity: false, now: getNow() });
    if (check.valid && check.claims) {
      activeSessions.delete(check.claims.jti);
      revokedTokenJtis.set(check.claims.jti, check.claims.maxExp);
      recordAudit('MANUAL_LOCK', 'success');
    }
    return res.json({ success: true, authorized: false });
  });

  return router;
}

/**
 * Helper used strictly by automated tests to reset in-memory lockout/session state.
 */
export function resetChildTrackingAccessStateForTests(): void {
  activeSessions.clear();
  revokedTokenJtis.clear();
  failedAttemptsByIp.clear();
  accessAuditLog.length = 0;
}
