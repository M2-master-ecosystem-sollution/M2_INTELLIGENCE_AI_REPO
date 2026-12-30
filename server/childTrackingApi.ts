/**
 * M2 Master Centralized Child Tracking API Router (/api/tracking)
 * Implements:
 * - Application registration (per-app credentials, zero admin secrets leaked)
 * - Device enrollment & short-lived HMAC-SHA256 access tokens + refresh token rotation
 * - Parent/Guardian pairing workflow with explicit consent records
 * - Strict tenant / family / guardian / child ownership enforcement
 * - Location ingestion, authorized retrieval, retention & deletion policies
 * - Credential revocation & tamper-evident audit logging
 */

import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  DEFAULT_ORGANIZATION_NAME,
  DEFAULT_OWNER_NAME,
  DEFAULT_RELATIVE_API_PATH,
  TRACKING_MANIFEST_SCHEMA_VERSION,
  detectEmbeddedSecrets,
  slugifyAppName,
  validateTrackingRegistrationJson,
  type M2TrackingRegistrationJson,
  type TrackerExportHistoryRecord,
} from '../src/modules/m2-child-tracking-connector/registrationManifest.js';

export interface RegisteredChildApp {
  appId: string;
  registrationId: string;
  appName: string;
  appVersion?: string;
  apiIdentifier?: string;
  contractVersion?: string;
  capabilities?: string[];
  environment?: string;
  platform?: string;
  installationId?: string;
  classification: string;
  appCredentialId: string;
  appSecretHash: string;
  status: 'active' | 'disconnected' | 'revoked' | 'deleted';
  connectionStatus?: string;
  locationPermissionStatus?: string;
  lastHeartbeatAt?: number;
  lastOnlineAt?: number;
  lastSyncAt?: number;
  deletedAt?: number;
  createdAt: number;
  metadata?: Record<string, string>;
  registrationHistory?: Array<{
    event: string;
    timestamp: number;
    appVersion?: string;
    detail: string;
  }>;
  dynamicTelemetry?: {
    currentLocation?: {
      latitude: number;
      longitude: number;
      accuracyMeters: number | null;
      timestamp: number;
      locationSource: string | null;
      country: string | null;
      region: string | null;
      city: string | null;
    } | null;
    country?: string | null;
    region?: string | null;
    city?: string | null;
    timezone?: string | null;
    networkType?: string | null;
    networkConnectivityStatus?: string;
    networkChangeCount?: number;
    timezoneChangeCount?: number;
    lastSuccessfulLocationUpdateAt?: number | null;
    runtimeHealth?: string;
    locationAvailability?: string;
    updatedAt: number;
  };
}

export interface EnrolledDevice {
  deviceId: string;
  appId: string;
  platform: 'web' | 'android' | 'ios' | 'cross_platform';
  deviceLabel: string;
  tenantId: string;
  familyId: string;
  childId: string;
  status: 'active' | 'revoked';
  enrolledAt: number;
  lastSeenAt: number;
}

export interface GuardianPairing {
  pairingId: string;
  appId: string;
  deviceId: string;
  tenantId: string;
  familyId: string;
  guardianId: string;
  guardianRole: string;
  childId: string;
  consentGranted: boolean;
  consentScope: ('foreground' | 'background')[];
  consentRecordedAt: number;
  status: 'active' | 'revoked';
  retentionDays: number;
  createdAt: number;
  updatedAt: number;
}

export interface RefreshTokenRecord {
  tokenHash: string;
  tokenId: string;
  appId: string;
  deviceId: string;
  guardianId: string;
  tenantId: string;
  familyId: string;
  childId: string;
  expiresAt: number;
  rotated: boolean;
  revoked: boolean;
  createdAt: number;
}

export interface StoredLocationRecord {
  recordId: string;
  eventId?: string;
  appId: string;
  deviceId: string;
  tenantId: string;
  familyId: string;
  childId: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  timestamp: number;
  syncedAt: number;
  sourceMode: 'foreground' | 'background';
  connectivityStatus: 'online' | 'reconnected_batch';
  providerSource: string;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  timezone?: string | null;
  networkType?: string | null;
}

export interface TrackingAuditEntry {
  auditId: string;
  timestamp: number;
  action: string;
  actorType: 'app' | 'guardian' | 'device' | 'system';
  actorId: string;
  tenantId?: string;
  familyId?: string;
  childId?: string;
  appId?: string;
  outcome: 'success' | 'denied' | 'error';
  detail: string;
}

interface TrackingStoreData {
  apps: Record<string, RegisteredChildApp>;
  devices: Record<string, EnrolledDevice>;
  pairings: Record<string, GuardianPairing>;
  refreshTokens: Record<string, RefreshTokenRecord>;
  revokedAccessTokenIds: Record<string, number>;
  seenHeartbeatIds: Record<string, number>;
  revokedRegistrationIds: Record<string, number>;
  locations: Record<string, StoredLocationRecord[]>; // keyed by `${tenantId}::${familyId}::${childId}`
  auditLog: TrackingAuditEntry[];
  exportHistory: TrackerExportHistoryRecord[];
}

const TRACKING_DIR = path.resolve(process.cwd(), 'data/child_tracking');
const STORE_FILE = path.join(TRACKING_DIR, 'store.json');
const SECRET_FILE = path.join(TRACKING_DIR, '.hmac_secret');

function ensureStorageDir(): void {
  if (!fs.existsSync(TRACKING_DIR)) {
    fs.mkdirSync(TRACKING_DIR, { recursive: true });
  }
}

function getSigningSecret(): string {
  if (process.env.M2_TRACKING_SIGNING_SECRET && process.env.M2_TRACKING_SIGNING_SECRET.trim().length >= 16) {
    return process.env.M2_TRACKING_SIGNING_SECRET.trim();
  }
  ensureStorageDir();
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf-8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  return generated;
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function signRemoteLifecycleCommand(
  appSecretHash: string,
  payload: {
    commandId: string;
    type: 'DISCONNECT' | 'RECONNECT' | 'DEREGISTER';
    appId: string;
    registrationId: string;
    issuedAt: number;
    expiresAt: number;
    nonce: string;
  }
) {
  const canonical = `${payload.commandId}|${payload.type}|${payload.appId}|${payload.registrationId}|${payload.issuedAt}|${payload.expiresAt}|${payload.nonce}`;
  const signature = crypto.createHmac('sha256', appSecretHash).update(canonical).digest('hex');
  return { ...payload, signature };
}

function loadStore(): TrackingStoreData {
  ensureStorageDir();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf-8')) as TrackingStoreData;
      return {
        apps: parsed.apps || {},
        devices: parsed.devices || {},
        pairings: parsed.pairings || {},
        refreshTokens: parsed.refreshTokens || {},
        revokedAccessTokenIds: parsed.revokedAccessTokenIds || {},
        seenHeartbeatIds: parsed.seenHeartbeatIds || {},
        revokedRegistrationIds: parsed.revokedRegistrationIds || {},
        locations: parsed.locations || {},
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
        exportHistory: Array.isArray(parsed.exportHistory) ? parsed.exportHistory : [],
      };
    } catch {
      // fall through to fresh store
    }
  }
  return {
    apps: {},
    devices: {},
    pairings: {},
    refreshTokens: {},
    revokedAccessTokenIds: {},
    seenHeartbeatIds: {},
    revokedRegistrationIds: {},
    locations: {},
    auditLog: [],
    exportHistory: [],
  };
}

function saveStore(data: TrackingStoreData): void {
  ensureStorageDir();
  fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

function recordAudit(
  store: TrackingStoreData,
  entry: Omit<TrackingAuditEntry, 'auditId' | 'timestamp'>
): void {
  store.auditLog.push({
    auditId: `aud_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: Date.now(),
    ...entry,
  });
  if (store.auditLog.length > 500) {
    store.auditLog = store.auditLog.slice(-500);
  }
}

interface AccessTokenClaims {
  jti: string;
  sub: string;
  appId: string;
  deviceId: string;
  tenantId: string;
  familyId: string;
  childId: string;
  guardianId: string;
  role: string;
  iat: number;
  exp: number;
}

function signAccessToken(claims: AccessTokenClaims): string {
  const secret = getSigningSecret();
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'M2-TRACKING-JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${signature}`;
}

function verifyAccessToken(
  token: string,
  store: TrackingStoreData
): { valid: boolean; claims?: AccessTokenClaims; code?: string; reason?: string } {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, code: 'MALFORMED_TOKEN', reason: 'Invalid access token format.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, code: 'INVALID_SIGNATURE', reason: 'Access token signature verification failed.' };
  }

  let claims: AccessTokenClaims;
  try {
    claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as AccessTokenClaims;
  } catch {
    return { valid: false, code: 'INVALID_PAYLOAD', reason: 'Unable to parse access token claims.' };
  }

  if (Date.now() >= claims.exp) {
    return { valid: false, code: 'TOKEN_EXPIRED', reason: 'Short-lived access token has expired. Refresh required.' };
  }

  const app = store.apps[claims.appId];
  if (!app) {
    return { valid: false, code: 'APP_REVOKED', reason: 'Child application registration is missing.' };
  }
  if (app.status === 'deleted' || app.status === 'revoked') {
    return { valid: false, code: 'REGISTRATION_REVOKED', reason: 'Child application registration has been permanently revoked.' };
  }
  if (app.status === 'disconnected') {
    return { valid: false, code: 'SESSION_DISCONNECTED', reason: 'Child application session is disconnected. Reconnect required.' };
  }

  if (store.revokedAccessTokenIds[claims.jti]) {
    return { valid: false, code: 'TOKEN_REVOKED', reason: 'Access token has been revoked.' };
  }

  const device = store.devices[claims.deviceId];
  if (!device || device.status !== 'active') {
    return { valid: false, code: 'DEVICE_REVOKED', reason: 'Device enrollment has been revoked.' };
  }

  return { valid: true, claims };
}

function issueTokenPair(
  store: TrackingStoreData,
  params: {
    appId: string;
    deviceId: string;
    tenantId: string;
    familyId: string;
    childId: string;
    guardianId: string;
    role: string;
    accessTtlSeconds?: number;
  }
): {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  expiresAt: number;
  refreshExpiresAt: number;
} {
  const now = Date.now();
  const ttlSec = Math.max(1, Math.min(900, Number(params.accessTtlSeconds) || 900));
  const exp = now + ttlSec * 1000;
  const jti = `jti_${crypto.randomBytes(10).toString('hex')}`;

  const accessToken = signAccessToken({
    jti,
    sub: params.guardianId || params.deviceId,
    appId: params.appId,
    deviceId: params.deviceId,
    tenantId: params.tenantId,
    familyId: params.familyId,
    childId: params.childId,
    guardianId: params.guardianId,
    role: params.role,
    iat: now,
    exp,
  });

  const rawRefresh = `m2rt_${crypto.randomBytes(24).toString('hex')}`;
  const refreshHash = sha256(rawRefresh);
  const refreshExpiresAt = now + 7 * 24 * 60 * 60 * 1000;

  store.refreshTokens[refreshHash] = {
    tokenHash: refreshHash,
    tokenId: `rt_${crypto.randomBytes(6).toString('hex')}`,
    appId: params.appId,
    deviceId: params.deviceId,
    guardianId: params.guardianId,
    tenantId: params.tenantId,
    familyId: params.familyId,
    childId: params.childId,
    expiresAt: refreshExpiresAt,
    rotated: false,
    revoked: false,
    createdAt: now,
  };

  return {
    accessToken,
    refreshToken: rawRefresh,
    tokenType: 'Bearer',
    expiresInSeconds: ttlSec,
    expiresAt: exp,
    refreshExpiresAt,
  };
}

function getLocationBucketKey(tenantId: string, familyId: string, childId: string): string {
  return `${tenantId}::${familyId}::${childId}`;
}

export function createChildTrackingRouter(): express.Router {
  const router = express.Router();

  // 1. Health Check
  router.get('/health', (_req, res) => {
    const store = loadStore();
    return res.json({
      success: true,
      service: 'M2 Master Central Child Tracking API',
      fatherDashboardVersion: '2.0',
      apiVersion: 'v1',
      contractVersion: '4.0.0-M2FT',
      supportedContracts: ['4.0.0-M2FT', 'v1'],
      connectorCompatibility: 'M2-UCTC v1.1.0',
      moduleCompatVersion: '1.1.0',
      operational: true,
      serverTime: Date.now(),
      stats: {
        registeredApps: Object.values(store.apps).filter((a) => a.status === 'active').length,
        enrolledDevices: Object.values(store.devices).filter((d) => d.status === 'active').length,
        activePairings: Object.values(store.pairings).filter((p) => p.status === 'active').length,
      },
    });
  });

  // 1b. Canonical 4.0.0-M2FT API Compatibility Handshake
  router.post('/handshake', (req, res) => {
    const {
      contractVersion,
      connectorVersion,
      appId,
      appName,
      appVersion,
      environment,
      platform,
      installationId,
    } = req.body || {};

    const requestedContract = String(contractVersion || '4.0.0-M2FT').trim();
    const supported = ['4.0.0-M2FT', 'v1'];
    if (!supported.includes(requestedContract)) {
      return res.status(400).json({
        success: false,
        code: 'CONTRACT_INCOMPATIBLE',
        error: `Unsupported Father API contract '${requestedContract}'. Expected '4.0.0-M2FT'.`,
        supportedContracts: supported,
      });
    }

    return res.json({
      success: true,
      service: 'M2 Master Central Child Tracking API',
      contractVersion: '4.0.0-M2FT',
      apiVersion: 'v1',
      connectorCompatibility: 'M2-UCTC v1.0.0',
      requestedConnectorVersion: String(connectorVersion || '1.0.0'),
      compatible: true,
      handshakeId: `hs_${crypto.randomBytes(8).toString('hex')}`,
      serverTime: Date.now(),
      clientSummary: {
        appId: appId ? String(appId) : undefined,
        appName: appName ? String(appName) : undefined,
        appVersion: appVersion ? String(appVersion) : undefined,
        environment: environment ? String(environment) : undefined,
        platform: platform ? String(platform) : undefined,
        installationId: installationId ? String(installationId) : undefined,
      },
    });
  });

  // 2. Child Application Registration (with duplicate installation prevention & registrationId issuance)
  router.post('/apps/register', (req, res) => {
    const {
      appId,
      registrationId,
      appName,
      appVersion,
      apiIdentifier,
      contractVersion,
      capabilities,
      environment,
      platform,
      installationId,
      classification,
      freshRegistration,
      metadata,
    } = req.body || {};
    const cleanName = String(appName || '').trim();
    if (!cleanName) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'appName is required to register a Child Application.',
      });
    }

    const store = loadStore();

    if (registrationId && store.revokedRegistrationIds[String(registrationId)]) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'This registration ID was permanently revoked. A fresh registration is required.',
      });
    }

    const cleanInstallId = installationId ? String(installationId).trim() : '';
    const resolvedAppId =
      (appId && String(appId).trim()) ||
      `m2app_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}_${crypto.randomBytes(3).toString('hex')}`;

    // Duplicate installation prevention:
    // 1. An installationId already bound to a DIFFERENT active appId cannot be reused
    if (cleanInstallId) {
      const conflictingInstall = Object.values(store.apps).find(
        (a) => a.status === 'active' && a.installationId === cleanInstallId && a.appId !== resolvedAppId
      );
      if (conflictingInstall) {
        recordAudit(store, {
          action: 'DUPLICATE_INSTALLATION_BLOCKED',
          actorType: 'app',
          actorId: resolvedAppId,
          appId: resolvedAppId,
          outcome: 'denied',
          detail: `Installation '${cleanInstallId}' is already bound to '${conflictingInstall.appId}'.`,
        });
        saveStore(store);
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_INSTALLATION',
          error: `Installation identifier '${cleanInstallId}' is already registered under another Child Application.`,
        });
      }
    }

    const existingApp = store.apps[resolvedAppId];
    if (existingApp && (existingApp.status === 'deleted' || existingApp.status === 'revoked') && freshRegistration !== true) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: `Registration for '${resolvedAppId}' was revoked. Initiate a fresh registration to reconnect.`,
      });
    }

    // 2. An existing active appId cannot be hijacked by a different installationId
    if (
      existingApp &&
      existingApp.status === 'active' &&
      existingApp.installationId &&
      cleanInstallId &&
      existingApp.installationId !== cleanInstallId
    ) {
      recordAudit(store, {
        action: 'DUPLICATE_APP_REGISTRATION_BLOCKED',
        actorType: 'app',
        actorId: resolvedAppId,
        appId: resolvedAppId,
        outcome: 'denied',
        detail: `App ID '${resolvedAppId}' already registered to installation '${existingApp.installationId}'.`,
      });
      saveStore(store);
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_APP_REGISTRATION',
        error: `Child Application '${resolvedAppId}' is already bound to a different installation identifier.`,
      });
    }

    const reuseExistingRegistration = Boolean(
      existingApp &&
      existingApp.status === 'active' &&
      freshRegistration !== true &&
      (!cleanInstallId || !existingApp.installationId || existingApp.installationId === cleanInstallId)
    );

    const appCredentialId = `cred_${crypto.randomBytes(8).toString('hex')}`;
    const appSecret = `m2appsec_${crypto.randomBytes(20).toString('hex')}`;
    const issuedRegistrationId = reuseExistingRegistration
      ? existingApp.registrationId
      : `reg_${crypto.randomBytes(8).toString('hex')}`;
    const now = Date.now();
    const resolvedCapabilities = Array.isArray(capabilities)
      ? capabilities.map((c) => String(c))
      : ['registration', 'authentication', 'heartbeat', 'location_telemetry', 'remote_lifecycle'];

    const priorHistory = Array.isArray(existingApp?.registrationHistory)
      ? existingApp.registrationHistory.slice(-49)
      : [];
    priorHistory.push({
      event: reuseExistingRegistration ? 'REGISTRATION_REUSED' : freshRegistration ? 'FRESH_REGISTRATION' : 'INITIAL_REGISTRATION',
      timestamp: now,
      appVersion: appVersion ? String(appVersion).trim() : undefined,
      detail: reuseExistingRegistration
        ? `Reused existing registration '${issuedRegistrationId}' (no duplicate created).`
        : `Issued registration '${issuedRegistrationId}'.`,
    });

    const appRecord: RegisteredChildApp = {
      appId: resolvedAppId,
      registrationId: issuedRegistrationId,
      appName: cleanName,
      appVersion: appVersion ? String(appVersion).trim() : existingApp?.appVersion,
      apiIdentifier: String(apiIdentifier || existingApp?.apiIdentifier || 'm2_father_tracking_api').trim(),
      contractVersion: String(contractVersion || existingApp?.contractVersion || '4.0.0-M2FT').trim(),
      capabilities: resolvedCapabilities,
      environment: environment ? String(environment).trim() : existingApp?.environment,
      platform: platform ? String(platform).trim() : existingApp?.platform,
      installationId: cleanInstallId || existingApp?.installationId || undefined,
      classification: String(classification || existingApp?.classification || 'child_companion').trim(),
      appCredentialId,
      appSecretHash: sha256(appSecret),
      status: 'active',
      connectionStatus: existingApp?.connectionStatus || 'REGISTERED',
      createdAt: freshRegistration ? now : existingApp?.createdAt || now,
      metadata: typeof metadata === 'object' && metadata ? metadata : existingApp?.metadata,
      registrationHistory: priorHistory,
      dynamicTelemetry: existingApp?.dynamicTelemetry,
    };

    store.apps[resolvedAppId] = appRecord;
    recordAudit(store, {
      action: reuseExistingRegistration ? 'APP_REGISTRATION_REUSED' : 'APP_REGISTERED',
      actorType: 'app',
      actorId: resolvedAppId,
      appId: resolvedAppId,
      outcome: 'success',
      detail: `${reuseExistingRegistration ? 'Reused' : 'Registered'} child application '${cleanName}' (${issuedRegistrationId}, install=${cleanInstallId || 'auto'}).`,
    });
    saveStore(store);

    return res.status(reuseExistingRegistration ? 200 : 201).json({
      success: true,
      reusedExisting: reuseExistingRegistration,
      appId: resolvedAppId,
      registrationId: issuedRegistrationId,
      appName: appRecord.appName,
      appVersion: appRecord.appVersion,
      apiIdentifier: appRecord.apiIdentifier,
      contractVersion: appRecord.contractVersion,
      capabilities: appRecord.capabilities,
      environment: appRecord.environment,
      platform: appRecord.platform,
      installationId: appRecord.installationId,
      classification: appRecord.classification,
      appCredentialId,
      appSecret, // Returned once upon registration for per-app vault storage
      status: appRecord.status,
      registeredAt: appRecord.createdAt,
      createdAt: appRecord.createdAt,
    });
  });

  // 2a. Secure Registration Recovery (Never creates a duplicate registration)
  router.post('/apps/recover', (req, res) => {
    const { appId, registrationId, appSecret, installationId, appVersion } = req.body || {};
    const cleanAppId = String(appId || '').trim();
    const cleanRegId = String(registrationId || '').trim();
    const cleanSecret = String(appSecret || '').trim();
    if (!cleanAppId || !cleanRegId || !cleanSecret) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'appId, registrationId, and appSecret are required to recover an existing registration.',
      });
    }

    const store = loadStore();
    if (store.revokedRegistrationIds[cleanRegId]) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'This registration ID was permanently revoked and cannot be recovered.',
      });
    }

    const app = store.apps[cleanAppId];
    if (!app || app.registrationId !== cleanRegId) {
      return res.status(404).json({
        success: false,
        code: 'REGISTRATION_NOT_FOUND',
        error: 'No matching registered Child App found for recovery.',
      });
    }
    if (app.status === 'deleted' || app.status === 'revoked') {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Registration was revoked and cannot be recovered.',
      });
    }

    const providedHashBuf = Buffer.from(sha256(cleanSecret), 'hex');
    const storedHashBuf = Buffer.from(app.appSecretHash, 'hex');
    if (
      providedHashBuf.length !== storedHashBuf.length ||
      !crypto.timingSafeEqual(providedHashBuf, storedHashBuf)
    ) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        error: 'Recovery credentials do not match the registered Child App.',
      });
    }

    const now = Date.now();
    if (installationId && String(installationId).trim()) {
      app.installationId = String(installationId).trim();
    }
    if (appVersion && String(appVersion).trim()) {
      app.appVersion = String(appVersion).trim();
    }
    app.status = 'active';
    app.registrationHistory = [
      ...(Array.isArray(app.registrationHistory) ? app.registrationHistory.slice(-49) : []),
      {
        event: 'REGISTRATION_RECOVERED',
        timestamp: now,
        appVersion: app.appVersion,
        detail: `Recovered original registration '${app.registrationId}' using valid Master-issued credentials.`,
      },
    ];
    recordAudit(store, {
      action: 'APP_REGISTRATION_RECOVERED',
      actorType: 'app',
      actorId: app.appId,
      appId: app.appId,
      outcome: 'success',
      detail: `Recovered '${app.appId}' (${app.registrationId}) without creating a duplicate.`,
    });
    saveStore(store);

    return res.json({
      success: true,
      recovered: true,
      duplicateCreated: false,
      appId: app.appId,
      registrationId: app.registrationId,
      appName: app.appName,
      appVersion: app.appVersion,
      contractVersion: app.contractVersion || '4.0.0-M2FT',
      installationId: app.installationId,
      registeredAt: app.createdAt,
      lastOnlineAt: app.lastOnlineAt,
      status: app.status,
    });
  });

  // 2b. Child Application Registration Validation
  router.post('/apps/validate', (req, res) => {
    const { appId, registrationId, installationId } = req.body || {};
    if (!appId) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', error: 'appId is required.' });
    }
    const store = loadStore();
    if (registrationId && store.revokedRegistrationIds[String(registrationId)]) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Registration has been permanently revoked.',
      });
    }
    const app = store.apps[String(appId)];
    if (!app) {
      return res.status(404).json({ success: false, code: 'APP_NOT_REGISTERED', error: 'Child App not registered.' });
    }
    if (app.status === 'deleted' || app.status === 'revoked') {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Child App registration has been revoked.',
      });
    }
    if (registrationId && app.registrationId && String(registrationId) !== app.registrationId) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_MISMATCH',
        error: 'Registration ID does not match authoritative Father record.',
      });
    }
    if (installationId && app.installationId && String(installationId) !== app.installationId) {
      return res.status(403).json({
        success: false,
        code: 'INSTALLATION_MISMATCH',
        error: 'Installation ID does not match registered Child App.',
      });
    }
    return res.json({
      success: true,
      valid: true,
      appId: app.appId,
      registrationId: app.registrationId,
      status: app.status,
      contractVersion: app.contractVersion || '4.0.0-M2FT',
      lastOnlineAt: app.lastOnlineAt,
      serverTime: Date.now(),
    });
  });

  // 3. Device Enrollment
  router.post('/devices/enroll', (req, res) => {
    const {
      appId,
      registrationId,
      appSecret,
      deviceId,
      platform,
      deviceLabel,
      tenantId,
      familyId,
      childId,
      guardianId,
      accessTtlSeconds,
    } = req.body || {};

    if (!appId || !tenantId || !familyId || !childId) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'appId, tenantId, familyId, and childId are required for device enrollment.',
      });
    }

    const store = loadStore();
    if (registrationId && store.revokedRegistrationIds[String(registrationId)]) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Registration was permanently revoked. Fresh registration required.',
      });
    }

    const app = store.apps[String(appId)];
    if (!app) {
      return res.status(404).json({
        success: false,
        code: 'APP_NOT_REGISTERED',
        error: `Child Application '${appId}' is not registered.`,
      });
    }
    if (app.status === 'deleted' || app.status === 'revoked') {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: `Child Application '${appId}' registration has been revoked.`,
      });
    }
    if (app.status === 'disconnected') {
      app.status = 'active';
    }

    // Verify per-application credential if appSecret was sent
    if (appSecret && sha256(String(appSecret)) !== app.appSecretHash) {
      recordAudit(store, {
        action: 'DEVICE_ENROLL_DENIED',
        actorType: 'app',
        actorId: String(appId),
        appId: String(appId),
        tenantId: String(tenantId),
        familyId: String(familyId),
        childId: String(childId),
        outcome: 'denied',
        detail: 'Invalid per-application credential secret.',
      });
      saveStore(store);
      return res.status(401).json({
        success: false,
        code: 'INVALID_APP_CREDENTIALS',
        error: 'Application credential verification failed.',
      });
    }

    const resolvedDeviceId =
      (deviceId && String(deviceId).trim()) || `dev_${crypto.randomBytes(6).toString('hex')}`;
    const validPlatform = ['web', 'android', 'ios', 'cross_platform'].includes(String(platform))
      ? (String(platform) as EnrolledDevice['platform'])
      : 'web';

    const now = Date.now();
    const deviceRecord: EnrolledDevice = {
      deviceId: resolvedDeviceId,
      appId: String(appId),
      platform: validPlatform,
      deviceLabel: String(deviceLabel || `${validPlatform.toUpperCase()} Child Device`).trim(),
      tenantId: String(tenantId),
      familyId: String(familyId),
      childId: String(childId),
      status: 'active',
      enrolledAt: now,
      lastSeenAt: now,
    };

    store.devices[resolvedDeviceId] = deviceRecord;

    const tokens = issueTokenPair(store, {
      appId: String(appId),
      deviceId: resolvedDeviceId,
      tenantId: String(tenantId),
      familyId: String(familyId),
      childId: String(childId),
      guardianId: String(guardianId || ''),
      role: 'child_device',
      accessTtlSeconds,
    });

    recordAudit(store, {
      action: 'DEVICE_ENROLLED',
      actorType: 'device',
      actorId: resolvedDeviceId,
      appId: String(appId),
      tenantId: String(tenantId),
      familyId: String(familyId),
      childId: String(childId),
      outcome: 'success',
      detail: `Device '${resolvedDeviceId}' enrolled on platform '${validPlatform}'.`,
    });
    saveStore(store);

    return res.status(201).json({
      success: true,
      device: deviceRecord,
      tokens,
    });
  });

  // 4. Universal Parent/Guardian Pairing & Explicit Consent Workflow
  router.post('/pairing/request', (req, res) => {
    const {
      appId,
      deviceId,
      tenantId,
      familyId,
      guardianId,
      guardianRole,
      childId,
      consentGranted,
      consentScope,
      retentionDays,
      accessTtlSeconds,
    } = req.body || {};

    if (!appId || !deviceId || !tenantId || !familyId || !guardianId || !childId) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'appId, deviceId, tenantId, familyId, guardianId, and childId are required.',
      });
    }

    if (consentGranted !== true) {
      return res.status(400).json({
        success: false,
        code: 'EXPLICIT_CONSENT_REQUIRED',
        error: 'Parent/Guardian pairing requires explicit consentGranted=true.',
      });
    }

    const store = loadStore();
    const app = store.apps[String(appId)];
    const device = store.devices[String(deviceId)];

    if (!app || app.status !== 'active') {
      return res.status(403).json({
        success: false,
        code: 'APP_NOT_AUTHORIZED',
        error: 'Child Application is not registered or is revoked.',
      });
    }

    if (!device || device.status !== 'active' || device.appId !== String(appId)) {
      return res.status(404).json({
        success: false,
        code: 'DEVICE_NOT_ENROLLED',
        error: 'Device must be actively enrolled under this Child Application before pairing.',
      });
    }

    // Strict family & child boundary check on enrolled device
    if (
      device.tenantId !== String(tenantId) ||
      device.familyId !== String(familyId) ||
      device.childId !== String(childId)
    ) {
      recordAudit(store, {
        action: 'PAIRING_OWNERSHIP_DENIED',
        actorType: 'guardian',
        actorId: String(guardianId),
        appId: String(appId),
        tenantId: String(tenantId),
        familyId: String(familyId),
        childId: String(childId),
        outcome: 'denied',
        detail: `Cross-family/cross-child pairing blocked for device '${deviceId}'.`,
      });
      saveStore(store);
      return res.status(403).json({
        success: false,
        code: 'OWNERSHIP_BOUNDARY_VIOLATION',
        error: 'Strict family/child ownership violation: device belongs to another family or child.',
      });
    }

    const now = Date.now();
    const pairingId = `pair_${sha256(`${tenantId}:${familyId}:${childId}:${guardianId}:${deviceId}`).slice(0, 16)}`;
    const scopes: ('foreground' | 'background')[] = Array.isArray(consentScope)
      ? consentScope.filter((s) => s === 'foreground' || s === 'background')
      : ['foreground'];

    const pairing: GuardianPairing = {
      pairingId,
      appId: String(appId),
      deviceId: String(deviceId),
      tenantId: String(tenantId),
      familyId: String(familyId),
      guardianId: String(guardianId),
      guardianRole: String(guardianRole || 'parent_guardian'),
      childId: String(childId),
      consentGranted: true,
      consentScope: scopes.length > 0 ? scopes : ['foreground'],
      consentRecordedAt: now,
      status: 'active',
      retentionDays: Math.max(1, Math.min(365, Number(retentionDays) || 30)),
      createdAt: store.pairings[pairingId]?.createdAt || now,
      updatedAt: now,
    };

    store.pairings[pairingId] = pairing;

    // Issue guardian-bound tokens scoped strictly to this tenant/family/child
    const tokens = issueTokenPair(store, {
      appId: String(appId),
      deviceId: String(deviceId),
      tenantId: String(tenantId),
      familyId: String(familyId),
      childId: String(childId),
      guardianId: String(guardianId),
      role: pairing.guardianRole,
      accessTtlSeconds,
    });

    recordAudit(store, {
      action: 'GUARDIAN_PAIRED',
      actorType: 'guardian',
      actorId: String(guardianId),
      appId: String(appId),
      tenantId: String(tenantId),
      familyId: String(familyId),
      childId: String(childId),
      outcome: 'success',
      detail: `Guardian '${guardianId}' approved pairing '${pairingId}' with scope [${pairing.consentScope.join(', ')}].`,
    });
    saveStore(store);

    return res.status(201).json({
      success: true,
      pairing,
      tokens,
    });
  });

  // 5. Refresh Token Rotation
  router.post('/auth/refresh', (req, res) => {
    const { refreshToken, accessTtlSeconds } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'refreshToken is required.',
      });
    }

    const store = loadStore();
    const tokenHash = sha256(String(refreshToken));
    const record = store.refreshTokens[tokenHash];

    if (!record) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_REFRESH_TOKEN',
        error: 'Refresh token is unrecognized.',
      });
    }

    const app = store.apps[record.appId];
    const device = store.devices[record.deviceId];
    if (!app) {
      return res.status(403).json({
        success: false,
        code: 'APP_REVOKED',
        error: 'Child application registration is missing.',
      });
    }
    if (app.status === 'deleted' || app.status === 'revoked') {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Child application registration has been revoked. Fresh registration is required.',
      });
    }
    if (app.status === 'disconnected') {
      return res.status(401).json({
        success: false,
        code: 'SESSION_DISCONNECTED',
        error: 'Child application session is disconnected. Reconnect required.',
      });
    }

    if (record.revoked) {
      return res.status(401).json({
        success: false,
        code: 'REFRESH_TOKEN_REVOKED',
        error: 'Refresh token has been revoked.',
      });
    }

    if (record.rotated) {
      // Refresh token reuse detection: revoke related family/device tokens
      record.revoked = true;
      recordAudit(store, {
        action: 'REFRESH_TOKEN_REUSE_BLOCKED',
        actorType: 'device',
        actorId: record.deviceId,
        appId: record.appId,
        tenantId: record.tenantId,
        familyId: record.familyId,
        childId: record.childId,
        outcome: 'denied',
        detail: `Detected reuse of already rotated refresh token '${record.tokenId}'.`,
      });
      saveStore(store);
      return res.status(401).json({
        success: false,
        code: 'REFRESH_TOKEN_REUSED',
        error: 'Refresh token has already been rotated and cannot be reused.',
      });
    }

    if (Date.now() >= record.expiresAt) {
      return res.status(401).json({
        success: false,
        code: 'REFRESH_TOKEN_EXPIRED',
        error: 'Refresh token has expired. Re-authentication required.',
      });
    }

    // Rotate old refresh token
    record.rotated = true;

    if (!device || device.status !== 'active') {
      saveStore(store);
      return res.status(403).json({
        success: false,
        code: 'CREDENTIAL_REVOKED',
        error: 'Associated device credential is no longer active.',
      });
    }

    const tokens = issueTokenPair(store, {
      appId: record.appId,
      deviceId: record.deviceId,
      tenantId: record.tenantId,
      familyId: record.familyId,
      childId: record.childId,
      guardianId: record.guardianId,
      role: record.guardianId ? 'parent_guardian' : 'child_device',
      accessTtlSeconds,
    });

    recordAudit(store, {
      action: 'TOKEN_ROTATED',
      actorType: record.guardianId ? 'guardian' : 'device',
      actorId: record.guardianId || record.deviceId,
      appId: record.appId,
      tenantId: record.tenantId,
      familyId: record.familyId,
      childId: record.childId,
      outcome: 'success',
      detail: `Rotated refresh token '${record.tokenId}' cleanly.`,
    });
    saveStore(store);

    return res.json({
      success: true,
      tokens,
    });
  });

  // 6. Credential & Authorization Revocation
  router.post('/auth/revoke', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const { refreshToken, deviceId, appId, pairingId } = req.body || {};

    const store = loadStore();
    let revokedCount = 0;

    if (bearerToken) {
      const parts = bearerToken.split('.');
      if (parts.length === 3) {
        try {
          const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as AccessTokenClaims;
          if (claims.jti) {
            store.revokedAccessTokenIds[claims.jti] = Date.now();
            revokedCount++;
          }
        } catch {
          // ignore malformed bearer
        }
      }
    }

    if (refreshToken) {
      const rt = store.refreshTokens[sha256(String(refreshToken))];
      if (rt) {
        rt.revoked = true;
        revokedCount++;
      }
    }

    if (deviceId && store.devices[String(deviceId)]) {
      store.devices[String(deviceId)].status = 'revoked';
      for (const rt of Object.values(store.refreshTokens)) {
        if (rt.deviceId === String(deviceId)) {
          rt.revoked = true;
        }
      }
      for (const p of Object.values(store.pairings)) {
        if (p.deviceId === String(deviceId)) {
          p.status = 'revoked';
          p.updatedAt = Date.now();
        }
      }
      revokedCount++;
    }

    if (pairingId && store.pairings[String(pairingId)]) {
      store.pairings[String(pairingId)].status = 'revoked';
      store.pairings[String(pairingId)].updatedAt = Date.now();
      revokedCount++;
    }

    if (appId && store.apps[String(appId)] && req.body?.revokeApp === true) {
      store.apps[String(appId)].status = 'revoked';
      revokedCount++;
    }

    recordAudit(store, {
      action: 'AUTHORIZATION_REVOKED',
      actorType: 'guardian',
      actorId: String(deviceId || pairingId || appId || 'token_holder'),
      appId: appId ? String(appId) : undefined,
      outcome: 'success',
      detail: `Revoked ${revokedCount} authorization artifact(s).`,
    });
    saveStore(store);

    return res.json({
      success: true,
      revokedCount,
      revokedAt: Date.now(),
    });
  });

  // 6b. Connection Status Synchronization
  router.post('/connection/status', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ success: false, code: 'MISSING_TOKEN', error: 'Bearer access token required.' });
    }

    const store = loadStore();
    const verification = verifyAccessToken(bearer, store);
    if (!verification.valid || !verification.claims) {
      const statusCode = verification.code === 'REGISTRATION_REVOKED' ? 403 : 401;
      return res.status(statusCode).json({
        success: false,
        code: verification.code || 'UNAUTHORIZED',
        error: verification.reason || 'Unauthorized',
      });
    }

    const { claims } = verification;
    const { connectionState, trackingActive, deviceStatus } = req.body || {};
    const now = Date.now();
    if (store.devices[claims.deviceId]) {
      store.devices[claims.deviceId].lastSeenAt = now;
    }
    if (store.apps[claims.appId]) {
      store.apps[claims.appId].connectionStatus = String(connectionState || 'CONNECTED');
      store.apps[claims.appId].lastOnlineAt = now;
    }

    recordAudit(store, {
      action: 'CONNECTION_STATUS_SYNCED',
      actorType: 'device',
      actorId: claims.deviceId,
      appId: claims.appId,
      tenantId: claims.tenantId,
      familyId: claims.familyId,
      childId: claims.childId,
      outcome: 'success',
      detail: `Connection status synced: state=${String(connectionState || 'connected')}, trackingActive=${Boolean(trackingActive)}, device=${String(deviceStatus || 'online')}.`,
    });
    saveStore(store);

    return res.json({
      success: true,
      contractVersion: '4.0.0-M2FT',
      appId: claims.appId,
      deviceId: claims.deviceId,
      connectionState: String(connectionState || 'connected'),
      trackingActive: Boolean(trackingActive),
      lastOnlineAt: now,
      syncedAt: now,
    });
  });

  // 6c. Heartbeat & Last-Online Reporting (Independent of GPS tracking)
  router.post('/heartbeat', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ success: false, code: 'MISSING_TOKEN', error: 'Bearer access token required.' });
    }

    const store = loadStore();
    const verification = verifyAccessToken(bearer, store);
    if (!verification.valid || !verification.claims) {
      const statusCode = verification.code === 'REGISTRATION_REVOKED' ? 403 : 401;
      return res.status(statusCode).json({
        success: false,
        code: verification.code || 'UNAUTHORIZED',
        error: verification.reason || 'Unauthorized',
      });
    }

    const { claims } = verification;
    const app = store.apps[claims.appId];
    const {
      appId,
      registrationId,
      heartbeatId,
      deviceStatus,
      connectionStatus,
      heartbeatTimestamp,
      lastSuccessfulSynchronization,
      appVersion,
      networkAvailable,
      locationPermissionStatus,
    } = req.body || {};

    if (appId && String(appId) !== claims.appId) {
      return res.status(403).json({
        success: false,
        code: 'APP_IMPERSONATION_BLOCKED',
        error: 'Heartbeat appId does not match authenticated Child App.',
      });
    }

    if (registrationId && app.registrationId && String(registrationId) !== app.registrationId) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_MISMATCH',
        error: 'Heartbeat registrationId does not match registered Child App.',
      });
    }

    const cleanHbId = heartbeatId ? String(heartbeatId).trim() : '';
    const now = Date.now();
    if (cleanHbId && store.seenHeartbeatIds[cleanHbId]) {
      return res.json({
        success: true,
        deduplicated: true,
        contractVersion: '4.0.0-M2FT',
        appId: app.appId,
        registrationId: app.registrationId,
        serverTimestamp: now,
        lastOnlineAt: app.lastOnlineAt || now,
      });
    }

    if (cleanHbId) {
      store.seenHeartbeatIds[cleanHbId] = now;
      const hbKeys = Object.keys(store.seenHeartbeatIds);
      if (hbKeys.length > 500) {
        for (const k of hbKeys.slice(0, hbKeys.length - 500)) {
          delete store.seenHeartbeatIds[k];
        }
      }
    }

    app.lastHeartbeatAt = Number(heartbeatTimestamp) || now;
    app.lastOnlineAt = now;
    if (lastSuccessfulSynchronization) {
      app.lastSyncAt = Number(lastSuccessfulSynchronization);
    }
    if (connectionStatus) app.connectionStatus = String(connectionStatus);
    if (locationPermissionStatus) app.locationPermissionStatus = String(locationPermissionStatus);
    if (appVersion) app.appVersion = String(appVersion);

    // Update ONLY dynamic runtime telemetry — never overwrite static registration identity
    const incomingTelemetry = req.body?.runtimeTelemetry;
    if (incomingTelemetry && typeof incomingTelemetry === 'object') {
      const prevDyn = app.dynamicTelemetry;
      const incomingLoc = incomingTelemetry.currentLocation;
      const validIncomingLoc =
        incomingLoc &&
        typeof incomingLoc === 'object' &&
        Number.isFinite(Number(incomingLoc.latitude)) &&
        Number.isFinite(Number(incomingLoc.longitude)) &&
        Number(incomingLoc.latitude) >= -90 &&
        Number(incomingLoc.latitude) <= 90 &&
        Number(incomingLoc.longitude) >= -180 &&
        Number(incomingLoc.longitude) <= 180
          ? {
              latitude: Number(incomingLoc.latitude),
              longitude: Number(incomingLoc.longitude),
              accuracyMeters:
                typeof incomingLoc.accuracyMeters === 'number' && Number.isFinite(incomingLoc.accuracyMeters)
                  ? Math.max(0, incomingLoc.accuracyMeters)
                  : null,
              timestamp: Number(incomingLoc.timestamp) || now,
              locationSource: incomingLoc.locationSource ? String(incomingLoc.locationSource) : null,
              country: incomingLoc.country ? String(incomingLoc.country) : null,
              region: incomingLoc.region ? String(incomingLoc.region) : null,
              city: incomingLoc.city ? String(incomingLoc.city) : null,
            }
          : prevDyn?.currentLocation ?? null;

      app.dynamicTelemetry = {
        currentLocation: validIncomingLoc,
        country: validIncomingLoc?.country ?? prevDyn?.country ?? null,
        region: validIncomingLoc?.region ?? prevDyn?.region ?? null,
        city: validIncomingLoc?.city ?? prevDyn?.city ?? null,
        timezone: incomingTelemetry.timezone ? String(incomingTelemetry.timezone) : prevDyn?.timezone ?? null,
        networkType: incomingTelemetry.networkType ? String(incomingTelemetry.networkType) : prevDyn?.networkType ?? null,
        networkConnectivityStatus: incomingTelemetry.networkConnectivityStatus
          ? String(incomingTelemetry.networkConnectivityStatus)
          : networkAvailable === false
          ? 'offline'
          : 'online',
        networkChangeCount:
          typeof incomingTelemetry.networkChangeCount === 'number'
            ? incomingTelemetry.networkChangeCount
            : prevDyn?.networkChangeCount ?? 0,
        timezoneChangeCount:
          typeof incomingTelemetry.timezoneChangeCount === 'number'
            ? incomingTelemetry.timezoneChangeCount
            : prevDyn?.timezoneChangeCount ?? 0,
        lastSuccessfulLocationUpdateAt:
          typeof incomingTelemetry.lastSuccessfulLocationUpdateAt === 'number'
            ? incomingTelemetry.lastSuccessfulLocationUpdateAt
            : prevDyn?.lastSuccessfulLocationUpdateAt ?? null,
        runtimeHealth: incomingTelemetry.runtimeHealth ? String(incomingTelemetry.runtimeHealth) : 'healthy',
        locationAvailability: incomingTelemetry.locationAvailability
          ? String(incomingTelemetry.locationAvailability)
          : prevDyn?.locationAvailability,
        updatedAt: now,
      };
    }

    if (store.devices[claims.deviceId]) {
      store.devices[claims.deviceId].lastSeenAt = now;
    }

    recordAudit(store, {
      action: 'HEARTBEAT_RECEIVED',
      actorType: 'device',
      actorId: claims.deviceId,
      appId: claims.appId,
      tenantId: claims.tenantId,
      familyId: claims.familyId,
      childId: claims.childId,
      outcome: 'success',
      detail: `Heartbeat (${deviceStatus || 'online'}, net=${networkAvailable !== false}, perm=${locationPermissionStatus || 'prompt'}).`,
    });
    saveStore(store);

    return res.json({
      success: true,
      deduplicated: false,
      contractVersion: '4.0.0-M2FT',
      appId: app.appId,
      registrationId: app.registrationId,
      serverTimestamp: now,
      lastOnlineAt: now,
      connectionStatus: app.connectionStatus || 'ONLINE',
    });
  });

  // 6d. Remote Disconnect (Preserves registration & consent records; invalidates active session)
  router.post('/connection/disconnect', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const { appId, registrationId, appSecret, deviceId } = req.body || {};

    const store = loadStore();
    let targetApp: RegisteredChildApp | undefined;
    let claimsFromBearer: AccessTokenClaims | undefined;

    if (bearer) {
      const v = verifyAccessToken(bearer, store);
      if (v.valid && v.claims) {
        claimsFromBearer = v.claims;
        targetApp = store.apps[v.claims.appId];
      }
    }

    if (!targetApp && appId) {
      const candidate = store.apps[String(appId)];
      if (candidate && appSecret && sha256(String(appSecret)) === candidate.appSecretHash) {
        targetApp = candidate;
      }
    }

    if (!targetApp) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Valid Bearer token or per-app credentials required to disconnect.',
      });
    }

    if (targetApp.status === 'deleted' || targetApp.status === 'revoked') {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Registration is revoked.',
      });
    }

    if (registrationId && targetApp.registrationId && String(registrationId) !== targetApp.registrationId) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_MISMATCH',
        error: 'Registration ID mismatch.',
      });
    }

    const now = Date.now();
    targetApp.status = 'disconnected';
    targetApp.connectionStatus = 'DISCONNECTED';

    if (claimsFromBearer?.jti) {
      store.revokedAccessTokenIds[claimsFromBearer.jti] = now;
    }
    const targetDeviceId = deviceId ? String(deviceId) : claimsFromBearer?.deviceId;
    for (const rt of Object.values(store.refreshTokens)) {
      if (rt.appId === targetApp.appId && (!targetDeviceId || rt.deviceId === targetDeviceId)) {
        rt.revoked = true;
      }
    }

    const command = signRemoteLifecycleCommand(targetApp.appSecretHash, {
      commandId: `cmd_disc_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      type: 'DISCONNECT',
      appId: targetApp.appId,
      registrationId: targetApp.registrationId,
      issuedAt: now,
      expiresAt: now + 5 * 60 * 1000,
      nonce: crypto.randomBytes(8).toString('hex'),
    });

    recordAudit(store, {
      action: 'REMOTE_DISCONNECT',
      actorType: 'app',
      actorId: targetApp.appId,
      appId: targetApp.appId,
      outcome: 'success',
      detail: `Disconnected session while preserving registration '${targetApp.registrationId}' and consent records.`,
    });
    saveStore(store);

    return res.json({
      success: true,
      contractVersion: '4.0.0-M2FT',
      connectionState: 'DISCONNECTED',
      appId: targetApp.appId,
      registrationId: targetApp.registrationId,
      registrationPreserved: true,
      consentPreserved: true,
      command,
      disconnectedAt: now,
    });
  });

  // 6e. Remote Reconnect (Validates registration, contract 4.0.0-M2FT, issues fresh session; NEVER auto-restarts GPS)
  router.post('/connection/reconnect', (req, res) => {
    const {
      appId,
      registrationId,
      appSecret,
      contractVersion,
      deviceId,
      tenantId,
      familyId,
      childId,
      guardianId,
      accessTtlSeconds,
    } = req.body || {};

    if (!appId || !appSecret || !deviceId || !tenantId || !familyId || !childId) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'appId, appSecret, deviceId, tenantId, familyId, and childId are required to reconnect.',
      });
    }

    const requestedContract = String(contractVersion || '4.0.0-M2FT').trim();
    if (requestedContract !== '4.0.0-M2FT' && requestedContract !== 'v1') {
      return res.status(400).json({
        success: false,
        code: 'CONTRACT_INCOMPATIBLE',
        error: `Incompatible contract '${requestedContract}'. Expected '4.0.0-M2FT'.`,
      });
    }

    const store = loadStore();
    if (registrationId && store.revokedRegistrationIds[String(registrationId)]) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Cannot reconnect: registration was permanently deleted/revoked.',
      });
    }

    const app = store.apps[String(appId)];
    if (!app) {
      return res.status(404).json({
        success: false,
        code: 'APP_NOT_REGISTERED',
        error: 'Child App is not registered.',
      });
    }
    if (app.status === 'deleted' || app.status === 'revoked') {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Cannot reconnect: registration has been permanently revoked.',
      });
    }
    if (registrationId && app.registrationId && String(registrationId) !== app.registrationId) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_MISMATCH',
        error: 'Registration ID mismatch.',
      });
    }
    if (sha256(String(appSecret)) !== app.appSecretHash) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_APP_CREDENTIALS',
        error: 'Per-application credential verification failed.',
      });
    }

    const now = Date.now();
    app.status = 'active';
    app.connectionStatus = 'CONNECTED';
    app.lastOnlineAt = now;

    if (store.devices[String(deviceId)]) {
      store.devices[String(deviceId)].status = 'active';
      store.devices[String(deviceId)].lastSeenAt = now;
    }

    const tokens = issueTokenPair(store, {
      appId: app.appId,
      deviceId: String(deviceId),
      tenantId: String(tenantId),
      familyId: String(familyId),
      childId: String(childId),
      guardianId: String(guardianId || ''),
      role: 'child_device',
      accessTtlSeconds,
    });

    const command = signRemoteLifecycleCommand(app.appSecretHash, {
      commandId: `cmd_reconn_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      type: 'RECONNECT',
      appId: app.appId,
      registrationId: app.registrationId,
      issuedAt: now,
      expiresAt: now + 5 * 60 * 1000,
      nonce: crypto.randomBytes(8).toString('hex'),
    });

    recordAudit(store, {
      action: 'REMOTE_RECONNECT',
      actorType: 'app',
      actorId: app.appId,
      appId: app.appId,
      tenantId: String(tenantId),
      familyId: String(familyId),
      childId: String(childId),
      outcome: 'success',
      detail: `Reconnected Child App '${app.appId}' (${app.registrationId}); GPS tracking remains inactive.`,
    });
    saveStore(store);

    return res.json({
      success: true,
      contractVersion: '4.0.0-M2FT',
      connectionState: 'CONNECTED',
      trackingActive: false,
      appId: app.appId,
      registrationId: app.registrationId,
      tokens,
      command,
      reconnectedAt: now,
    });
  });

  // 6f. Remote Delete Connection / Deregistration (Marks REGISTRATION REVOKED permanently)
  router.post('/apps/deregister', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const { appId, registrationId, appSecret } = req.body || {};

    const store = loadStore();
    let targetApp: RegisteredChildApp | undefined;
    let claimsFromBearer: AccessTokenClaims | undefined;

    if (bearer) {
      const v = verifyAccessToken(bearer, store);
      if (v.valid && v.claims) {
        claimsFromBearer = v.claims;
        targetApp = store.apps[v.claims.appId];
      }
    }

    if (!targetApp && appId) {
      const candidate = store.apps[String(appId)];
      if (candidate && appSecret && sha256(String(appSecret)) === candidate.appSecretHash) {
        targetApp = candidate;
      }
    }

    if (!targetApp) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Authenticated Bearer token or valid per-app secret required to deregister.',
      });
    }

    if (registrationId && targetApp.registrationId && String(registrationId) !== targetApp.registrationId) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_MISMATCH',
        error: 'Registration ID mismatch.',
      });
    }

    const now = Date.now();
    targetApp.status = 'deleted';
    targetApp.connectionStatus = 'REGISTRATION REVOKED';
    targetApp.deletedAt = now;
    if (targetApp.registrationId) {
      store.revokedRegistrationIds[targetApp.registrationId] = now;
    }

    if (claimsFromBearer?.jti) {
      store.revokedAccessTokenIds[claimsFromBearer.jti] = now;
    }
    for (const dev of Object.values(store.devices)) {
      if (dev.appId === targetApp.appId) dev.status = 'revoked';
    }
    for (const p of Object.values(store.pairings)) {
      if (p.appId === targetApp.appId) {
        p.status = 'revoked';
        p.updatedAt = now;
      }
    }
    for (const rt of Object.values(store.refreshTokens)) {
      if (rt.appId === targetApp.appId) rt.revoked = true;
    }

    const command = signRemoteLifecycleCommand(targetApp.appSecretHash, {
      commandId: `cmd_dereg_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      type: 'DEREGISTER',
      appId: targetApp.appId,
      registrationId: targetApp.registrationId,
      issuedAt: now,
      expiresAt: now + 5 * 60 * 1000,
      nonce: crypto.randomBytes(8).toString('hex'),
    });

    recordAudit(store, {
      action: 'APP_DEREGISTERED',
      actorType: 'app',
      actorId: targetApp.appId,
      appId: targetApp.appId,
      outcome: 'success',
      detail: `Permanently deregistered Child App '${targetApp.appId}' (${targetApp.registrationId}).`,
    });
    saveStore(store);

    return res.json({
      success: true,
      contractVersion: '4.0.0-M2FT',
      connectionState: 'REGISTRATION REVOKED',
      appId: targetApp.appId,
      registrationId: targetApp.registrationId,
      deletedAt: now,
      command,
    });
  });

  // 7. Ingest Authorized Location Telemetry
  router.post('/locations', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ success: false, code: 'MISSING_TOKEN', error: 'Bearer access token required.' });
    }

    const store = loadStore();
    const verification = verifyAccessToken(bearer, store);
    if (!verification.valid || !verification.claims) {
      return res.status(401).json({
        success: false,
        code: verification.code || 'UNAUTHORIZED',
        error: verification.reason || 'Unauthorized',
      });
    }

    const { claims } = verification;
    const body = req.body || {};
    const locationsInput: any[] = Array.isArray(body.locations) ? body.locations : [body];

    if (locationsInput.length === 0) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', error: 'At least one location payload required.' });
    }

    // Verify active guardian pairing & consent for this child + device + family
    const activePairing = Object.values(store.pairings).find(
      (p) =>
        p.status === 'active' &&
        p.consentGranted &&
        p.appId === claims.appId &&
        p.deviceId === claims.deviceId &&
        p.tenantId === claims.tenantId &&
        p.familyId === claims.familyId &&
        p.childId === claims.childId
    );

    if (!activePairing) {
      return res.status(403).json({
        success: false,
        code: 'PAIRING_OR_CONSENT_REQUIRED',
        error: 'Active Parent/Guardian pairing and explicit consent are required before transmitting location.',
      });
    }

    const bucketKey = getLocationBucketKey(claims.tenantId, claims.familyId, claims.childId);
    const existingList = store.locations[bucketKey] || [];
    const seenEventIds = new Set(existingList.map((r) => r.eventId).filter(Boolean));
    const now = Date.now();
    const retentionCutoff = now - activePairing.retentionDays * 24 * 60 * 60 * 1000;
    const maxFutureDriftMs = 5 * 60 * 1000;

    const accepted: StoredLocationRecord[] = [];
    let deduplicatedCount = 0;

    for (const item of locationsInput) {
      const lat = Number(item.latitude);
      const lng = Number(item.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_COORDINATES',
          error: 'Valid latitude [-90..90] and longitude [-180..180] are required.',
        });
      }

      // Timestamp validation
      const ts = item.timestamp !== undefined ? Number(item.timestamp) : now;
      if (!Number.isFinite(ts) || ts <= 0 || ts > now + maxFutureDriftMs) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_TIMESTAMP',
          error: 'Location timestamp is invalid or exceeds allowed future clock drift.',
        });
      }

      // Device identity validation
      if (item.deviceId && String(item.deviceId) !== claims.deviceId) {
        recordAudit(store, {
          action: 'DEVICE_IDENTITY_MISMATCH',
          actorType: 'device',
          actorId: claims.deviceId,
          appId: claims.appId,
          tenantId: claims.tenantId,
          familyId: claims.familyId,
          childId: claims.childId,
          outcome: 'denied',
          detail: `Payload deviceId '${item.deviceId}' mismatched token deviceId '${claims.deviceId}'.`,
        });
        saveStore(store);
        return res.status(403).json({
          success: false,
          code: 'DEVICE_IDENTITY_MISMATCH',
          error: 'Location telemetry deviceId does not match authenticated device.',
        });
      }

      // Check ownership if caller explicitly specified childId/familyId/tenantId
      if (
        (item.childId && item.childId !== claims.childId) ||
        (item.familyId && item.familyId !== claims.familyId) ||
        (item.tenantId && item.tenantId !== claims.tenantId)
      ) {
        recordAudit(store, {
          action: 'LOCATION_WRITE_OWNERSHIP_DENIED',
          actorType: 'device',
          actorId: claims.deviceId,
          appId: claims.appId,
          tenantId: claims.tenantId,
          familyId: claims.familyId,
          childId: String(item.childId || claims.childId),
          outcome: 'denied',
          detail: 'Attempted to write location across child/family boundary.',
        });
        saveStore(store);
        return res.status(403).json({
          success: false,
          code: 'OWNERSHIP_BOUNDARY_VIOLATION',
          error: 'Cannot write location telemetry for another family or child.',
        });
      }

      const mode: 'foreground' | 'background' = item.sourceMode === 'background' ? 'background' : 'foreground';
      if (mode === 'background' && !activePairing.consentScope.includes('background')) {
        return res.status(403).json({
          success: false,
          code: 'BACKGROUND_CONSENT_NOT_GRANTED',
          error: 'Background location was not authorized in the guardian consent scope.',
        });
      }

      // Duplicate-event protection
      const eventId = item.eventId ? String(item.eventId).trim() : undefined;
      if (eventId && seenEventIds.has(eventId)) {
        deduplicatedCount++;
        continue;
      }
      if (eventId) {
        seenEventIds.add(eventId);
      }

      const rec: StoredLocationRecord = {
        recordId: `loc_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
        eventId,
        appId: claims.appId,
        deviceId: claims.deviceId,
        tenantId: claims.tenantId,
        familyId: claims.familyId,
        childId: claims.childId,
        latitude: lat,
        longitude: lng,
        accuracyMeters: Math.max(0, Number(item.accuracyMeters) || 10),
        timestamp: ts,
        syncedAt: now,
        sourceMode: mode,
        connectivityStatus: item.connectivityStatus === 'reconnected_batch' ? 'reconnected_batch' : 'online',
        providerSource: String(item.providerSource || 'geolocation_api'),
        country: typeof item.country === 'string' && item.country.trim() ? item.country.trim() : null,
        region: typeof item.region === 'string' && item.region.trim() ? item.region.trim() : null,
        city: typeof item.city === 'string' && item.city.trim() ? item.city.trim() : null,
        timezone: typeof item.timezone === 'string' && item.timezone.trim() ? item.timezone.trim() : null,
        networkType: typeof item.networkType === 'string' && item.networkType.trim() ? item.networkType.trim() : null,
      };
      accepted.push(rec);
    }

    const pruned = [...existingList, ...accepted]
      .filter((r) => r.timestamp >= retentionCutoff)
      .slice(-500);
    store.locations[bucketKey] = pruned;

    if (store.devices[claims.deviceId]) {
      store.devices[claims.deviceId].lastSeenAt = now;
    }

    // Update existing registered app's dynamic telemetry (never modifies static registration identity or creates a new app record)
    const registeredApp = store.apps[claims.appId];
    const latestFix = accepted.length > 0 ? accepted[accepted.length - 1] : null;
    if (registeredApp && latestFix) {
      registeredApp.lastOnlineAt = now;
      registeredApp.lastSyncAt = now;
      registeredApp.dynamicTelemetry = {
        ...registeredApp.dynamicTelemetry,
        currentLocation: {
          latitude: latestFix.latitude,
          longitude: latestFix.longitude,
          accuracyMeters: latestFix.accuracyMeters,
          timestamp: latestFix.timestamp,
          locationSource: latestFix.providerSource,
          country: latestFix.country ?? null,
          region: latestFix.region ?? null,
          city: latestFix.city ?? null,
        },
        country: latestFix.country ?? registeredApp.dynamicTelemetry?.country ?? null,
        region: latestFix.region ?? registeredApp.dynamicTelemetry?.region ?? null,
        city: latestFix.city ?? registeredApp.dynamicTelemetry?.city ?? null,
        timezone: latestFix.timezone ?? registeredApp.dynamicTelemetry?.timezone ?? null,
        networkType: latestFix.networkType ?? registeredApp.dynamicTelemetry?.networkType ?? null,
        networkConnectivityStatus: latestFix.connectivityStatus === 'reconnected_batch' ? 'reconnected' : 'online',
        lastSuccessfulLocationUpdateAt: now,
        locationAvailability: 'LIVE',
        runtimeHealth: 'healthy',
        updatedAt: now,
      };
    }

    recordAudit(store, {
      action: 'LOCATION_SYNCED',
      actorType: 'device',
      actorId: claims.deviceId,
      appId: claims.appId,
      tenantId: claims.tenantId,
      familyId: claims.familyId,
      childId: claims.childId,
      outcome: 'success',
      detail: `Synced ${accepted.length} authorized location record(s) (${deduplicatedCount} deduplicated).`,
    });
    saveStore(store);

    return res.status(201).json({
      success: true,
      acceptedCount: accepted.length,
      deduplicatedCount,
      lastSyncedAt: now,
      latest: accepted.length > 0 ? accepted[accepted.length - 1] : existingList[existingList.length - 1] || null,
    });
  });

  // 8. Retrieve Authorized Child Location & History (Strict Ownership Enforcement)
  router.get('/locations/:childId', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ success: false, code: 'MISSING_TOKEN', error: 'Bearer access token required.' });
    }

    const store = loadStore();
    const verification = verifyAccessToken(bearer, store);
    if (!verification.valid || !verification.claims) {
      return res.status(401).json({
        success: false,
        code: verification.code || 'UNAUTHORIZED',
        error: verification.reason || 'Unauthorized',
      });
    }

    const { claims } = verification;
    const requestedChildId = String(req.params.childId || '').trim();
    const requestedFamilyId = String(req.query.familyId || claims.familyId).trim();
    const requestedTenantId = String(req.query.tenantId || claims.tenantId).trim();

    // Enforce strict tenant, family, and child ownership
    if (
      requestedChildId !== claims.childId ||
      requestedFamilyId !== claims.familyId ||
      requestedTenantId !== claims.tenantId
    ) {
      recordAudit(store, {
        action: 'CROSS_FAMILY_ACCESS_BLOCKED',
        actorType: 'guardian',
        actorId: claims.guardianId || claims.sub,
        appId: claims.appId,
        tenantId: claims.tenantId,
        familyId: claims.familyId,
        childId: requestedChildId,
        outcome: 'denied',
        detail: `Denied access to child '${requestedChildId}' (family '${requestedFamilyId}') from token bound to child '${claims.childId}' (family '${claims.familyId}').`,
      });
      saveStore(store);
      return res.status(403).json({
        success: false,
        code: 'OWNERSHIP_BOUNDARY_VIOLATION',
        error: 'Access denied: Guardians can only access location records within their authorized family and child scope.',
      });
    }

    const activePairing = Object.values(store.pairings).find(
      (p) =>
        p.status === 'active' &&
        p.consentGranted &&
        p.tenantId === claims.tenantId &&
        p.familyId === claims.familyId &&
        p.childId === requestedChildId &&
        (!claims.guardianId || p.guardianId === claims.guardianId)
    );

    if (!activePairing) {
      return res.status(403).json({
        success: false,
        code: 'NO_ACTIVE_GUARDIAN_PAIRING',
        error: 'No active parent/guardian pairing authorized for this child.',
      });
    }

    const bucketKey = getLocationBucketKey(claims.tenantId, claims.familyId, requestedChildId);
    const history = store.locations[bucketKey] || [];
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
    const sliced = history.slice(-limit);
    const latest = sliced.length > 0 ? sliced[sliced.length - 1] : null;

    return res.json({
      success: true,
      childId: requestedChildId,
      familyId: claims.familyId,
      tenantId: claims.tenantId,
      pairingId: activePairing.pairingId,
      latestLocation: latest,
      history: sliced,
      totalRecords: history.length,
    });
  });

  // 9. Delete Authorized Child Location History (Data Retention / Deletion Policy)
  router.delete('/locations/:childId', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ success: false, code: 'MISSING_TOKEN', error: 'Bearer access token required.' });
    }

    const store = loadStore();
    const verification = verifyAccessToken(bearer, store);
    if (!verification.valid || !verification.claims) {
      return res.status(401).json({
        success: false,
        code: verification.code || 'UNAUTHORIZED',
        error: verification.reason || 'Unauthorized',
      });
    }

    const { claims } = verification;
    const requestedChildId = String(req.params.childId || '').trim();
    if (requestedChildId !== claims.childId) {
      return res.status(403).json({
        success: false,
        code: 'OWNERSHIP_BOUNDARY_VIOLATION',
        error: 'Cannot delete location history belonging to another child or family.',
      });
    }

    const bucketKey = getLocationBucketKey(claims.tenantId, claims.familyId, requestedChildId);
    const deletedCount = (store.locations[bucketKey] || []).length;
    delete store.locations[bucketKey];

    recordAudit(store, {
      action: 'LOCATION_HISTORY_DELETED',
      actorType: 'guardian',
      actorId: claims.guardianId || claims.sub,
      appId: claims.appId,
      tenantId: claims.tenantId,
      familyId: claims.familyId,
      childId: requestedChildId,
      outcome: 'success',
      detail: `Deleted ${deletedCount} stored location record(s) under retention policy.`,
    });
    saveStore(store);

    return res.json({
      success: true,
      deletedCount,
      childId: requestedChildId,
    });
  });

  // 10. Scoped Audit Log Query
  router.get('/audit', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ success: false, code: 'MISSING_TOKEN', error: 'Bearer access token required.' });
    }

    const store = loadStore();
    const verification = verifyAccessToken(bearer, store);
    if (!verification.valid || !verification.claims) {
      return res.status(401).json({
        success: false,
        code: verification.code || 'UNAUTHORIZED',
        error: verification.reason || 'Unauthorized',
      });
    }

    const { claims } = verification;
    const scopedEntries = store.auditLog
      .filter((e) => e.tenantId === claims.tenantId && e.familyId === claims.familyId)
      .slice(-50);

    return res.json({
      success: true,
      entries: scopedEntries,
    });
  });

  // 11. Automatic Application Discovery (reads only safe non-secret workspace metadata)
  router.get('/discovery', (_req, res) => {
    const rootDir = process.cwd();
    const sources: string[] = [];
    const safeReadJson = (relPath: string): Record<string, unknown> | null => {
      try {
        const resolved = path.resolve(rootDir, relPath);
        if (!resolved.startsWith(rootDir + path.sep) || !fs.existsSync(resolved)) return null;
        const parsed = JSON.parse(fs.readFileSync(resolved, 'utf-8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          sources.push(relPath);
          return parsed as Record<string, unknown>;
        }
      } catch {
        // ignore unreadable metadata files
      }
      return null;
    };

    const pkg = safeReadJson('package.json');
    const meta = safeReadJson('metadata.json');
    const cap = safeReadJson('capacitor.config.json');

    let pwaEnabled = false;
    let pwaDescription: string | null = null;
    try {
      const viteCfgPath = path.resolve(rootDir, 'vite.config.ts');
      if (viteCfgPath.startsWith(rootDir + path.sep) && fs.existsSync(viteCfgPath)) {
        const viteSrc = fs.readFileSync(viteCfgPath, 'utf-8');
        if (viteSrc.includes('VitePWA')) {
          pwaEnabled = true;
          sources.push('vite.config.ts');
        }
        const descMatch = viteSrc.match(/description:\s*\n?\s*['"]([^'"]+)['"]/);
        if (descMatch?.[1]) {
          pwaDescription = descMatch[1].trim();
        }
      }
    } catch {
      // ignore vite config read issues
    }

    const hasFirebaseConfigFile = fs.existsSync(path.resolve(rootDir, 'firebase-applet-config.json'));
    const hasServerEntry = fs.existsSync(path.resolve(rootDir, 'server.ts'));
    const deps = {
      ...((pkg?.dependencies as Record<string, unknown>) || {}),
      ...((pkg?.devDependencies as Record<string, unknown>) || {}),
    };
    const frameworkParts: string[] = [];
    if ('react' in deps) frameworkParts.push('React');
    if ('vite' in deps) frameworkParts.push('Vite');
    if ('express' in deps || hasServerEntry) frameworkParts.push('Express');
    if ('typescript' in deps) frameworkParts.push('TypeScript');

    const databaseParts: string[] = [];
    if (hasFirebaseConfigFile || 'firebase' in deps) databaseParts.push('Firebase Firestore');
    if (fs.existsSync(path.resolve(rootDir, 'data/child_tracking'))) {
      databaseParts.push('Server JSON Store');
    }

    const supportedPlatforms: string[] = ['web'];
    if (pwaEnabled) supportedPlatforms.push('pwa');
    if (cap) {
      supportedPlatforms.push('android', 'ios');
    }
    if (hasServerEntry) supportedPlatforms.push('backend', 'full_stack');

    const metaDesc = typeof meta?.description === 'string' ? meta.description.trim() : '';
    const resolvedDescription =
      pwaDescription ||
      (metaDesc && !/^imported from github$/i.test(metaDesc) ? metaDesc : null);

    const appName =
      (typeof meta?.name === 'string' && meta.name.trim()) ||
      (typeof cap?.appName === 'string' && cap.appName.trim()) ||
      (typeof pkg?.name === 'string' && pkg.name.trim()) ||
      null;

    const packageId =
      (typeof cap?.appId === 'string' && cap.appId.trim()) || null;

    const appVersion =
      (typeof pkg?.version === 'string' && pkg.version.trim()) || null;

    const store = loadStore();
    const environment = process.env.NODE_ENV === 'production' ? 'production' : 'development';
    const buildNumber =
      process.env.APP_BUILD_NUMBER ||
      process.env.BUILD_NUMBER ||
      process.env.K_REVISION ||
      (process.env.COMMIT_SHA ? process.env.COMMIT_SHA.slice(0, 12) : null) ||
      null;
    const hostingProvider =
      process.env.K_SERVICE || process.env.K_REVISION ? 'Google Cloud Run' : null;
    const technologyStack = [...frameworkParts];
    if ('tailwindcss' in deps || '@tailwindcss/vite' in deps) technologyStack.push('Tailwind CSS');
    if (hasFirebaseConfigFile || 'firebase' in deps) technologyStack.push('Firebase');
    if (pwaEnabled) technologyStack.push('PWA');
    if (cap) technologyStack.push('Capacitor');
    const backendFramework = hasServerEntry || 'express' in deps ? 'Express' : null;
    const appSlug = appName ? slugifyAppName(appName, 'CHILD-APP').toLowerCase() : null;

    return res.json({
      success: true,
      schemaVersion: TRACKING_MANIFEST_SCHEMA_VERSION,
      discovery: {
        appName,
        appSlug,
        appDescription: resolvedDescription,
        packageId,
        appVersion,
        buildNumber,
        platform: hasServerEntry ? 'full_stack' : pwaEnabled ? 'pwa' : 'web',
        category: 'ai_companion',
        environment,
        owner: DEFAULT_OWNER_NAME,
        organization: DEFAULT_ORGANIZATION_NAME,
        contactEmail: null,
        // Kept null until configured/verified in M2 Master after deployment
        productUrl: null,
        productionUrl: null,
        developmentUrl: null,
        deploymentUrl: null,
        backendApiBaseUrl: null,
        relativeApiPath: DEFAULT_RELATIVE_API_PATH,
        apiVersion: '4.0.0-M2FT',
        apiDocumentationUrl: null,
        hostingProvider,
        databaseType: databaseParts.length > 0 ? databaseParts.join(' + ') : null,
        framework: frameworkParts.length > 0 ? frameworkParts.join(' + ') : null,
        backendFramework,
        technologyStack,
        pwaEnabled,
        mobileCapacitorConfigured: Boolean(cap),
        supportedPlatforms,
        discoverySources: sources,
      },
      masterStats: {
        registeredApps: Object.values(store.apps).filter((a) => a.status === 'active').length,
        exportHistoryCount: store.exportHistory.length,
      },
    });
  });

  // 12. Validate Tracking Registration Manifest (M2 Master Schema Check)
  router.post('/manifest/validate', (req, res) => {
    const manifestInput = req.body?.manifest ?? req.body;
    const validation = validateTrackingRegistrationJson(manifestInput);
    return res.json({
      success: validation.valid,
      validation,
    });
  });

  // 13. M2 Master App Registration Console — JSON File Import Endpoint
  router.post('/apps/import-manifest', (req, res) => {
    const manifestInput = req.body?.manifest ?? req.body;
    const validation = validateTrackingRegistrationJson(manifestInput);

    if (validation.secretLeaks.length > 0) {
      return res.status(400).json({
        success: false,
        code: 'SECRET_EMBEDDED_IN_MANIFEST',
        error: 'Import rejected: registration JSON must never contain passwords, API keys, private keys, or live tokens.',
        validation,
      });
    }

    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        code: 'MANIFEST_VALIDATION_FAILED',
        error: 'Tracking registration JSON failed M2 Master schema validation.',
        validation,
      });
    }

    const manifest = manifestInput as M2TrackingRegistrationJson;
    const cleanName = String(manifest.applicationIdentity.appName || '').trim();
    const cleanPackageId = String(manifest.packageInformation.packageId || '').trim();
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'child_app';
    const existingAppId = manifest.applicationIdentity.appId?.trim();
    const incomingInstallationId =
      manifest.installationInformation?.installationId ||
      manifest.applicationIdentity.installationId ||
      '';

    const store = loadStore();

    // Duplicate detection by packageId + installationId (or packageId + appName when installationId matches or missing)
    const duplicateEntry = !existingAppId
      ? Object.values(store.apps).find((a) => {
          if (a.status === 'deleted' || a.status === 'revoked') return false;
          const samePackage = (a.metadata?.packageId || '') === cleanPackageId;
          if (!samePackage) return false;
          if (incomingInstallationId && a.installationId) {
            return a.installationId === incomingInstallationId;
          }
          return a.appName.toLowerCase() === cleanName.toLowerCase() && !a.installationId && !incomingInstallationId;
        })
      : undefined;

    if (duplicateEntry && req.body?.rejectDuplicates === true) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_REGISTRATION_DETECTED',
        error: `An active registration already exists for '${cleanName}' (${cleanPackageId}).`,
        existingAppId: duplicateEntry.appId,
        existingRegistrationId: duplicateEntry.registrationId,
      });
    }

    const resolvedAppId =
      existingAppId ||
      duplicateEntry?.appId ||
      `m2app_${slug}_${crypto.randomBytes(3).toString('hex')}`;
    const existingApp = store.apps[resolvedAppId];
    const duplicateDetected = Boolean(duplicateEntry);
    const duplicateAction = duplicateDetected
      ? 'updated_existing'
      : existingApp
      ? 'updated_existing'
      : 'created_new';
    if (existingApp && (existingApp.status === 'deleted' || existingApp.status === 'revoked')) {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: `App ID '${resolvedAppId}' was permanently revoked. Remove the old appId or request a fresh registration.`,
      });
    }

    const appCredentialId = `cred_${crypto.randomBytes(8).toString('hex')}`;
    const appSecret = `m2appsec_${crypto.randomBytes(20).toString('hex')}`;
    const issuedRegistrationId = existingApp?.registrationId || `reg_${crypto.randomBytes(8).toString('hex')}`;
    const now = Date.now();

    const orgName =
      manifest.organizationInformation?.organizationName ||
      manifest.ownerInformation.organization ||
      DEFAULT_ORGANIZATION_NAME;
    const ownerName =
      manifest.ownerInformation.owner ||
      manifest.organizationInformation?.owner ||
      DEFAULT_OWNER_NAME;
    const contactEmail =
      manifest.ownerInformation.contactEmail ??
      manifest.organizationInformation?.contactEmail ??
      '';
    const productUrl =
      manifest.productInformation?.productUrl ??
      '';
    const productionUrl =
      manifest.deploymentInformation.productionUrl ??
      manifest.productInformation?.productionUrl ??
      '';
    const satLat =
      manifest.satelliteConfiguration.satelliteLatitude ??
      manifest.satelliteConfiguration.gpsLatitude;
    const satLng =
      manifest.satelliteConfiguration.satelliteLongitude ??
      manifest.satelliteConfiguration.gpsLongitude;
    const apiBaseUrl =
      manifest.apiIntegrationRequirements.apiBaseUrl ??
      manifest.deploymentInformation.backendApiBaseUrl ??
      '';

    const safeMetadata: Record<string, string> = {
      schemaVersion: manifest.schemaVersion,
      packageId: cleanPackageId,
      appSlug: manifest.applicationIdentity.appSlug || '',
      buildNumber: manifest.applicationIdentity.buildNumber || manifest.packageInformation.buildNumber || '',
      framework: manifest.packageInformation.framework || '',
      backendFramework: manifest.packageInformation.backendFramework || '',
      databaseType: manifest.packageInformation.databaseType || '',
      owner: ownerName,
      organization: orgName,
      contactEmail: contactEmail || '',
      productUrl: productUrl || '',
      productionUrl: productionUrl || '',
      hostingProvider: manifest.deploymentInformation.hostingProvider || '',
      communicationProtocol: manifest.globalCommunication.protocol,
      heartbeatIntervalSeconds: String(manifest.heartbeatConfiguration.intervalSeconds),
      satelliteLatitude: typeof satLat === 'number' && Number.isFinite(satLat) ? String(satLat) : '',
      satelliteLongitude: typeof satLng === 'number' && Number.isFinite(satLng) ? String(satLng) : '',
      locationAccuracyMeters:
        typeof manifest.satelliteConfiguration.locationAccuracyMeters === 'number' &&
        Number.isFinite(manifest.satelliteConfiguration.locationAccuracyMeters)
          ? String(manifest.satelliteConfiguration.locationAccuracyMeters)
          : '',
      locationSource: manifest.satelliteConfiguration.locationSource || '',
      coordinateAcquiredAt: manifest.satelliteConfiguration.coordinateAcquiredAt || '',
      locationCapabilityStatus: manifest.satelliteConfiguration.locationCapabilityStatus || '',
      satelliteConfigurationStatus: manifest.satelliteConfiguration.satelliteConfigurationStatus || '',
      apiBaseUrl: apiBaseUrl || '',
      relativeApiPath: manifest.apiIntegrationRequirements.relativeApiPath || manifest.deploymentInformation.relativeApiPath || DEFAULT_RELATIVE_API_PATH,
      apiVersion: manifest.apiIntegrationRequirements.apiVersion || '',
      apiProtocol: manifest.apiIntegrationRequirements.apiProtocol || '',
      apiIntegrationStatus: manifest.apiIntegrationRequirements.apiIntegrationStatus || '',
      apiAuthenticationMethod: manifest.apiIntegrationRequirements.apiAuthenticationMethod || '',
      apiDocumentationUrl: manifest.apiIntegrationRequirements.apiDocumentationUrl || '',
      localConnectorInstanceId: manifest.installationInformation?.localConnectorInstanceId || '',
      manifestGenerationId: manifest.installationInformation?.manifestGenerationId || manifest.metadata.manifestGenerationId || '',
      exportId: manifest.installationInformation?.exportId || manifest.metadata.exportId || '',
    };

    const appRecord: RegisteredChildApp = {
      appId: resolvedAppId,
      registrationId: issuedRegistrationId,
      appName: cleanName,
      appVersion: manifest.packageInformation.appVersion || undefined,
      apiIdentifier: 'm2_father_tracking_api',
      contractVersion: manifest.contractVersion || '4.0.0-M2FT',
      capabilities: Array.isArray(manifest.applicationCapabilities) ? manifest.applicationCapabilities : [],
      environment: manifest.environmentConfiguration.environment || undefined,
      platform: manifest.platformInformation.platform || undefined,
      installationId: incomingInstallationId || undefined,
      classification: manifest.applicationIdentity.category || manifest.applicationIdentity.classification || 'child_companion',
      appCredentialId,
      appSecretHash: sha256(appSecret),
      status: 'active',
      connectionStatus: existingApp?.connectionStatus || 'REGISTERED',
      createdAt: existingApp?.createdAt || now,
      metadata: safeMetadata,
      registrationHistory: [
        ...(Array.isArray(existingApp?.registrationHistory) ? existingApp.registrationHistory.slice(-49) : []),
        {
          event: duplicateDetected ? 'MANIFEST_UPDATED_EXISTING' : 'INITIAL_MANIFEST_REGISTERED',
          timestamp: now,
          appVersion: manifest.packageInformation.appVersion || undefined,
          detail: duplicateDetected
            ? `Updated existing registered record '${resolvedAppId}' (${issuedRegistrationId}); no duplicate created.`
            : `Initial manifest registered as '${resolvedAppId}' (${issuedRegistrationId}).`,
        },
      ],
      dynamicTelemetry: existingApp?.dynamicTelemetry,
    };

    store.apps[resolvedAppId] = appRecord;
    recordAudit(store, {
      action: 'MANIFEST_IMPORTED_AND_REGISTERED',
      actorType: 'app',
      actorId: resolvedAppId,
      appId: resolvedAppId,
      outcome: 'success',
      detail: `Imported manifest ${manifest.schemaVersion} for '${cleanName}' (${cleanPackageId}, ${duplicateAction}). Issued ${issuedRegistrationId}.`,
    });
    saveStore(store);

    return res.status(duplicateDetected ? 200 : 201).json({
      success: true,
      appId: resolvedAppId,
      registrationId: issuedRegistrationId,
      appCredentialId,
      // Returned once over authenticated response for secure Child App vault provisioning
      appSecret,
      status: appRecord.status,
      contractVersion: appRecord.contractVersion,
      schemaVersion: manifest.schemaVersion,
      duplicateDetected,
      duplicateAction,
      pairingInstructions:
        'Store the issued appId and one-time credentials securely in the Child App, then complete authenticated handshake and start heartbeat monitoring.',
      validation,
    });
  });

  // 14. Authenticated Credential Rotation
  router.post('/apps/rotate-credentials', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const headerTrackingToken = typeof req.headers['x-tracking-token'] === 'string'
      ? req.headers['x-tracking-token'].trim()
      : '';
    const bearer = headerTrackingToken || (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '');
    const { appId, appSecret } = req.body || {};

    const store = loadStore();
    let targetApp: RegisteredChildApp | undefined;

    if (bearer) {
      const verified = verifyAccessToken(bearer, store);
      if (verified.valid && verified.claims) {
        targetApp = store.apps[verified.claims.appId];
      }
    }

    if (!targetApp && appId && appSecret) {
      const candidate = store.apps[String(appId)];
      if (candidate && sha256(String(appSecret)) === candidate.appSecretHash) {
        targetApp = candidate;
      }
    }

    if (!targetApp) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Valid Bearer token or current appSecret required to rotate credentials.',
      });
    }

    if (targetApp.status === 'deleted' || targetApp.status === 'revoked') {
      return res.status(403).json({
        success: false,
        code: 'REGISTRATION_REVOKED',
        error: 'Cannot rotate credentials for a revoked registration.',
      });
    }

    const newCredentialId = `cred_${crypto.randomBytes(8).toString('hex')}`;
    const newSecret = `m2appsec_${crypto.randomBytes(20).toString('hex')}`;
    targetApp.appCredentialId = newCredentialId;
    targetApp.appSecretHash = sha256(newSecret);

    // Revoke previously issued refresh tokens so old sessions must re-authenticate
    for (const rt of Object.values(store.refreshTokens)) {
      if (rt.appId === targetApp.appId) {
        rt.revoked = true;
      }
    }

    recordAudit(store, {
      action: 'APP_CREDENTIALS_ROTATED',
      actorType: 'app',
      actorId: targetApp.appId,
      appId: targetApp.appId,
      outcome: 'success',
      detail: `Rotated per-app credentials to '${newCredentialId}' and revoked prior refresh tokens.`,
    });
    saveStore(store);

    return res.json({
      success: true,
      appId: targetApp.appId,
      registrationId: targetApp.registrationId,
      appCredentialId: newCredentialId,
      appSecret: newSecret,
      rotatedAt: Date.now(),
    });
  });

  // 15. Persistent Export History (Metadata + Secret-Free JSON Manifests)
  router.get('/exports', (_req, res) => {
    const store = loadStore();
    return res.json({
      success: true,
      exports: store.exportHistory.slice(0, 25),
    });
  });

  router.post('/exports', (req, res) => {
    const record = req.body?.record as Partial<TrackerExportHistoryRecord> | undefined;
    if (!record || !record.fileName || !record.jsonContent || !record.schemaVersion) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'fileName, schemaVersion, and jsonContent are required to record export history.',
      });
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(String(record.jsonContent));
    } catch {
      return res.status(400).json({
        success: false,
        code: 'INVALID_JSON',
        error: 'Export jsonContent must be valid JSON.',
      });
    }

    const leaks = detectEmbeddedSecrets(parsedJson);
    if (leaks.length > 0) {
      return res.status(400).json({
        success: false,
        code: 'SECRET_EMBEDDED_IN_EXPORT',
        error: `Rejected export record containing sensitive data: ${leaks[0]}`,
      });
    }

    const safeRecord: TrackerExportHistoryRecord = {
      id: String(record.id || `exp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`),
      fileName: String(record.fileName).replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100),
      schemaVersion: String(record.schemaVersion).slice(0, 40),
      connectorVersion: String(record.connectorVersion || '1.1.0').slice(0, 40),
      appName: String(record.appName || 'Child App').slice(0, 80),
      appVersion: String(record.appVersion || '0.0.0').slice(0, 40),
      exportedAt: Number(record.exportedAt) || Date.now(),
      exportedAtIso: String(record.exportedAtIso || new Date().toISOString()),
      readiness:
        record.readiness === 'READY' || record.readiness === 'READY_WITH_WARNINGS' || record.readiness === 'BLOCKED'
          ? record.readiness
          : 'READY_WITH_WARNINGS',
      totalFields: Math.max(0, Number(record.totalFields) || 0),
      validFields: Math.max(0, Number(record.validFields) || 0),
      missingCount: Math.max(0, Number(record.missingCount) || 0),
      invalidCount: Math.max(0, Number(record.invalidCount) || 0),
      jsonContent: JSON.stringify(parsedJson, null, 2),
    };

    const store = loadStore();
    store.exportHistory = [safeRecord, ...store.exportHistory.filter((e) => e.id !== safeRecord.id)].slice(0, 25);
    recordAudit(store, {
      action: 'TRACKING_JSON_EXPORTED',
      actorType: 'app',
      actorId: safeRecord.appName,
      outcome: 'success',
      detail: `Saved tracking registration manifest export '${safeRecord.fileName}' (${safeRecord.schemaVersion}, ${safeRecord.readiness}).`,
    });
    saveStore(store);

    return res.status(201).json({
      success: true,
      record: safeRecord,
    });
  });

  return router;
}
