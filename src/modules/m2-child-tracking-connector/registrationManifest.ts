/**
 * M2 Ecosystem — Universal Child App Tracker Registration & Manifest Engine
 *
 * Self-contained, framework-agnostic discovery, schema builder, validator,
 * secret-scrub guard, export history store, and device download helper.
 * Compatible with:
 *   M2 MASTER -> TRACKER MODULE -> APP REGISTRATION CONSOLE -> JSON FILE IMPORT
 *
 * Security Guarantee:
 * Exported registration JSON manifests NEVER contain passwords, private keys,
 * API keys, permanent master secrets, database credentials, or live tokens.
 */

import {
  CANONICAL_API_CONTRACT,
  FATHER_DASHBOARD_VERSION,
  M2_UCTC_PACKAGE_ID,
  M2_UCTC_VERSION,
  type ChildAppEnvironment,
} from './contracts.js';

export const TRACKING_MANIFEST_SCHEMA_VERSION = '2.0.0-M2UTR' as const;
export const TRACKING_REGISTRATION_TYPE = 'm2_child_app_tracking_registration' as const;
export const DEFAULT_OWNER_NAME = 'M2master' as const;
export const DEFAULT_ORGANIZATION_NAME = 'M2 Master Software and Digital Solutions' as const;
export const POST_DEPLOYMENT_MASTER_FIELDS = ['productUrl', 'productionUrl', 'apiBaseUrl'] as const;
export const DEFAULT_RELATIVE_API_PATH = '/api/tracking' as const;
export const M2_MASTER_IMPORT_PATH =
  'M2 MASTER → TRACKER MODULE → APP REGISTRATION CONSOLE → JSON FILE IMPORT' as const;

export type UniversalPlatformType =
  | 'web'
  | 'pwa'
  | 'android'
  | 'ios'
  | 'backend'
  | 'full_stack'
  | 'cross_platform';

export type ExportReadinessStatus = 'READY' | 'READY_WITH_WARNINGS' | 'BLOCKED';

export type SatelliteLocationSource =
  | 'manual'
  | 'gps_consented'
  | 'network_consented'
  | 'configured_site'
  | 'unknown';

export type ApiIntegrationStatus =
  | 'configured'
  | 'connected'
  | 'pending_setup'
  | 'unconfigured'
  | 'disabled';

export interface DiscoveredModuleSummary {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly layer?: number;
  readonly status: string;
}

export interface TrackerEditableConfig {
  // Application Identity (overrides only when admin supplies/completes missing info)
  appName?: string | null;
  appId?: string | null;
  appDescription?: string | null;
  packageId?: string | null;
  appVersion?: string | null;
  platform?: UniversalPlatformType | null;
  category?: string | null;
  environment?: ChildAppEnvironment | null;
  owner?: string | null;
  organization?: string | null;
  contactEmail?: string | null;
  // Product & Deployment URLs
  productUrl?: string | null;
  productionUrl?: string | null;
  developmentUrl?: string | null;
  deploymentUrl?: string | null;
  backendApiBaseUrl?: string | null;
  hostingProvider?: string | null;
  databaseType?: string | null;
  framework?: string | null;
  // API Configuration (optional, zero secrets)
  apiVersion?: string | null;
  apiProtocol?: 'https_rest' | 'https_rest_sse' | 'https_rest_ws' | null;
  apiIntegrationStatus?: ApiIntegrationStatus | null;
  apiAuthMethod?: string | null;
  apiCapabilities?: string[] | null;
  apiDocumentationUrl?: string | null;
  // Global Communication
  communicationEnabled: boolean;
  communicationProtocol: 'https_rest' | 'https_rest_sse' | 'https_rest_ws';
  apiIntegrationSupport: boolean;
  moduleCommunicationSupport: boolean;
  dataSynchronizationSupport: boolean;
  eventCommunicationSupport: boolean;
  // Heartbeat
  heartbeatEnabled: boolean;
  heartbeatIntervalSeconds: number;
  connectionTimeoutMs: number;
  retryMaxAttempts: number;
  retryBackoffMs: number;
  connectionRecoverySupport: boolean;
  // Satellite / Geolocation (application/site reference; NEVER auto-collects personal user GPS)
  geolocationSupported: boolean;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  locationAccuracyMeters: number | null;
  locationSource?: SatelliteLocationSource | null;
  locationPermissionStatusOverride?: string | null;
  coordinateAcquiredAt?: string | null;
  locationUpdateIntervalSeconds: number;
  // Optional admin notes
  notes?: string | null;
}

export type ReadinessBadgeStatus =
  | 'DETECTED'
  | 'CONFIGURED'
  | 'PERMISSION REQUIRED'
  | 'UNAVAILABLE'
  | 'NOT DEPLOYED'
  | 'READY'
  | 'READY WITH WARNINGS';

export interface LocalTrackerIdentifiers {
  installationId: string;
  localConnectorInstanceId: string;
  localDeviceInstallationRef: string;
}

export interface SatelliteReadinessReport {
  browserGeolocationSupported: boolean;
  secureContext: boolean;
  deviceLocationServiceAvailable: boolean | 'unknown';
  permissionState: 'granted' | 'denied' | 'prompt' | 'unavailable';
  gpsCapability: 'available' | 'unavailable' | 'unknown';
  networkLocationCapability: 'available' | 'unavailable' | 'unknown';
  mobilePlatform: 'android' | 'ios' | 'desktop' | 'web';
  mobileLocationSupported: boolean;
  availableAccuracyMeters: number | null;
  readinessStatus: ReadinessBadgeStatus;
  configurationStatus: 'configured' | 'ready' | 'permission_required' | 'unavailable' | 'not_configured';
  lastErrorReason: string | null;
  settingsGuidance: {
    platformLabel: string;
    supportsDirectSettingsShortcut: boolean;
    directSettingsUrl: string | null;
    steps: string[];
  };
  checkedAt: string;
}

export interface AutoDiscoveredAppInfo {
  appName: string | null;
  appSlug: string | null;
  appDescription: string | null;
  packageId: string | null;
  appVersion: string | null;
  buildNumber: string | null;
  platform: UniversalPlatformType | null;
  category: string | null;
  environment: ChildAppEnvironment | null;
  owner: string;
  organization: string;
  contactEmail: string | null;
  productUrl: string | null;
  deploymentUrl: string | null;
  productionUrl: string | null;
  developmentUrl: string | null;
  backendApiBaseUrl: string | null;
  relativeApiPath: string | null;
  apiDocumentationUrl: string | null;
  apiVersion: string | null;
  hostingProvider: string | null;
  databaseType: string | null;
  framework: string | null;
  backendFramework: string | null;
  technologyStack: string[];
  pwaEnabled: boolean;
  mobileCapacitorConfigured: boolean;
  supportedPlatforms: UniversalPlatformType[];
  modules: DiscoveredModuleSummary[];
  capabilities: string[];
  globalCommunicationSupported: boolean;
  geolocationSupported: boolean;
  authMethod: string;
  authProtocol: string;
  applicationStatus: string;
  discoverySources: string[];
  fieldOrigins: Record<string, 'auto_discovered' | 'manual_override' | 'missing'>;
}

export interface M2TrackingRegistrationJson {
  schemaVersion: typeof TRACKING_MANIFEST_SCHEMA_VERSION;
  connectorVersion: typeof M2_UCTC_VERSION;
  contractVersion: typeof CANONICAL_API_CONTRACT;
  masterDashboardCompatibility: typeof FATHER_DASHBOARD_VERSION;
  registrationType: typeof TRACKING_REGISTRATION_TYPE;
  applicationIdentity: {
    appName: string | null;
    appSlug?: string | null;
    appId: string | null;
    appIdStatus: 'assigned' | 'pending_master_assignment';
    registrationId: string | null;
    installationId: string | null;
    description: string | null;
    category: string | null;
    classification: string | null;
    buildNumber?: string | null;
  };
  packageInformation: {
    packageId: string | null;
    appVersion: string | null;
    buildNumber?: string | null;
    connectorPackage: typeof M2_UCTC_PACKAGE_ID;
    connectorVersion: typeof M2_UCTC_VERSION;
    framework: string | null;
    backendFramework?: string | null;
    technologyStack?: string[];
    databaseType: string | null;
  };
  platformInformation: {
    platform: UniversalPlatformType | null;
    supportedPlatforms: UniversalPlatformType[];
    pwaEnabled: boolean;
    mobileCapacitorConfigured: boolean;
  };
  environmentConfiguration: {
    environment: ChildAppEnvironment | null;
    isPreviewHost: boolean;
  };
  deploymentInformation: {
    productionUrl: string | null;
    developmentUrl: string | null;
    deploymentUrl: string | null;
    backendApiBaseUrl: string | null;
    relativeApiPath?: string | null;
    hostingProvider: string | null;
    applicationStatus: string;
    postDeploymentMasterFields?: readonly string[];
  };
  ownerInformation: {
    owner: string | null;
    organization: string | null;
    contactEmail: string | null;
  };
  organizationInformation?: {
    organizationName: string | null;
    owner: string | null;
    contactEmail: string | null;
    defaultApplied: boolean;
    fixedDefaultsEnforced?: boolean;
  };
  productInformation?: {
    productUrl: string | null;
    productionUrl: string | null;
    developmentUrl: string | null;
    hostingProvider: string | null;
    urlSource: 'verified_production' | 'manual_override' | 'unconfigured';
    pendingPostDeploymentUrls?: string[];
  };
  moduleRegistry: DiscoveredModuleSummary[];
  applicationCapabilities: string[];
  globalCommunication: {
    enabled: boolean;
    protocol: 'https_rest' | 'https_rest_sse' | 'https_rest_ws';
    supportedCapabilities: string[];
    apiIntegrationSupport: boolean;
    moduleCommunicationSupport: boolean;
    dataSynchronizationSupport: boolean;
    eventCommunicationSupport: boolean;
    connectionStatus: string;
  };
  heartbeatConfiguration: {
    enabled: boolean;
    intervalSeconds: number;
    intervalMs: number;
    lastHeartbeatAt: number | null;
    connectionTimeoutMs: number;
    retryPolicy: {
      maxAttempts: number;
      backoffMs: number;
      strategy: 'exponential';
    };
    connectionRecoverySupport: boolean;
  };
  satelliteConfiguration: {
    geolocationSupported: boolean;
    gpsLatitude: number | null;
    gpsLongitude: number | null;
    satelliteLatitude?: number | null;
    satelliteLongitude?: number | null;
    locationAccuracyMeters: number | null;
    locationSource?: SatelliteLocationSource | null;
    coordinateAcquiredAt?: string | null;
    locationUpdateIntervalSeconds: number;
    locationPermissionStatus: string;
    locationCapabilityStatus?: string;
    satelliteConfigurationStatus?: string;
    secureContext?: boolean;
    browserGeolocationSupported?: boolean;
    mobileLocationSupported?: boolean;
    networkLocationAvailable?: boolean | 'unknown';
    autoCollectUserGps: false;
    coordinateMode: 'manual_or_explicit_consent_only';
    scope?: 'application_site_reference';
  };
  securityRequirements: {
    authenticationMethod: string;
    supportedAuthenticationProtocol: string;
    secureCommunicationStatus: 'tls_https_required' | 'loopback_dev_only' | 'unconfigured';
    tokenAuthenticationSupport: boolean;
    credentialRotationSupport: boolean;
    apiPermissionRequirements: string[];
    containsSecrets: false;
  };
  securityConfiguration?: {
    authenticationMethod: string;
    supportedAuthenticationProtocol: string;
    secureCommunicationStatus: 'tls_https_required' | 'loopback_dev_only' | 'unconfigured';
    tokenAuthenticationSupport: boolean;
    credentialRotationSupport: boolean;
    containsSecrets: false;
    excludedSecretCategories: string[];
  };
  apiIntegrationRequirements: {
    apiBaseUrl?: string | null;
    relativeApiPath?: string | null;
    apiContractVersion?: string;
    apiVersion?: string | null;
    apiProtocol?: 'https_rest' | 'https_rest_sse' | 'https_rest_ws' | null;
    apiIntegrationStatus?: ApiIntegrationStatus | null;
    apiAuthenticationMethod?: string | null;
    supportedAuthenticationProtocols?: string[];
    apiCapabilities?: string[];
    apiDocumentationUrl?: string | null;
    masterImportTarget: typeof M2_MASTER_IMPORT_PATH;
    registrationEndpoint: string;
    requiredEndpoints: string[];
    requiredHeaders: string[];
    pairingFlow: string[];
  };
  installationInformation?: {
    installationId: string;
    localConnectorInstanceId: string;
    manifestGenerationId: string;
    exportId: string;
    localDeviceInstallationRef: string;
    authoritativeIdsPendingFromMaster: string[];
  };
  metadata: {
    sourceAppSlug: string;
    exportFileName: string;
    manifestGenerationId?: string;
    exportId?: string;
    discoverySources: string[];
    manualOverridesApplied: string[];
    pendingMasterFields?: string[];
    notes: string | null;
  };
  generatedAt: string;
  generatedAtMs: number;
}

export interface TrackingManifestValidationResult {
  valid: boolean;
  exportReady: ExportReadinessStatus;
  totalFields: number;
  validFields: number;
  missingFields: string[];
  missingOptionalFields: string[];
  pendingMasterFields: string[];
  invalidFields: Array<{ field: string; reason: string }>;
  warnings: string[];
  unsupportedCapabilities: string[];
  secretLeaks: string[];
}

export interface TrackerExportHistoryRecord {
  id: string;
  fileName: string;
  schemaVersion: string;
  connectorVersion: string;
  appName: string;
  appVersion: string;
  exportedAt: number;
  exportedAtIso: string;
  readiness: ExportReadinessStatus;
  totalFields: number;
  validFields: number;
  missingCount: number;
  invalidCount: number;
  jsonContent: string;
}

export const SUPPORTED_CAPABILITY_ALLOWLIST = new Set<string>([
  'registration',
  'authentication',
  'heartbeat',
  'location_telemetry',
  'remote_lifecycle',
  'signed_command_verification',
  'm2_master_api_connector',
  'father_api_4_0_0_m2ft_handshake',
  'father_dashboard_v2_compatible',
  'https_endpoint_validation',
  'json_configuration_import',
  'child_app_registration_and_validation',
  'child_app_authentication',
  'automatic_heartbeat_reporting',
  'offline_detection_and_recovery',
  'device_enrollment',
  'guardian_pairing_client',
  'consent_gated_location_sharing',
  'location_unavailable_honest_reporting',
  'offline_queue_and_deduplication',
  'token_rotation_and_revocation',
  'remote_lifecycle_commands',
  'canonical_status_synchronization',
  'universal_tracker_json_export',
  'data_synchronization',
  'event_communication',
  'module_communication',
  'api_integration',
  'pwa_installable',
  'conversational_ai',
  'voice_mode',
  'app_builder',
  'research_engine',
]);

const FORBIDDEN_SECRET_KEYS_RE =
  /^(password|passcode|privatekey|private_key|privatekeypem|private_key_pem|apikey|api_key|appsecret|app_secret|apisecret|api_secret|hmacsecret|hmac_secret|adminsecret|admin_secret|mastersecret|master_secret|signingsecret|signing_secret|clientsecret|client_secret|accesstoken|access_token|refreshtoken|refresh_token|sessiontoken|session_token|authtoken|auth_token|authsecret|auth_secret|bearer|databaseurl|database_url|dbpassword|db_password|connectionstring|connection_string|serviceaccount|service_account|secret)$/i;

const SECRET_VALUE_PATTERNS = [
  /AIza[0-9A-Za-z_-]{30,}/,
  /sk-[0-9A-Za-z]{20,}/,
  /ghp_[0-9A-Za-z]{20,}/,
  /m2appsec_[0-9a-f]{16,}/i,
  /m2rt_[0-9a-f]{16,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /postgres(?:ql)?:\/\/[^/\s]+:[^@\s]+@/i,
  /mysql:\/\/[^/\s]+:[^@\s]+@/i,
];

const PACKAGE_ID_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i;
const VERSION_RE = /^\d+\.\d+(\.\d+)?(-[a-z0-9.-]+)?$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const DEFAULT_EDITABLE_CONFIG: TrackerEditableConfig = {
  organization: DEFAULT_ORGANIZATION_NAME,
  owner: DEFAULT_OWNER_NAME,
  contactEmail: null,
  productUrl: null,
  productionUrl: null,
  developmentUrl: null,
  backendApiBaseUrl: null,
  apiVersion: CANONICAL_API_CONTRACT,
  apiProtocol: 'https_rest',
  apiIntegrationStatus: 'configured',
  apiAuthMethod: 'session_token_with_per_app_hmac_pairing',
  apiCapabilities: null,
  apiDocumentationUrl: null,
  communicationEnabled: true,
  communicationProtocol: 'https_rest',
  apiIntegrationSupport: true,
  moduleCommunicationSupport: true,
  dataSynchronizationSupport: true,
  eventCommunicationSupport: true,
  heartbeatEnabled: true,
  heartbeatIntervalSeconds: 30,
  connectionTimeoutMs: 12000,
  retryMaxAttempts: 3,
  retryBackoffMs: 1500,
  connectionRecoverySupport: true,
  geolocationSupported: false,
  gpsLatitude: null,
  gpsLongitude: null,
  locationAccuracyMeters: null,
  locationSource: null,
  locationPermissionStatusOverride: null,
  coordinateAcquiredAt: null,
  locationUpdateIntervalSeconds: 60,
  notes: null,
};

export function createDefaultEditableConfig(
  overrides: Partial<TrackerEditableConfig> = {}
): TrackerEditableConfig {
  return {
    ...DEFAULT_EDITABLE_CONFIG,
    ...overrides,
  };
}

export function slugifyAppName(name: string | null | undefined, fallback = 'M2-CHILD-APP'): string {
  const cleaned = String(name || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

export function buildExportFileName(
  appName: string | null | undefined,
  version: string | null | undefined
): string {
  const appSlug = slugifyAppName(appName, 'CHILD-APP');
  const verSlug = String(version || '0.0.0')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || '0.0.0';
  return `M2-TRACK-${appSlug}-${verSlug}.json`;
}

export function generateSecureId(prefix: string, byteLength = 8): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    // Cryptographically weaker fallback only if Web Crypto is completely unavailable
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

const LOCAL_IDS_KEY = 'm2_tracker_local_ids_v1';

export function getOrCreateLocalIdentifiers(
  existingInstallationId?: string | null
): LocalTrackerIdentifiers {
  const fallback: LocalTrackerIdentifiers = {
    installationId: cleanNullableString(existingInstallationId) || generateSecureId('inst', 8),
    localConnectorInstanceId: generateSecureId('conn', 8),
    localDeviceInstallationRef: generateSecureId('devref', 8),
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(LOCAL_IDS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<LocalTrackerIdentifiers>) : {};
    const resolved: LocalTrackerIdentifiers = {
      installationId:
        cleanNullableString(existingInstallationId) ||
        cleanNullableString(parsed.installationId) ||
        fallback.installationId,
      localConnectorInstanceId:
        cleanNullableString(parsed.localConnectorInstanceId) || fallback.localConnectorInstanceId,
      localDeviceInstallationRef:
        cleanNullableString(parsed.localDeviceInstallationRef) || fallback.localDeviceInstallationRef,
    };
    window.localStorage.setItem(LOCAL_IDS_KEY, JSON.stringify(resolved));
    return resolved;
  } catch {
    return fallback;
  }
}

export function detectMobilePlatform(): 'android' | 'ios' | 'desktop' | 'web' {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/windows|macintosh|linux/i.test(ua)) return 'desktop';
  return 'web';
}

export function buildLocationSettingsGuidance(
  platform: 'android' | 'ios' | 'desktop' | 'web'
): SatelliteReadinessReport['settingsGuidance'] {
  if (platform === 'android') {
    return {
      platformLabel: 'Android Device',
      supportsDirectSettingsShortcut: false,
      directSettingsUrl: null,
      steps: [
        'Open your device Settings app.',
        'Tap Location and confirm "Use location" is turned ON.',
        'Open Settings → Apps → Chrome (or your browser) → Permissions → Location.',
        'Select "Allow only while using the app", then return here and tap Recheck.',
      ],
    };
  }
  if (platform === 'ios') {
    return {
      platformLabel: 'iPhone / iPad (iOS)',
      supportsDirectSettingsShortcut: false,
      directSettingsUrl: null,
      steps: [
        'Open the iOS Settings app.',
        'Go to Privacy & Security → Location Services and confirm it is turned ON.',
        'Select Safari Websites (or your browser app) and choose "While Using the App".',
        'Return here and tap Recheck Location Availability.',
      ],
    };
  }
  return {
    platformLabel: 'Desktop Browser',
    supportsDirectSettingsShortcut: false,
    directSettingsUrl: null,
    steps: [
      'Click the padlock or site-info icon on the left side of the address bar.',
      'Find "Location" and set permission to "Allow".',
      'Ensure operating-system Location Services are enabled in System Settings.',
      'Return here and tap Recheck Location Availability.',
    ],
  };
}

export async function detectSatelliteReadiness(options?: {
  accuracyMeters?: number | null;
  deviceLocationServiceAvailable?: boolean | 'unknown';
  lastErrorReason?: string | null;
}): Promise<SatelliteReadinessReport> {
  const checkedAt = new Date().toISOString();
  const browserGeolocationSupported =
    typeof navigator !== 'undefined' && typeof navigator.geolocation !== 'undefined';
  const secureContext =
    typeof window !== 'undefined'
      ? Boolean(
          window.isSecureContext ||
            window.location?.protocol === 'https:' ||
            ['localhost', '127.0.0.1', '::1'].includes((window.location?.hostname || '').toLowerCase())
        )
      : false;
  const mobilePlatform = detectMobilePlatform();
  const mobileLocationSupported =
    browserGeolocationSupported && (mobilePlatform === 'android' || mobilePlatform === 'ios');

  let permissionState: SatelliteReadinessReport['permissionState'] = browserGeolocationSupported
    ? 'prompt'
    : 'unavailable';

  if (browserGeolocationSupported && typeof navigator.permissions?.query === 'function') {
    try {
      const status = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
        permissionState = status.state;
      }
    } catch {
      // Safari / older WebViews may reject permissions query for geolocation
    }
  }

  let deviceLocationServiceAvailable: boolean | 'unknown' =
    options?.deviceLocationServiceAvailable ?? (browserGeolocationSupported && secureContext ? 'unknown' : false);
  if (!browserGeolocationSupported || !secureContext) {
    deviceLocationServiceAvailable = false;
  }

  let lastErrorReason = options?.lastErrorReason ?? null;
  if (!browserGeolocationSupported) {
    lastErrorReason = 'This browser or WebView does not expose geolocation support.';
  } else if (!secureContext) {
    lastErrorReason = 'HTTPS secure context is required by browsers before accessing location.';
  } else if (permissionState === 'denied' && !lastErrorReason) {
    lastErrorReason = 'Location permission is currently denied in browser or device settings.';
  } else if (deviceLocationServiceAvailable === false && !lastErrorReason) {
    lastErrorReason = 'Device location services appear disabled or unavailable.';
  }

  const gpsCapability: SatelliteReadinessReport['gpsCapability'] =
    !browserGeolocationSupported || !secureContext
      ? 'unavailable'
      : permissionState === 'granted' && deviceLocationServiceAvailable === true
      ? 'available'
      : 'unknown';

  const networkLocationCapability: SatelliteReadinessReport['networkLocationCapability'] =
    !browserGeolocationSupported || !secureContext
      ? 'unavailable'
      : typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'unavailable'
      : 'unknown';

  let readinessStatus: ReadinessBadgeStatus;
  let configurationStatus: SatelliteReadinessReport['configurationStatus'];
  if (!browserGeolocationSupported || !secureContext || deviceLocationServiceAvailable === false) {
    readinessStatus = 'UNAVAILABLE';
    configurationStatus = 'unavailable';
  } else if (permissionState === 'granted') {
    readinessStatus = 'READY';
    configurationStatus = 'ready';
  } else if (permissionState === 'denied' || permissionState === 'prompt') {
    readinessStatus = 'PERMISSION REQUIRED';
    configurationStatus = 'permission_required';
  } else {
    readinessStatus = 'DETECTED';
    configurationStatus = 'not_configured';
  }

  return {
    browserGeolocationSupported,
    secureContext,
    deviceLocationServiceAvailable,
    permissionState,
    gpsCapability,
    networkLocationCapability,
    mobilePlatform,
    mobileLocationSupported,
    availableAccuracyMeters:
      typeof options?.accuracyMeters === 'number' && Number.isFinite(options.accuracyMeters)
        ? options.accuracyMeters
        : null,
    readinessStatus,
    configurationStatus,
    lastErrorReason,
    settingsGuidance: buildLocationSettingsGuidance(mobilePlatform),
    checkedAt,
  };
}

function cleanNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isValidUrlString(raw: string, allowLoopbackHttp = true): { valid: boolean; reason?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, reason: 'Empty URL.' };
  if (trimmed.startsWith('/api/')) return { valid: true };
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return { valid: false, reason: 'Disallowed URL scheme.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return { valid: true };
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (parsed.protocol === 'http:' && isLoopback && allowLoopbackHttp) {
      return { valid: true };
    }
    return { valid: false, reason: 'URL must use HTTPS (HTTP allowed only for localhost/127.0.0.1).' };
  } catch {
    return { valid: false, reason: 'Malformed URL syntax.' };
  }
}

export function detectEmbeddedSecrets(value: unknown, currentPath = '$'): string[] {
  const hits: string[] = [];
  const visit = (node: unknown, nodePath: string, depth: number) => {
    if (depth > 10 || node === null || node === undefined) return;
    if (typeof node === 'string') {
      for (const re of SECRET_VALUE_PATTERNS) {
        if (re.test(node)) {
          hits.push(`Potential credential pattern detected at ${nodePath}`);
          break;
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, idx) => visit(item, `${nodePath}[${idx}]`, depth + 1));
      return;
    }
    if (typeof node === 'object') {
      for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
        if (FORBIDDEN_SECRET_KEYS_RE.test(key) && val !== null && val !== undefined && val !== '') {
          hits.push(`Forbidden secret field '${key}' detected at ${nodePath}.${key}`);
        }
        visit(val, `${nodePath}.${key}`, depth + 1);
      }
    }
  };
  visit(value, currentPath, 0);
  return hits;
}

export function assertNoEmbeddedSecrets(payload: unknown): void {
  const leaks = detectEmbeddedSecrets(payload);
  if (leaks.length > 0) {
    throw new Error(`Security block: Manifest contains sensitive data (${leaks[0]}).`);
  }
}

export interface DiscoveryInputs {
  serverDiscovery?: Partial<{
    appName: string | null;
    appSlug: string | null;
    appDescription: string | null;
    packageId: string | null;
    appVersion: string | null;
    buildNumber: string | null;
    platform: UniversalPlatformType | null;
    category: string | null;
    environment: ChildAppEnvironment | null;
    owner: string | null;
    organization: string | null;
    contactEmail: string | null;
    productUrl: string | null;
    productionUrl: string | null;
    developmentUrl: string | null;
    deploymentUrl: string | null;
    backendApiBaseUrl: string | null;
    relativeApiPath: string | null;
    apiVersion: string | null;
    apiDocumentationUrl: string | null;
    hostingProvider: string | null;
    databaseType: string | null;
    framework: string | null;
    backendFramework: string | null;
    technologyStack: string[];
    pwaEnabled: boolean;
    mobileCapacitorConfigured: boolean;
    geolocationSupported: boolean;
    supportedPlatforms: UniversalPlatformType[];
    discoverySources: string[];
  }> | null;
  connectorMetadata?: {
    appName?: string;
    appId?: string;
    appVersion?: string;
    environment?: ChildAppEnvironment;
    platform?: string;
    installationId?: string;
    registrationId?: string;
    capabilities?: readonly string[];
  } | null;
  modules?: DiscoveredModuleSummary[];
  connectionStatus?: string;
  lastHeartbeatAt?: number | null;
  locationPermissionStatus?: string;
  manualConfig?: Partial<TrackerEditableConfig> | null;
}

export function resolveDiscoveredProfile(inputs: DiscoveryInputs): AutoDiscoveredAppInfo {
  const srv = inputs.serverDiscovery || {};
  const meta = inputs.connectorMetadata || {};
  const manual = inputs.manualConfig || {};
  const sources = new Set<string>(srv.discoverySources || []);
  const origins: Record<string, 'auto_discovered' | 'manual_override' | 'missing'> = {};

  const pick = <T extends string | null>(
    field: string,
    manualVal: T | undefined,
    ...autoVals: Array<T | undefined | null>
  ): T | null => {
    const cleanManual = typeof manualVal === 'string' ? (cleanNullableString(manualVal) as T | null) : null;
    if (cleanManual) {
      origins[field] = 'manual_override';
      return cleanManual;
    }
    for (const candidate of autoVals) {
      const cleanAuto = typeof candidate === 'string' ? (cleanNullableString(candidate) as T | null) : null;
      if (cleanAuto) {
        origins[field] = 'auto_discovered';
        return cleanAuto;
      }
    }
    origins[field] = 'missing';
    return null;
  };

  let browserOrigin: string | null = null;
  let browserIsPreview = false;
  let browserIsDev = false;
  let hasBrowserGeo = false;

  if (typeof window !== 'undefined' && window.location?.origin) {
    browserOrigin = window.location.origin;
    const h = (window.location.hostname || '').toLowerCase();
    browserIsDev = h === 'localhost' || h === '127.0.0.1' || h === '::1';
    browserIsPreview = browserIsDev || h.startsWith('ais-dev-') || h.startsWith('ais-pre-');
    sources.add('runtime.window.location');
  }
  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    hasBrowserGeo = true;
    sources.add('runtime.navigator.geolocation');
  }
  if (inputs.modules && inputs.modules.length > 0) {
    sources.add('runtime.engine_registry');
  }
  if (meta.appName || meta.appVersion) {
    sources.add('connector.metadata');
  }

  const detectedEnv: ChildAppEnvironment | null =
    (manual.environment as ChildAppEnvironment | null | undefined) ||
    srv.environment ||
    meta.environment ||
    (browserIsDev ? 'development' : browserIsPreview ? 'preview' : browserOrigin ? 'production' : null);

  origins.environment = manual.environment
    ? 'manual_override'
    : detectedEnv
    ? 'auto_discovered'
    : 'missing';

  const supportedPlatforms: UniversalPlatformType[] =
    Array.isArray(srv.supportedPlatforms) && srv.supportedPlatforms.length > 0
      ? srv.supportedPlatforms
      : ['web', 'pwa', 'android', 'ios', 'full_stack'];

  const appName = pick('appName', manual.appName, srv.appName, meta.appName);
  const appSlug =
    cleanNullableString(srv.appSlug) ||
    (appName ? slugifyAppName(appName, 'CHILD-APP').toLowerCase() : null);
  origins.appSlug = appSlug ? 'auto_discovered' : 'missing';
  const appDescription = pick('appDescription', manual.appDescription, srv.appDescription);
  const packageId = pick('packageId', manual.packageId, srv.packageId);
  const appVersion = pick('appVersion', manual.appVersion, srv.appVersion, meta.appVersion);
  const buildNumber = pick('buildNumber', undefined, srv.buildNumber);
  const platform = pick<UniversalPlatformType>(
    'platform',
    manual.platform ?? undefined,
    srv.platform,
    srv.mobileCapacitorConfigured ? 'full_stack' : null,
    meta.platform === 'android' || meta.platform === 'ios' || meta.platform === 'web'
      ? (meta.platform as UniversalPlatformType)
      : null
  );
  const category = pick('category', manual.category, srv.category);

  // Fixed Organization & Owner defaults — always populated and consistent
  const owner = cleanNullableString(manual.owner) || cleanNullableString(srv.owner) || DEFAULT_OWNER_NAME;
  origins.owner =
    manual.owner && manual.owner !== DEFAULT_OWNER_NAME ? 'manual_override' : 'auto_discovered';
  const organization =
    cleanNullableString(manual.organization) ||
    cleanNullableString(srv.organization) ||
    DEFAULT_ORGANIZATION_NAME;
  origins.organization =
    manual.organization && manual.organization !== DEFAULT_ORGANIZATION_NAME
      ? 'manual_override'
      : 'auto_discovered';

  const contactEmail = pick('contactEmail', manual.contactEmail, srv.contactEmail);
  const deploymentUrl = pick('deploymentUrl', manual.deploymentUrl, srv.deploymentUrl, browserOrigin);
  // Keep Product URL, Production URL, and API Base URL strictly separate from Development URL
  const productionUrl = pick(
    'productionUrl',
    manual.productionUrl,
    srv.productionUrl,
    browserOrigin && !browserIsPreview ? browserOrigin : null
  );
  const productUrl = pick(
    'productUrl',
    manual.productUrl,
    srv.productUrl
  );
  const developmentUrl = pick(
    'developmentUrl',
    manual.developmentUrl,
    srv.developmentUrl,
    browserOrigin && browserIsPreview ? browserOrigin : null
  );
  // Never confuse a relative API path with a verified public API Base URL
  const srvApiBaseRaw = cleanNullableString(srv.backendApiBaseUrl);
  const verifiedPublicSrvApiBase =
    srvApiBaseRaw && /^https:\/\//i.test(srvApiBaseRaw) ? srvApiBaseRaw : null;
  const relativeApiPath =
    cleanNullableString(srv.relativeApiPath) ||
    (srvApiBaseRaw && srvApiBaseRaw.startsWith('/') ? srvApiBaseRaw : DEFAULT_RELATIVE_API_PATH);
  const backendApiBaseUrl = pick(
    'backendApiBaseUrl',
    manual.backendApiBaseUrl,
    verifiedPublicSrvApiBase
  );
  const apiDocumentationUrl = pick(
    'apiDocumentationUrl',
    manual.apiDocumentationUrl,
    srv.apiDocumentationUrl
  );
  const apiVersion = pick(
    'apiVersion',
    manual.apiVersion,
    srv.apiVersion,
    CANONICAL_API_CONTRACT
  );
  const hostingProvider = pick('hostingProvider', manual.hostingProvider, srv.hostingProvider);
  const databaseType = pick('databaseType', manual.databaseType, srv.databaseType);
  const framework = pick('framework', manual.framework, srv.framework);
  const backendFramework = pick('backendFramework', undefined, srv.backendFramework);
  const technologyStack = Array.isArray(srv.technologyStack) && srv.technologyStack.length > 0
    ? srv.technologyStack
    : framework
    ? framework.split('+').map((s) => s.trim()).filter(Boolean)
    : [];

  const capSet = new Set<string>(meta.capabilities || []);
  capSet.add('universal_tracker_json_export');
  capSet.add('api_integration');
  capSet.add('module_communication');
  capSet.add('data_synchronization');
  capSet.add('event_communication');
  if (srv.pwaEnabled) capSet.add('pwa_installable');
  if (hasBrowserGeo || srv.geolocationSupported) capSet.add('consent_gated_location_sharing');

  return {
    appName,
    appSlug,
    appDescription,
    packageId,
    appVersion,
    buildNumber,
    platform,
    category,
    environment: detectedEnv,
    owner,
    organization,
    contactEmail,
    productUrl,
    deploymentUrl,
    productionUrl,
    developmentUrl,
    backendApiBaseUrl,
    relativeApiPath,
    apiDocumentationUrl,
    apiVersion,
    hostingProvider,
    databaseType,
    framework,
    backendFramework,
    technologyStack,
    pwaEnabled: Boolean(srv.pwaEnabled),
    mobileCapacitorConfigured: Boolean(srv.mobileCapacitorConfigured),
    supportedPlatforms,
    modules: inputs.modules || [],
    capabilities: Array.from(capSet),
    globalCommunicationSupported: true,
    geolocationSupported: Boolean(manual.geolocationSupported ?? (hasBrowserGeo || srv.geolocationSupported)),
    authMethod: manual.apiAuthMethod || 'session_token_with_per_app_hmac_pairing',
    authProtocol: 'Bearer HMAC-SHA256 + Refresh Rotation',
    applicationStatus: inputs.connectionStatus || 'operational',
    discoverySources: Array.from(sources),
    fieldOrigins: origins,
  };
}

export function buildTrackingRegistrationJson(params: {
  profile: AutoDiscoveredAppInfo;
  config: TrackerEditableConfig;
  assignedAppId?: string | null;
  registrationId?: string | null;
  installationId?: string | null;
  localIdentifiers?: Partial<LocalTrackerIdentifiers> | null;
  satelliteReadiness?: SatelliteReadinessReport | null;
  connectionStatus?: string;
  lastHeartbeatAt?: number | null;
  locationPermissionStatus?: string;
  isPreviewHost?: boolean;
  isHttpsEndpoint?: boolean;
  isLoopbackEndpoint?: boolean;
}): M2TrackingRegistrationJson {
  const { profile, config } = params;
  const nowMs = Date.now();
  const manualOverridesApplied = Object.entries(profile.fieldOrigins)
    .filter(([, origin]) => origin === 'manual_override')
    .map(([field]) => field);

  const exportFileName = buildExportFileName(profile.appName, profile.appVersion);
  const resolvedAppId = cleanNullableString(params.assignedAppId ?? config.appId);
  const isAssigned = Boolean(resolvedAppId && params.registrationId);

  const localIds = getOrCreateLocalIdentifiers(
    params.localIdentifiers?.installationId ?? params.installationId
  );
  const resolvedInstallationId =
    cleanNullableString(params.localIdentifiers?.installationId ?? params.installationId) ||
    localIds.installationId;
  const resolvedConnectorInstanceId =
    cleanNullableString(params.localIdentifiers?.localConnectorInstanceId) ||
    localIds.localConnectorInstanceId;
  const resolvedDeviceRef =
    cleanNullableString(params.localIdentifiers?.localDeviceInstallationRef) ||
    localIds.localDeviceInstallationRef;
  const manifestGenerationId = generateSecureId('gen', 8);
  const exportId = generateSecureId('exp', 8);

  const secureStatus: 'tls_https_required' | 'loopback_dev_only' | 'unconfigured' =
    params.isHttpsEndpoint
      ? 'tls_https_required'
      : params.isLoopbackEndpoint
      ? 'loopback_dev_only'
      : profile.backendApiBaseUrl?.startsWith('https://')
      ? 'tls_https_required'
      : profile.backendApiBaseUrl?.startsWith('http://127.0.0.1') ||
        profile.backendApiBaseUrl?.startsWith('http://localhost')
      ? 'loopback_dev_only'
      : 'unconfigured';

  // Fixed Organization & Owner defaults — guaranteed non-blank across every generated manifest
  const resolvedOwner =
    cleanNullableString(config.owner) ||
    cleanNullableString(profile.owner) ||
    DEFAULT_OWNER_NAME;
  const resolvedOrg =
    cleanNullableString(config.organization) ||
    cleanNullableString(profile.organization) ||
    DEFAULT_ORGANIZATION_NAME;

  const resolvedProductUrl = cleanNullableString(config.productUrl ?? profile.productUrl);
  const resolvedProductionUrl = cleanNullableString(config.productionUrl ?? profile.productionUrl);
  const resolvedLat = typeof config.gpsLatitude === 'number' && Number.isFinite(config.gpsLatitude)
    ? config.gpsLatitude
    : null;
  const resolvedLng = typeof config.gpsLongitude === 'number' && Number.isFinite(config.gpsLongitude)
    ? config.gpsLongitude
    : null;
  const resolvedAccuracy =
    typeof config.locationAccuracyMeters === 'number' && Number.isFinite(config.locationAccuracyMeters)
      ? config.locationAccuracyMeters
      : null;
  const resolvedLocationSource: SatelliteLocationSource | null =
    config.locationSource || (resolvedLat !== null && resolvedLng !== null ? 'manual' : null);
  const resolvedPermissionStatus =
    cleanNullableString(config.locationPermissionStatusOverride) ||
    params.satelliteReadiness?.permissionState ||
    cleanNullableString(params.locationPermissionStatus) ||
    'prompt';
  const rawApiBase = cleanNullableString(
    config.backendApiBaseUrl ?? profile.backendApiBaseUrl
  );
  // Keep relative API path separate from public API Base URL
  const resolvedApiBaseUrl = rawApiBase && !rawApiBase.startsWith('/') ? rawApiBase : null;
  const resolvedRelativeApiPath =
    (rawApiBase && rawApiBase.startsWith('/') ? rawApiBase : null) ||
    profile.relativeApiPath ||
    DEFAULT_RELATIVE_API_PATH;

  const resolvedApiVersion = cleanNullableString(config.apiVersion ?? profile.apiVersion) || CANONICAL_API_CONTRACT;
  const resolvedApiProtocol = config.apiProtocol ?? config.communicationProtocol ?? 'https_rest';
  const resolvedApiStatus: ApiIntegrationStatus =
    params.connectionStatus === 'CONNECTED' || params.connectionStatus === 'ONLINE'
      ? 'connected'
      : resolvedApiBaseUrl
      ? config.apiIntegrationStatus || 'configured'
      : 'pending_setup';
  const resolvedApiCapabilities =
    Array.isArray(config.apiCapabilities) && config.apiCapabilities.length > 0
      ? config.apiCapabilities.map((c) => c.trim()).filter(Boolean)
      : [
          ...(config.apiIntegrationSupport ? ['api_integration'] : []),
          ...(config.moduleCommunicationSupport ? ['module_communication'] : []),
          ...(config.dataSynchronizationSupport ? ['data_synchronization'] : []),
          ...(config.eventCommunicationSupport ? ['event_communication'] : []),
        ];
  const resolvedApiDocUrl = cleanNullableString(
    config.apiDocumentationUrl !== undefined ? config.apiDocumentationUrl : profile.apiDocumentationUrl
  );
  const resolvedUrlSource: 'verified_production' | 'manual_override' | 'unconfigured' =
    cleanNullableString(config.productUrl) || cleanNullableString(config.productionUrl)
      ? 'manual_override'
      : resolvedProductionUrl
      ? 'verified_production'
      : 'unconfigured';

  const pendingPostDeploymentUrls: string[] = [];
  if (!resolvedProductUrl) pendingPostDeploymentUrls.push('productUrl');
  if (!resolvedProductionUrl) pendingPostDeploymentUrls.push('productionUrl');
  if (!resolvedApiBaseUrl) pendingPostDeploymentUrls.push('apiBaseUrl');

  const satReady = params.satelliteReadiness;
  const satCapabilityStatus =
    satReady?.readinessStatus ||
    (profile.geolocationSupported ? 'DETECTED' : 'UNAVAILABLE');
  const satConfigStatus =
    resolvedLat !== null && resolvedLng !== null
      ? 'configured'
      : satReady?.configurationStatus || 'not_configured';

  const excludedSecretCategories = [
    'passwords',
    'database_passwords',
    'database_connection_strings',
    'private_keys',
    'api_secrets',
    'permanent_tokens',
    'session_tokens',
    'refresh_tokens',
    'authentication_secrets',
  ];

  const manifest: M2TrackingRegistrationJson = {
    schemaVersion: TRACKING_MANIFEST_SCHEMA_VERSION,
    connectorVersion: M2_UCTC_VERSION,
    contractVersion: CANONICAL_API_CONTRACT,
    masterDashboardCompatibility: FATHER_DASHBOARD_VERSION,
    registrationType: TRACKING_REGISTRATION_TYPE,
    applicationIdentity: {
      appName: profile.appName,
      appSlug: profile.appSlug || slugifyAppName(profile.appName, 'CHILD-APP').toLowerCase(),
      appId: resolvedAppId,
      appIdStatus: isAssigned ? 'assigned' : 'pending_master_assignment',
      registrationId: cleanNullableString(params.registrationId),
      installationId: resolvedInstallationId,
      description: profile.appDescription,
      category: profile.category,
      classification: profile.category,
      buildNumber: profile.buildNumber,
    },
    packageInformation: {
      packageId: profile.packageId,
      appVersion: profile.appVersion,
      buildNumber: profile.buildNumber,
      connectorPackage: M2_UCTC_PACKAGE_ID,
      connectorVersion: M2_UCTC_VERSION,
      framework: profile.framework,
      backendFramework: profile.backendFramework,
      technologyStack: profile.technologyStack,
      databaseType: profile.databaseType,
    },
    platformInformation: {
      platform: profile.platform,
      supportedPlatforms: profile.supportedPlatforms,
      pwaEnabled: profile.pwaEnabled,
      mobileCapacitorConfigured: profile.mobileCapacitorConfigured,
    },
    environmentConfiguration: {
      environment: profile.environment,
      isPreviewHost: Boolean(params.isPreviewHost),
    },
    deploymentInformation: {
      productionUrl: resolvedProductionUrl,
      developmentUrl: profile.developmentUrl,
      deploymentUrl: profile.deploymentUrl,
      backendApiBaseUrl: resolvedApiBaseUrl,
      relativeApiPath: resolvedRelativeApiPath,
      hostingProvider: profile.hostingProvider,
      applicationStatus: params.connectionStatus || profile.applicationStatus || 'operational',
      postDeploymentMasterFields: POST_DEPLOYMENT_MASTER_FIELDS,
    },
    ownerInformation: {
      owner: resolvedOwner,
      organization: resolvedOrg,
      contactEmail: profile.contactEmail,
    },
    organizationInformation: {
      organizationName: resolvedOrg,
      owner: resolvedOwner,
      contactEmail: profile.contactEmail,
      defaultApplied:
        resolvedOrg === DEFAULT_ORGANIZATION_NAME && resolvedOwner === DEFAULT_OWNER_NAME,
      fixedDefaultsEnforced: true,
    },
    productInformation: {
      productUrl: resolvedProductUrl,
      productionUrl: resolvedProductionUrl,
      developmentUrl: profile.developmentUrl,
      hostingProvider: profile.hostingProvider,
      urlSource: resolvedUrlSource,
      pendingPostDeploymentUrls,
    },
    moduleRegistry: profile.modules,
    applicationCapabilities: profile.capabilities,
    globalCommunication: {
      enabled: config.communicationEnabled,
      protocol: config.communicationProtocol,
      supportedCapabilities: [
        ...(config.apiIntegrationSupport ? ['api_integration'] : []),
        ...(config.moduleCommunicationSupport ? ['module_communication'] : []),
        ...(config.dataSynchronizationSupport ? ['data_synchronization'] : []),
        ...(config.eventCommunicationSupport ? ['event_communication'] : []),
      ],
      apiIntegrationSupport: config.apiIntegrationSupport,
      moduleCommunicationSupport: config.moduleCommunicationSupport,
      dataSynchronizationSupport: config.dataSynchronizationSupport,
      eventCommunicationSupport: config.eventCommunicationSupport,
      connectionStatus: params.connectionStatus || 'NOT CONFIGURED',
    },
    heartbeatConfiguration: {
      enabled: config.heartbeatEnabled,
      intervalSeconds: config.heartbeatIntervalSeconds,
      intervalMs: Math.round(config.heartbeatIntervalSeconds * 1000),
      lastHeartbeatAt: params.lastHeartbeatAt ?? null,
      connectionTimeoutMs: config.connectionTimeoutMs,
      retryPolicy: {
        maxAttempts: config.retryMaxAttempts,
        backoffMs: config.retryBackoffMs,
        strategy: 'exponential',
      },
      connectionRecoverySupport: config.connectionRecoverySupport,
    },
    satelliteConfiguration: {
      geolocationSupported: Boolean(
        satReady?.browserGeolocationSupported ??
          (config.geolocationSupported || profile.geolocationSupported)
      ),
      gpsLatitude: resolvedLat,
      gpsLongitude: resolvedLng,
      satelliteLatitude: resolvedLat,
      satelliteLongitude: resolvedLng,
      locationAccuracyMeters: resolvedAccuracy,
      locationSource: resolvedLocationSource,
      coordinateAcquiredAt:
        resolvedLat !== null && resolvedLng !== null
          ? cleanNullableString(config.coordinateAcquiredAt)
          : null,
      locationUpdateIntervalSeconds: config.locationUpdateIntervalSeconds,
      locationPermissionStatus: resolvedPermissionStatus,
      locationCapabilityStatus: satCapabilityStatus,
      satelliteConfigurationStatus: satConfigStatus,
      secureContext: satReady?.secureContext,
      browserGeolocationSupported: satReady?.browserGeolocationSupported,
      mobileLocationSupported: satReady?.mobileLocationSupported,
      networkLocationAvailable:
        satReady?.networkLocationCapability === 'available'
          ? true
          : satReady?.networkLocationCapability === 'unavailable'
          ? false
          : 'unknown',
      autoCollectUserGps: false,
      coordinateMode: 'manual_or_explicit_consent_only',
      scope: 'application_site_reference',
    },
    securityRequirements: {
      authenticationMethod: cleanNullableString(config.apiAuthMethod) || profile.authMethod,
      supportedAuthenticationProtocol: profile.authProtocol,
      secureCommunicationStatus: secureStatus,
      tokenAuthenticationSupport: true,
      credentialRotationSupport: true,
      apiPermissionRequirements: [
        'tracking:app:register',
        'tracking:app:heartbeat',
        'tracking:connection:status',
        'tracking:credentials:rotate',
        'tracking:location:consent_gated',
      ],
      containsSecrets: false,
    },
    securityConfiguration: {
      authenticationMethod: cleanNullableString(config.apiAuthMethod) || profile.authMethod,
      supportedAuthenticationProtocol: profile.authProtocol,
      secureCommunicationStatus: secureStatus,
      tokenAuthenticationSupport: true,
      credentialRotationSupport: true,
      containsSecrets: false,
      excludedSecretCategories,
    },
    apiIntegrationRequirements: {
      apiBaseUrl: resolvedApiBaseUrl,
      relativeApiPath: resolvedRelativeApiPath,
      apiContractVersion: CANONICAL_API_CONTRACT,
      apiVersion: resolvedApiVersion,
      apiProtocol: resolvedApiProtocol,
      apiIntegrationStatus: resolvedApiStatus,
      apiAuthenticationMethod: cleanNullableString(config.apiAuthMethod) || profile.authMethod,
      supportedAuthenticationProtocols: [profile.authProtocol, 'X-Tracking-Token Bearer'],
      apiCapabilities: resolvedApiCapabilities,
      apiDocumentationUrl: resolvedApiDocUrl,
      masterImportTarget: M2_MASTER_IMPORT_PATH,
      registrationEndpoint: '/api/tracking/apps/import-manifest',
      requiredEndpoints: [
        'GET /api/tracking/health',
        'GET /api/tracking/discovery',
        'POST /api/tracking/handshake',
        'POST /api/tracking/apps/import-manifest',
        'POST /api/tracking/apps/register',
        'POST /api/tracking/apps/validate',
        'POST /api/tracking/apps/rotate-credentials',
        'POST /api/tracking/heartbeat',
        'POST /api/tracking/connection/status',
        'POST /api/tracking/connection/disconnect',
        'POST /api/tracking/connection/reconnect',
      ],
      requiredHeaders: ['Content-Type: application/json', 'Authorization: Bearer <short-lived-token>'],
      pairingFlow: [
        '1. Child App automatically discovers metadata, stack, API contract, and Satellite readiness',
        '2. Generate tracking registration JSON manifest (M2-TRACK-[APP-NAME]-[VERSION].json)',
        '3. Validate manifest schema, required identity, and zero-secret guarantee',
        '4. Import JSON into M2 Master App Registration Console',
        '5. Complete the 3 post-deployment URLs in M2 Master: Product URL, Production URL, API Base URL',
        '6. M2 Master assigns authoritative App ID, Registration ID & one-time pairing credentials',
        '7. Complete authenticated handshake & activate heartbeat monitoring',
      ],
    },
    installationInformation: {
      installationId: resolvedInstallationId,
      localConnectorInstanceId: resolvedConnectorInstanceId,
      manifestGenerationId,
      exportId,
      localDeviceInstallationRef: resolvedDeviceRef,
      authoritativeIdsPendingFromMaster: ['appId', 'registrationId', 'appCredentialId'],
    },
    metadata: {
      sourceAppSlug: slugifyAppName(profile.appName, 'CHILD-APP'),
      exportFileName,
      manifestGenerationId,
      exportId,
      discoverySources: profile.discoverySources,
      manualOverridesApplied,
      pendingMasterFields: pendingPostDeploymentUrls,
      notes: cleanNullableString(config.notes),
    },
    generatedAt: new Date(nowMs).toISOString(),
    generatedAtMs: nowMs,
  };

  assertNoEmbeddedSecrets(manifest);
  return manifest;
}

export function validateTrackingRegistrationJson(
  input: unknown
): TrackingManifestValidationResult {
  const missingFields: string[] = [];
  const missingOptionalFields: string[] = [];
  const pendingMasterFields: string[] = [];
  const invalidFields: Array<{ field: string; reason: string }> = [];
  const warnings: string[] = [];
  const unsupportedCapabilities: string[] = [];
  let totalFields = 0;
  let validFields = 0;

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      valid: false,
      exportReady: 'BLOCKED',
      totalFields: 1,
      validFields: 0,
      missingFields: ['root'],
      missingOptionalFields: [],
      pendingMasterFields: [...POST_DEPLOYMENT_MASTER_FIELDS],
      invalidFields: [{ field: 'root', reason: 'Tracking registration manifest must be a JSON object.' }],
      warnings: [],
      unsupportedCapabilities: [],
      secretLeaks: [],
    };
  }

  const secretLeaks = detectEmbeddedSecrets(input);
  const obj = input as Partial<M2TrackingRegistrationJson>;

  const checkRequired = (field: string, value: unknown, validator?: (v: unknown) => string | null) => {
    totalFields++;
    if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
      missingFields.push(field);
      return;
    }
    if (validator) {
      const err = validator(value);
      if (err) {
        invalidFields.push({ field, reason: err });
        return;
      }
    }
    validFields++;
  };

  const checkOptional = (field: string, value: unknown, validator?: (v: unknown) => string | null, warnIfMissing = false) => {
    totalFields++;
    if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
      missingOptionalFields.push(field);
      if (warnIfMissing) missingFields.push(field);
      return;
    }
    if (validator) {
      const err = validator(value);
      if (err) {
        invalidFields.push({ field, reason: err });
        return;
      }
    }
    validFields++;
  };

  // Schema & version checks
  checkRequired('schemaVersion', obj.schemaVersion, (v) =>
    v === TRACKING_MANIFEST_SCHEMA_VERSION ? null : `Expected '${TRACKING_MANIFEST_SCHEMA_VERSION}'.`
  );
  checkRequired('connectorVersion', obj.connectorVersion, (v) =>
    typeof v === 'string' && VERSION_RE.test(v) ? null : 'Must be a valid semver version.'
  );
  checkRequired('contractVersion', obj.contractVersion, (v) =>
    v === CANONICAL_API_CONTRACT || v === 'v1' ? null : `Expected '${CANONICAL_API_CONTRACT}'.`
  );
  checkRequired('registrationType', obj.registrationType, (v) =>
    v === TRACKING_REGISTRATION_TYPE ? null : `Expected '${TRACKING_REGISTRATION_TYPE}'.`
  );

  // Identity
  const id = obj.applicationIdentity;
  checkRequired('applicationIdentity.appName', id?.appName);
  checkOptional('applicationIdentity.description', id?.description, undefined, true);
  checkOptional('applicationIdentity.category', id?.category, undefined, true);
  checkOptional('applicationIdentity.installationId', id?.installationId);

  // Package
  const pkg = obj.packageInformation;
  checkRequired('packageInformation.packageId', pkg?.packageId, (v) =>
    typeof v === 'string' && PACKAGE_ID_RE.test(v.trim())
      ? null
      : 'Use reverse-DNS format (e.g. com.company.app).'
  );
  checkRequired('packageInformation.appVersion', pkg?.appVersion, (v) =>
    typeof v === 'string' && VERSION_RE.test(v.trim()) ? null : 'Use semver format (e.g. 1.0.0).'
  );
  checkOptional('packageInformation.framework', pkg?.framework, undefined, true);
  checkOptional('packageInformation.databaseType', pkg?.databaseType, undefined, true);

  // Platform & Environment
  const validPlatforms = new Set<string>([
    'web',
    'pwa',
    'android',
    'ios',
    'backend',
    'full_stack',
    'cross_platform',
  ]);
  checkRequired('platformInformation.platform', obj.platformInformation?.platform, (v) =>
    typeof v === 'string' && validPlatforms.has(v) ? null : 'Unsupported platform identifier.'
  );
  const validEnvs = new Set<string>(['development', 'preview', 'production']);
  checkRequired('environmentConfiguration.environment', obj.environmentConfiguration?.environment, (v) =>
    typeof v === 'string' && validEnvs.has(v) ? null : 'Must be development, preview, or production.'
  );

  // Product & Deployment URLs
  const dep = obj.deploymentInformation;
  const prodInfo = obj.productInformation;
  checkOptional('productInformation.productUrl', prodInfo?.productUrl, (v) => {
    const r = isValidUrlString(String(v), false);
    return r.valid ? null : r.reason || 'Product URL must use HTTPS.';
  });
  checkOptional('deploymentInformation.productionUrl', dep?.productionUrl, (v) => {
    const r = isValidUrlString(String(v), false);
    return r.valid ? null : r.reason || 'Production URL must use HTTPS.';
  }, true);
  checkOptional('deploymentInformation.developmentUrl', dep?.developmentUrl, (v) => {
    const r = isValidUrlString(String(v), true);
    return r.valid ? null : r.reason || 'Invalid development URL.';
  });
  checkOptional('deploymentInformation.backendApiBaseUrl', dep?.backendApiBaseUrl, (v) => {
    const r = isValidUrlString(String(v), true);
    return r.valid ? null : r.reason || 'Invalid backend API base URL.';
  });
  checkOptional('deploymentInformation.hostingProvider', dep?.hostingProvider, undefined, true);

  // Organization & Owner
  const owner = obj.ownerInformation;
  const orgInfo = obj.organizationInformation;
  const resolvedOrgName = owner?.organization ?? orgInfo?.organizationName ?? null;
  checkOptional('ownerInformation.owner', owner?.owner, undefined, true);
  checkOptional('ownerInformation.organization', resolvedOrgName);
  checkOptional('ownerInformation.contactEmail', owner?.contactEmail, (v) =>
    typeof v === 'string' && EMAIL_RE.test(v.trim()) ? null : 'Invalid email address format.'
  );

  // Global Communication
  const comm = obj.globalCommunication;
  totalFields++;
  if (!comm || typeof comm.enabled !== 'boolean') {
    missingFields.push('globalCommunication.enabled');
  } else {
    validFields++;
  }
  const validProtocols = new Set(['https_rest', 'https_rest_sse', 'https_rest_ws']);
  checkRequired('globalCommunication.protocol', comm?.protocol, (v) =>
    typeof v === 'string' && validProtocols.has(v) ? null : 'Unsupported communication protocol.'
  );

  // API Configuration (optional, backward-compatible)
  const apiReq = obj.apiIntegrationRequirements;
  checkOptional('apiIntegrationRequirements.apiBaseUrl', apiReq?.apiBaseUrl, (v) => {
    const r = isValidUrlString(String(v), true);
    return r.valid ? null : r.reason || 'Invalid API Base URL.';
  });
  checkOptional('apiIntegrationRequirements.apiVersion', apiReq?.apiVersion, (v) =>
    typeof v === 'string' && /^[a-z0-9][a-z0-9._-]{0,39}$/i.test(v.trim())
      ? null
      : 'API Version must use alphanumeric version format (e.g. 4.0.0-M2FT or v1).'
  );
  if (apiReq?.apiProtocol !== null && apiReq?.apiProtocol !== undefined) {
    checkOptional('apiIntegrationRequirements.apiProtocol', apiReq.apiProtocol, (v) =>
      typeof v === 'string' && validProtocols.has(v) ? null : 'Unsupported API protocol.'
    );
  }
  const validApiStatuses = new Set(['configured', 'connected', 'pending_setup', 'unconfigured', 'disabled']);
  if (apiReq?.apiIntegrationStatus !== null && apiReq?.apiIntegrationStatus !== undefined) {
    checkOptional('apiIntegrationRequirements.apiIntegrationStatus', apiReq.apiIntegrationStatus, (v) =>
      typeof v === 'string' && validApiStatuses.has(v) ? null : 'Unsupported API integration status.'
    );
  }
  checkOptional('apiIntegrationRequirements.apiDocumentationUrl', apiReq?.apiDocumentationUrl, (v) => {
    const r = isValidUrlString(String(v), false);
    return r.valid ? null : r.reason || 'API Documentation URL must use HTTPS.';
  });

  // Heartbeat
  const hb = obj.heartbeatConfiguration;
  checkRequired('heartbeatConfiguration.intervalSeconds', hb?.intervalSeconds, (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 5 && n <= 3600 ? null : 'Must be between 5 and 3600 seconds.';
  });
  checkRequired('heartbeatConfiguration.connectionTimeoutMs', hb?.connectionTimeoutMs, (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 1000 && n <= 120000 ? null : 'Must be between 1000 and 120000 ms.';
  });
  checkRequired('heartbeatConfiguration.retryPolicy.maxAttempts', hb?.retryPolicy?.maxAttempts, (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 10 ? null : 'Must be between 0 and 10 attempts.';
  });

  // Satellite / Geolocation (supports both gpsLatitude/gpsLongitude and satelliteLatitude/satelliteLongitude)
  const sat = obj.satelliteConfiguration;
  const effLat = sat?.satelliteLatitude ?? sat?.gpsLatitude;
  const effLng = sat?.satelliteLongitude ?? sat?.gpsLongitude;
  if (
    sat?.satelliteLatitude !== null &&
    sat?.satelliteLatitude !== undefined &&
    sat?.gpsLatitude !== null &&
    sat?.gpsLatitude !== undefined &&
    Number(sat.satelliteLatitude) !== Number(sat.gpsLatitude)
  ) {
    invalidFields.push({
      field: 'satelliteConfiguration.satelliteLatitude',
      reason: 'satelliteLatitude and gpsLatitude must match when both are provided.',
    });
  }
  if (
    sat?.satelliteLongitude !== null &&
    sat?.satelliteLongitude !== undefined &&
    sat?.gpsLongitude !== null &&
    sat?.gpsLongitude !== undefined &&
    Number(sat.satelliteLongitude) !== Number(sat.gpsLongitude)
  ) {
    invalidFields.push({
      field: 'satelliteConfiguration.satelliteLongitude',
      reason: 'satelliteLongitude and gpsLongitude must match when both are provided.',
    });
  }
  const hasLat = effLat !== null && effLat !== undefined;
  const hasLng = effLng !== null && effLng !== undefined;
  if (hasLat !== hasLng) {
    invalidFields.push({
      field: 'satelliteConfiguration.coordinates',
      reason: 'Provide both Satellite Latitude and Satellite Longitude together, or leave both empty.',
    });
  } else if (hasLat && hasLng) {
    checkOptional('satelliteConfiguration.gpsLatitude', effLat, (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= -90 && n <= 90 ? null : 'Latitude must be between -90 and 90.';
    });
    checkOptional('satelliteConfiguration.gpsLongitude', effLng, (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= -180 && n <= 180 ? null : 'Longitude must be between -180 and 180.';
    });
  } else {
    missingOptionalFields.push('satelliteConfiguration.gpsLatitude', 'satelliteConfiguration.gpsLongitude');
  }
  checkOptional('satelliteConfiguration.locationAccuracyMeters', sat?.locationAccuracyMeters, (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? null : 'Location accuracy must be >= 0 meters.';
  });
  const validSources = new Set(['manual', 'gps_consented', 'network_consented', 'configured_site', 'unknown']);
  if (sat?.locationSource !== null && sat?.locationSource !== undefined) {
    checkOptional('satelliteConfiguration.locationSource', sat.locationSource, (v) =>
      typeof v === 'string' && validSources.has(v) ? null : 'Unsupported location source.'
    );
  }
  if ((sat?.autoCollectUserGps as boolean | undefined) === true) {
    invalidFields.push({
      field: 'satelliteConfiguration.autoCollectUserGps',
      reason: 'Automatic user GPS collection is disallowed; must remain false.',
    });
  }

  // Capabilities check
  totalFields++;
  if (Array.isArray(obj.applicationCapabilities)) {
    for (const cap of obj.applicationCapabilities) {
      if (typeof cap !== 'string' || !SUPPORTED_CAPABILITY_ALLOWLIST.has(cap)) {
        unsupportedCapabilities.push(String(cap));
      }
    }
    if (unsupportedCapabilities.length > 0) {
      warnings.push(`Unsupported capability flag(s): ${unsupportedCapabilities.join(', ')}`);
    } else {
      validFields++;
    }
  } else {
    missingFields.push('applicationCapabilities');
  }

  // Timestamp check
  checkRequired('generatedAt', obj.generatedAt, (v) =>
    typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? null : 'Must be a valid ISO 8601 timestamp.'
  );

  // Critical blocker fields (missing optional fields NEVER block export)
  const criticalMissing = missingFields.filter((f) =>
    [
      'schemaVersion',
      'connectorVersion',
      'contractVersion',
      'registrationType',
      'applicationIdentity.appName',
      'packageInformation.packageId',
      'packageInformation.appVersion',
      'platformInformation.platform',
      'environmentConfiguration.environment',
      'globalCommunication.enabled',
      'globalCommunication.protocol',
      'heartbeatConfiguration.intervalSeconds',
      'heartbeatConfiguration.connectionTimeoutMs',
      'heartbeatConfiguration.retryPolicy.maxAttempts',
      'generatedAt',
    ].includes(f)
  );

  if (!cleanNullableString(prodInfo?.productUrl)) {
    pendingMasterFields.push('productUrl');
  }
  if (!cleanNullableString(dep?.productionUrl)) {
    pendingMasterFields.push('productionUrl');
  }
  const hasPublicApiBase =
    Boolean(cleanNullableString(apiReq?.apiBaseUrl) && !String(apiReq?.apiBaseUrl).startsWith('/')) ||
    Boolean(cleanNullableString(dep?.backendApiBaseUrl) && !String(dep?.backendApiBaseUrl).startsWith('/'));
  if (!hasPublicApiBase) {
    pendingMasterFields.push('apiBaseUrl');
  }

  if (obj.environmentConfiguration?.isPreviewHost) {
    warnings.push('Generated in a preview/development host. Complete Product URL, Production URL, and API Base URL in M2 Master after deployment.');
  }
  if (missingFields.includes('deploymentInformation.productionUrl')) {
    warnings.push('Production URL is pending post-deployment entry in M2 Master (kept null — not invented).');
  }
  if (!cleanNullableString(prodInfo?.productUrl)) {
    warnings.push('Product URL is pending post-deployment entry in M2 Master (kept null — not invented).');
  }
  if (!hasPublicApiBase) {
    warnings.push('Public API Base URL is pending post-deployment entry in M2 Master (relative path kept separately).');
  }
  if (missingFields.includes('ownerInformation.owner')) {
    warnings.push('Owner information is missing; default should be M2master.');
  }

  const blocked = criticalMissing.length > 0 || invalidFields.length > 0 || secretLeaks.length > 0;
  const exportReady: ExportReadinessStatus = blocked
    ? 'BLOCKED'
    : missingFields.length > 0 || warnings.length > 0
    ? 'READY_WITH_WARNINGS'
    : 'READY';

  return {
    valid: !blocked,
    exportReady,
    totalFields,
    validFields,
    missingFields,
    missingOptionalFields: Array.from(new Set(missingOptionalFields)),
    pendingMasterFields,
    invalidFields,
    warnings,
    unsupportedCapabilities,
    secretLeaks,
  };
}

/**
 * Triggers a direct device download with application/json MIME type.
 * Compatible with desktop browsers, mobile Chrome, and sandboxed iframes.
 */
export function downloadTrackingJsonFile(fileName: string, jsonContent: string): void {
  if (!jsonContent || !jsonContent.trim()) {
    throw new Error('Cannot download an empty JSON manifest.');
  }
  // Verify valid JSON & zero secrets right before download
  const parsed = JSON.parse(jsonContent) as unknown;
  assertNoEmbeddedSecrets(parsed);

  const safeName = fileName.endsWith('.json') ? fileName : `${fileName}.json`;
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = safeName;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  setTimeout(() => {
    try {
      document.body.removeChild(link);
    } catch {
      // ignore already removed node
    }
    URL.revokeObjectURL(objectUrl);
  }, 10000);
}

const EXPORT_HISTORY_KEY = 'm2_tracker_export_history_v1';
const EDITABLE_CONFIG_KEY = 'm2_tracker_editable_config_v1';

export function loadLocalEditableConfig(): TrackerEditableConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultEditableConfig();
    }
    const raw = window.localStorage.getItem(EDITABLE_CONFIG_KEY);
    if (!raw) return createDefaultEditableConfig();
    const parsed = JSON.parse(raw) as Partial<TrackerEditableConfig>;
    return createDefaultEditableConfig(parsed);
  } catch {
    return createDefaultEditableConfig();
  }
}

export function saveLocalEditableConfig(config: TrackerEditableConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(EDITABLE_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalExportHistory(): TrackerExportHistoryRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(EXPORT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackerExportHistoryRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalExportHistoryRecord(
  record: TrackerExportHistoryRecord
): TrackerExportHistoryRecord[] {
  const existing = loadLocalExportHistory();
  const next = [record, ...existing.filter((item) => item.id !== record.id)].slice(0, 25);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(EXPORT_HISTORY_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }
  return next;
}
