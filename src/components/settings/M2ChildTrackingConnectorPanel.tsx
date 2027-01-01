/**
 * M2 Universal Child Tracking Connector Panel (M2-UCTC v2.0.0)
 * Internal ID: m2ChildTrackingConnector
 * Display Name: M2 Child Tracking
 * Canonical Father API Contract: 4.0.0-M2FT
 * Father Dashboard Compatibility: v2.0
 * Universal Registration Schema: 2.0.0-M2UTR
 *
 * 10-Section Universal Child App Tracker Connector Console inside Settings:
 * 1. Overview  2. Identity  3. Connection  4. Comms  5. Satellite
 * 6. Heartbeat 7. JSON Gen  8. History     9. Status 10. Guide
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  FileJson,
  Globe,
  HeartPulse,
  History,
  KeyRound,
  Layers,
  Link2,
  Lock,
  MapPin,
  RefreshCw,
  RotateCcw,
  Satellite,
  Save,
  ShieldAlert,
  ShieldCheck,
  Unplug,
  Upload,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { EngineRegistry } from '../../core/registry/EngineRegistry.js';
import { ChildTrackingModuleEngine } from '../../core/engines/ChildTrackingModuleEngine.js';
import { AuthClient } from '../../core/auth/AuthClient.js';
import {
  ChildTrackingAccessClient,
  type ChildTrackingAccessState,
} from '../../core/security/ChildTrackingAccessClient.js';
import { ChildTrackingAccessGate } from './ChildTrackingAccessGate.js';
import {
  CONNECTOR_INTERNAL_ID,
  M2ChildTrackingConnector,
  buildTrackingRegistrationJson,
  createM2ChildTrackingConnector,
  detectSatelliteReadiness,
  downloadTrackingJsonFile,
  getOrCreateLocalIdentifiers,
  loadLocalEditableConfig,
  loadLocalExportHistory,
  looksLikeJsonInput,
  resolveDiscoveredProfile,
  saveLocalEditableConfig,
  saveLocalExportHistoryRecord,
  validateTrackingRegistrationJson,
  type CanonicalConnectionState,
  type ConnectorStateSnapshot,
  type DiscoveredModuleSummary,
  type DiscoveryInputs,
  type LocalTrackerIdentifiers,
  type M2TrackingRegistrationJson,
  type SatelliteReadinessReport,
  type TrackerEditableConfig,
  type TrackerExportHistoryRecord,
  type TrackingManifestValidationResult,
} from '../../modules/m2-child-tracking-connector/index.js';
import type { TrackingMode } from '../../modules/m2-universal-child-tracking/contracts.js';
import { SatelliteReadinessModal } from './SatelliteReadinessModal.js';
import {
  TrackerCommunicationTab,
  TrackerGuideTab,
  TrackerHeartbeatConfigCard,
  TrackerHistoryTab,
  TrackerIdentityTab,
  TrackerJsonGeneratorTab,
  TrackerOverviewTab,
  TrackerSatelliteConfigCard,
  TrackerStatusTab,
  type ImportedRegistrationResult,
  type TrackerTabId,
} from './TrackerManifestTabs.js';

function formatTime(ts?: number): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(ts);
  }
}

function canonicalStatusVisual(state: CanonicalConnectionState): {
  classes: string;
  icon: React.ReactNode;
} {
  switch (state) {
    case 'ONLINE':
    case 'CONNECTED':
      return {
        classes:
          'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        icon: <Wifi className="w-3 h-3 shrink-0" />,
      };
    case 'CONNECTING':
      return {
        classes:
          'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
        icon: <RefreshCw className="w-3 h-3 shrink-0 animate-spin" />,
      };
    case 'REGISTRATION REVOKED':
    case 'CONNECTION FAILED':
      return {
        classes:
          'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
        icon: <AlertTriangle className="w-3 h-3 shrink-0" />,
      };
    case 'OFFLINE':
    case 'AUTHORIZATION REQUIRED':
      return {
        classes:
          'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
        icon: <Lock className="w-3 h-3 shrink-0" />,
      };
    case 'REGISTERED':
      return {
        classes:
          'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
        icon: <CheckCircle2 className="w-3 h-3 shrink-0" />,
      };
    case 'DISCONNECTED':
    case 'NOT CONFIGURED':
    default:
      return {
        classes:
          'bg-stone-300/75 dark:bg-[#181818] text-stone-800 dark:text-stone-200 border-stone-400/50 dark:border-stone-700',
        icon: <WifiOff className="w-3 h-3 shrink-0" />,
      };
  }
}

const NAV_TABS: Array<{ id: TrackerTabId; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Overview', icon: <Activity className="w-3 h-3" /> },
  { id: 'identity', label: 'Identity', icon: <Layers className="w-3 h-3" /> },
  { id: 'connection', label: 'Connection', icon: <Link2 className="w-3 h-3" /> },
  { id: 'communication', label: 'Comms', icon: <Globe className="w-3 h-3" /> },
  { id: 'satellite', label: 'Satellite', icon: <Satellite className="w-3 h-3" /> },
  { id: 'heartbeat', label: 'Heartbeat', icon: <HeartPulse className="w-3 h-3" /> },
  { id: 'json', label: 'JSON Gen', icon: <FileJson className="w-3 h-3" /> },
  { id: 'history', label: 'History', icon: <History className="w-3 h-3" /> },
  { id: 'status', label: 'Status', icon: <ShieldCheck className="w-3 h-3" /> },
  { id: 'guide', label: 'Guide', icon: <BookOpen className="w-3 h-3" /> },
];

export const M2ChildTrackingConnectorPanel: React.FC = () => {
  const accessClient = useMemo(() => ChildTrackingAccessClient.getInstance(), []);
  const [accessState, setAccessState] = useState<ChildTrackingAccessState>(() =>
    accessClient.getState()
  );

  useEffect(() => {
    const unsub = accessClient.subscribe(setAccessState);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && accessClient.isAuthorized()) {
        void accessClient.refreshStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [accessClient]);

  if (!accessState.authorized || !accessClient.isAuthorized()) {
    return (
      <ChildTrackingAccessGate
        onUnlocked={() => setAccessState(accessClient.getState())}
      />
    );
  }

  return (
    <UnlockedM2ChildTrackingConnectorConsole
      accessClient={accessClient}
      onLock={() => {
        void accessClient.lock('manual', null);
      }}
    />
  );
};

interface UnlockedM2ChildTrackingConnectorConsoleProps {
  accessClient: ChildTrackingAccessClient;
  onLock: () => void;
}

const UnlockedM2ChildTrackingConnectorConsole: React.FC<
  UnlockedM2ChildTrackingConnectorConsoleProps
> = ({ accessClient, onLock }) => {
  const guardAccess = useCallback((): boolean => {
    if (!accessClient.isAuthorized()) {
      accessClient.handleUnauthorizedResponse('M2 Child Tracking is locked. Enter password to unlock.');
      return false;
    }
    accessClient.recordActivity();
    return true;
  }, [accessClient]);

  const connector = useMemo<M2ChildTrackingConnector>(() => {
    const registry = EngineRegistry.getInstance();
    const engine = registry.getEngine<ChildTrackingModuleEngine>(CONNECTOR_INTERNAL_ID);
    if (engine) {
      return engine.getConnector();
    }
    return createM2ChildTrackingConnector({
      namespace: 'm2_ai_intelligence_connector_v2',
      defaultEndpoint: '',
      allowLocalLoopback:
        typeof window !== 'undefined' &&
        ['localhost', '127.0.0.1', '::1'].includes((window.location?.hostname || '').toLowerCase()),
    });
  }, []);

  const [snapshot, setSnapshot] = useState<ConnectorStateSnapshot>(() => connector.getSnapshot());
  const [activeTab, setActiveTab] = useState<TrackerTabId>('overview');
  const [configMethod, setConfigMethod] = useState<'url' | 'json'>('url');
  const [endpointInput, setEndpointInput] = useState<string>(() => connector.getEndpoint());
  const [jsonInput, setJsonInput] = useState<string>('');
  const [showAdvancedPairing, setShowAdvancedPairing] = useState(false);
  const [showAdvancedDiagnostics, setShowAdvancedDiagnostics] = useState(false);
  const [showRecoveryForm, setShowRecoveryForm] = useState(false);
  const [recoveryAppId, setRecoveryAppId] = useState('');
  const [recoveryRegistrationId, setRecoveryRegistrationId] = useState('');
  const [recoveryAppSecret, setRecoveryAppSecret] = useState('');

  // Universal discovery & registration manifest state
  const [editableConfig, setEditableConfig] = useState<TrackerEditableConfig>(() =>
    loadLocalEditableConfig()
  );
  const [serverDiscovery, setServerDiscovery] = useState<DiscoveryInputs['serverDiscovery']>(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [generatedManifest, setGeneratedManifest] = useState<M2TrackingRegistrationJson | null>(
    null
  );
  const [manifestJson, setManifestJson] = useState<string>('');
  const [manifestValidation, setManifestValidation] =
    useState<TrackingManifestValidationResult | null>(null);
  const [exportHistory, setExportHistory] = useState<TrackerExportHistoryRecord[]>(() =>
    loadLocalExportHistory()
  );
  const [importedResult, setImportedResult] = useState<ImportedRegistrationResult | null>(null);

  const [familyId, setFamilyId] = useState(
    () => snapshot.importedConfig?.familyId || 'family_primary'
  );
  const [childId, setChildId] = useState(
    () => snapshot.importedConfig?.childId || 'child_primary'
  );
  const [guardianId, setGuardianId] = useState(
    () => snapshot.importedConfig?.guardianId || 'guardian_primary'
  );
  const [pairingConsent, setPairingConsent] = useState(false);
  const [sharingConsent, setSharingConsent] = useState(false);
  const [notificationAck, setNotificationAck] = useState(false);
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('foreground');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [satelliteReadiness, setSatelliteReadiness] = useState<SatelliteReadinessReport | null>(null);
  const [checkingSatellite, setCheckingSatellite] = useState(false);
  const [satelliteModalOpen, setSatelliteModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const localIds = useMemo<LocalTrackerIdentifiers>(
    () => getOrCreateLocalIdentifiers(snapshot.metadata.installationId),
    [snapshot.metadata.installationId]
  );

  const discoveredModules = useMemo<DiscoveredModuleSummary[]>(() => {
    try {
      return EngineRegistry.getInstance()
        .getAllEngines()
        .map((eng) => ({
          id: eng.metadata.id,
          name: eng.metadata.name,
          version: eng.metadata.version,
          layer: eng.metadata.layer,
          status: eng.getStatus(),
        }));
    } catch {
      return [];
    }
  }, [snapshot.status]);

  const discoveredProfile = useMemo(
    () =>
      resolveDiscoveredProfile({
        serverDiscovery,
        connectorMetadata: {
          appName: snapshot.metadata.appName,
          appId: snapshot.metadata.appId,
          appVersion: snapshot.metadata.appVersion,
          environment: snapshot.metadata.environment,
          platform: snapshot.metadata.platform,
          installationId: snapshot.metadata.installationId,
          registrationId: snapshot.metadata.registrationId,
          capabilities: snapshot.metadata.capabilities,
        },
        modules: discoveredModules,
        connectionStatus: snapshot.canonicalConnectionState,
        lastHeartbeatAt: snapshot.heartbeat.lastHeartbeatSuccessAt ?? null,
        locationPermissionStatus: snapshot.permission.status,
        manualConfig: editableConfig,
      }),
    [serverDiscovery, snapshot, discoveredModules, editableConfig]
  );

  const syncFromConnector = useCallback((next: ConnectorStateSnapshot) => {
    setSnapshot(next);
    if (next.endpoint) {
      setEndpointInput((prev) => prev || next.endpoint);
    }
    if (next.importedConfig?.familyId) setFamilyId(next.importedConfig.familyId);
    if (next.importedConfig?.childId) setChildId(next.importedConfig.childId);
    if (next.importedConfig?.guardianId) setGuardianId(next.importedConfig.guardianId);
  }, []);

  const fetchDiscovery = useCallback(async () => {
    if (!accessClient.isAuthorized()) return;
    setDiscoveryLoading(true);
    try {
      const headers = accessClient.getAuthHeaders();
      const resp = await fetch('/api/tracking/discovery', {
        method: 'GET',
        headers,
        credentials: 'include',
      });
      if (resp.status === 401) {
        const errData = await resp.json().catch(() => null);
        if (errData?.code === 'TRACKING_ACCESS_REQUIRED') {
          accessClient.handleUnauthorizedResponse(errData?.error);
        }
        return;
      }
      if (!resp.ok) return;
      const data = await resp.json();
      if (data?.success && data?.discovery) {
        setServerDiscovery(data.discovery);
      }
    } catch {
      // Fallback gracefully to runtime client-side discovery
    } finally {
      setDiscoveryLoading(false);
    }
  }, [accessClient]);

  const fetchExportHistory = useCallback(async () => {
    if (!accessClient.isAuthorized()) return;
    const localItems = loadLocalExportHistory();
    try {
      const headers = accessClient.getAuthHeaders();
      const resp = await fetch('/api/tracking/exports', {
        method: 'GET',
        headers,
        credentials: 'include',
      });
      if (resp.status === 401) {
        const errData = await resp.json().catch(() => null);
        if (errData?.code === 'TRACKING_ACCESS_REQUIRED') {
          accessClient.handleUnauthorizedResponse(errData?.error);
        }
        return;
      }
      if (!resp.ok) {
        setExportHistory(localItems);
        return;
      }
      const data = await resp.json();
      const serverItems: TrackerExportHistoryRecord[] = Array.isArray(data?.exports)
        ? data.exports
        : [];
      const mergedMap = new Map<string, TrackerExportHistoryRecord>();
      for (const item of [...serverItems, ...localItems]) {
        if (item?.id && !mergedMap.has(item.id)) mergedMap.set(item.id, item);
      }
      const merged = Array.from(mergedMap.values())
        .sort((a, b) => (b.exportedAt || 0) - (a.exportedAt || 0))
        .slice(0, 25);
      setExportHistory(merged);
    } catch {
      setExportHistory(localItems);
    }
  }, [accessClient]);

  const recheckSatelliteReadiness = useCallback(
    async (options?: {
      accuracyMeters?: number | null;
      deviceLocationServiceAvailable?: boolean | 'unknown';
      lastErrorReason?: string | null;
    }) => {
      setCheckingSatellite(true);
      try {
        const report = await detectSatelliteReadiness({
          accuracyMeters: options?.accuracyMeters ?? editableConfig.locationAccuracyMeters,
          deviceLocationServiceAvailable: options?.deviceLocationServiceAvailable,
          lastErrorReason: options?.lastErrorReason,
        });
        setSatelliteReadiness(report);
      } finally {
        setCheckingSatellite(false);
      }
    },
    [editableConfig.locationAccuracyMeters]
  );

  useEffect(() => {
    void connector.initializeM2Tracking().then(syncFromConnector);
    void fetchDiscovery();
    void fetchExportHistory();
    void recheckSatelliteReadiness();
    return connector.subscribe(syncFromConnector);
  }, [connector, syncFromConnector, fetchDiscovery, fetchExportHistory, recheckSatelliteReadiness]);

  const handleUpdateEditableConfig = useCallback((patch: Partial<TrackerEditableConfig>) => {
    setEditableConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSaveEditableConfig = useCallback(() => {
    saveLocalEditableConfig(editableConfig);
    setFeedback({
      type: 'success',
      message: 'Tracker configuration saved locally. Regenerate JSON to apply changes.',
    });
  }, [editableConfig]);

  // Explicit user-triggered, consent-gated site reference GPS acquisition (never auto-run)
  const handleAcquireConsentedSiteCoordinates = useCallback(() => {
    if (!guardAccess()) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setEditableConfig((prev) => ({
        ...prev,
        locationPermissionStatusOverride: 'unavailable',
      }));
      setFeedback({
        type: 'error',
        message: 'Geolocation is unavailable in this browser. Enter site coordinates manually or leave blank.',
      });
      return;
    }
    setGpsBusy(true);
    setFeedback({
      type: 'info',
      message: 'Requesting explicit location permission to capture application/site reference coordinates...',
    });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const accuracy = Number.isFinite(position.coords.accuracy)
          ? Math.max(0, Math.round(position.coords.accuracy))
          : null;
        const acquiredAt = new Date().toISOString();
        setEditableConfig((prev) => ({
          ...prev,
          gpsLatitude: lat,
          gpsLongitude: lng,
          locationAccuracyMeters: accuracy,
          coordinateAcquiredAt: acquiredAt,
          locationSource: 'gps_consented',
          locationPermissionStatusOverride: 'granted',
        }));
        void recheckSatelliteReadiness({
          accuracyMeters: accuracy,
          deviceLocationServiceAvailable: true,
          lastErrorReason: null,
        });
        setGpsBusy(false);
        setFeedback({
          type: 'success',
          message: `Captured consented site coordinates (${lat}, ${lng}${accuracy !== null ? ` ±${accuracy}m` : ''}). Regenerate JSON to apply.`,
        });
      },
      (error) => {
        setGpsBusy(false);
        const denied = error.code === error.PERMISSION_DENIED;
        const unavailable = error.code === error.POSITION_UNAVAILABLE;
        setEditableConfig((prev) => ({
          ...prev,
          locationPermissionStatusOverride: denied ? 'denied' : 'unavailable',
        }));
        void recheckSatelliteReadiness({
          deviceLocationServiceAvailable: unavailable ? false : 'unknown',
          lastErrorReason: error.message || (denied ? 'Permission denied' : 'Location unavailable'),
        });
        setFeedback({
          type: 'error',
          message: denied
            ? 'Location permission denied. Coordinates remain unchanged (null if empty).'
            : `Could not acquire GPS coordinates (${error.message || 'unavailable'}).`,
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, [recheckSatelliteReadiness]);

  const buildManifestNow = useCallback(
    (showMessage = true) => {
      if (!guardAccess()) return;
      try {
        const assignedAppId =
          importedResult?.appId ||
          snapshot.appRegistration?.appId ||
          editableConfig.appId ||
          null;
        const regId =
          importedResult?.registrationId ||
          snapshot.appRegistration?.registrationId ||
          snapshot.metadata.registrationId ||
          null;

        const manifest = buildTrackingRegistrationJson({
          profile: discoveredProfile,
          config: editableConfig,
          assignedAppId,
          registrationId: regId,
          installationId: localIds.installationId,
          localIdentifiers: localIds,
          satelliteReadiness,
          connectionStatus: snapshot.canonicalConnectionState,
          lastHeartbeatAt: snapshot.heartbeat.lastHeartbeatSuccessAt ?? null,
          locationPermissionStatus:
            satelliteReadiness?.permissionState || snapshot.permission.status,
          isPreviewHost: snapshot.isDevelopmentPreviewEndpoint,
          isHttpsEndpoint: snapshot.endpoint?.startsWith('https://'),
          isLoopbackEndpoint:
            snapshot.endpoint?.startsWith('http://127.0.0.1') ||
            snapshot.endpoint?.startsWith('http://localhost'),
        });

        const formatted = JSON.stringify(manifest, null, 2);
        const validation = validateTrackingRegistrationJson(manifest);

        setGeneratedManifest(manifest);
        setManifestJson(formatted);
        setManifestValidation(validation);

        if (showMessage) {
          setFeedback({
            type:
              validation.exportReady === 'BLOCKED'
                ? 'error'
                : validation.exportReady === 'READY'
                ? 'success'
                : 'info',
            message: `Generated ${manifest.metadata.exportFileName} (${validation.validFields}/${validation.totalFields} valid · ${validation.exportReady}).`,
          });
        }
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to generate tracking JSON.',
        });
      }
    },
    [discoveredProfile, editableConfig, importedResult, snapshot, localIds, satelliteReadiness]
  );

  const handleValidateManifest = useCallback(async () => {
    if (!generatedManifest) {
      buildManifestNow(true);
      return;
    }
    setBusyAction('validate_manifest');
    try {
      const localResult = validateTrackingRegistrationJson(generatedManifest);
      setManifestValidation(localResult);
      try {
        const headers = AuthClient.getInstance().getAuthHeaders({
          'Content-Type': 'application/json',
        });
        const resp = await fetch('/api/tracking/manifest/validate', {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({ manifest: generatedManifest }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data?.validation) {
            setManifestValidation(data.validation);
            setFeedback({
              type:
                data.validation.exportReady === 'BLOCKED'
                  ? 'error'
                  : data.validation.exportReady === 'READY'
                  ? 'success'
                  : 'info',
              message: `Server validation: ${data.validation.exportReady} (${data.validation.validFields}/${data.validation.totalFields} valid, ${data.validation.invalidFields.length} invalid).`,
            });
            return;
          }
        }
      } catch {
        // Use local validation result when offline
      }
      setFeedback({
        type:
          localResult.exportReady === 'BLOCKED'
            ? 'error'
            : localResult.exportReady === 'READY'
            ? 'success'
            : 'info',
        message: `Validation complete: ${localResult.exportReady} (${localResult.validFields}/${localResult.totalFields} valid).`,
      });
    } finally {
      setBusyAction(null);
    }
  }, [generatedManifest, buildManifestNow]);

  const handleDownloadManifest = useCallback(async () => {
    if (!guardAccess()) return;
    if (!generatedManifest || !manifestJson) {
      setFeedback({ type: 'error', message: 'Generate tracking JSON before downloading.' });
      return;
    }
    const validation = validateTrackingRegistrationJson(generatedManifest);
    setManifestValidation(validation);
    if (validation.exportReady === 'BLOCKED') {
      setFeedback({
        type: 'error',
        message: 'Download blocked until validation errors and security issues are resolved.',
      });
      return;
    }
    try {
      const fileName = generatedManifest.metadata.exportFileName;
      downloadTrackingJsonFile(fileName, manifestJson);

      const now = Date.now();
      const record: TrackerExportHistoryRecord = {
        id: `exp_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        fileName,
        schemaVersion: generatedManifest.schemaVersion,
        connectorVersion: generatedManifest.connectorVersion,
        appName: generatedManifest.applicationIdentity.appName || 'Child App',
        appVersion: generatedManifest.packageInformation.appVersion || '0.0.0',
        exportedAt: now,
        exportedAtIso: new Date(now).toISOString(),
        readiness: validation.exportReady,
        totalFields: validation.totalFields,
        validFields: validation.validFields,
        missingCount: validation.missingFields.length,
        invalidCount: validation.invalidFields.length,
        jsonContent: manifestJson,
      };

      const nextLocal = saveLocalExportHistoryRecord(record);
      setExportHistory((prev) => {
        const merged = [record, ...prev.filter((i) => i.id !== record.id)].slice(0, 25);
        return merged.length > 0 ? merged : nextLocal;
      });

      // Persist export record to backend store best-effort
      try {
        const headers = accessClient.getAuthHeaders({
          'Content-Type': 'application/json',
        });
        const expResp = await fetch('/api/tracking/exports', {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({ record }),
        });
        if (expResp.status === 401) {
          const errData = await expResp.json().catch(() => null);
          if (errData?.code === 'TRACKING_ACCESS_REQUIRED') {
            accessClient.handleUnauthorizedResponse(errData?.error);
            return;
          }
        }
      } catch {
        // Local history already saved
      }

      setFeedback({
        type: 'success',
        message: `Downloaded '${fileName}' (${validation.exportReady}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to download manifest JSON.',
      });
    }
  }, [generatedManifest, manifestJson, accessClient]);

  const handleDownloadHistoryRecord = useCallback((record: TrackerExportHistoryRecord) => {
    try {
      downloadTrackingJsonFile(record.fileName, record.jsonContent);
      setFeedback({ type: 'success', message: `Re-downloaded '${record.fileName}'.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to download archived manifest.',
      });
    }
  }, []);

  const handleCopyJson = useCallback(async () => {
    if (!manifestJson) return;
    try {
      await navigator.clipboard.writeText(manifestJson);
      setFeedback({ type: 'success', message: 'Tracking registration JSON copied to clipboard.' });
    } catch {
      setFeedback({ type: 'error', message: 'Clipboard access unavailable.' });
    }
  }, [manifestJson]);

  const handleImportManifestToMaster = useCallback(async () => {
    if (!guardAccess()) return;
    if (!generatedManifest) {
      setFeedback({ type: 'error', message: 'Generate tracking JSON first.' });
      return;
    }
    setBusyAction('import_master');
    setFeedback(null);
    try {
      const headers = AuthClient.getInstance().getAuthHeaders({
        'Content-Type': 'application/json',
      });
      const resp = await fetch('/api/tracking/apps/import-manifest', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ manifest: generatedManifest }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        if (data?.validation) setManifestValidation(data.validation);
        setFeedback({
          type: 'error',
          message: data?.error || 'M2 Master JSON import registration failed.',
        });
        return;
      }

      setImportedResult({
        appId: data.appId,
        registrationId: data.registrationId,
        appCredentialId: data.appCredentialId,
        contractVersion: data.contractVersion,
        schemaVersion: data.schemaVersion,
        pairingInstructions: data.pairingInstructions,
      });
      connector.recordExternalManifestRegistration({
        appId: data.appId,
        registrationId: data.registrationId,
        installationId: localIds.installationId,
        packageId: discoveredProfile.packageId,
        appName: discoveredProfile.appName || undefined,
        appVersion: discoveredProfile.appVersion || undefined,
        organization: discoveredProfile.organization,
        owner: discoveredProfile.owner,
        contractVersion: data.contractVersion,
        registeredCapabilities: discoveredProfile.capabilities,
        manifestGenerationId: generatedManifest.metadata.manifestGenerationId ?? null,
        schemaVersion: data.schemaVersion,
      });
      if (data.validation) setManifestValidation(data.validation);
      setEditableConfig((prev) => {
        const next = { ...prev, appId: data.appId };
        saveLocalEditableConfig(next);
        return next;
      });
      setFeedback({
        type: 'success',
        message: `Registered in M2 Master (${data.appId} / ${data.registrationId}).`,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Could not reach M2 Master import console. Check authentication and connectivity.',
      });
    } finally {
      setBusyAction(null);
    }
  }, [generatedManifest, connector, localIds.installationId, discoveredProfile]);

  const handleRotateCredentials = useCallback(async () => {
    if (!guardAccess()) return;
    const tokenBundle = connector.getTokenBundle();
    if (!tokenBundle?.accessToken) {
      setFeedback({
        type: 'error',
        message: 'Active authenticated tracking session required to rotate credentials. Connect first.',
      });
      return;
    }
    setBusyAction('rotate_creds');
    setFeedback(null);
    try {
      const headers = AuthClient.getInstance().getAuthHeaders({
        'Content-Type': 'application/json',
        'X-Tracking-Token': tokenBundle.accessToken,
      });
      const resp = await fetch('/api/tracking/apps/rotate-credentials', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ appId: snapshot.metadata.appId }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        setFeedback({
          type: 'error',
          message: data?.error || 'Credential rotation failed.',
        });
        return;
      }
      setImportedResult((prev) => ({
        appId: data.appId,
        registrationId: data.registrationId || prev?.registrationId || 'active',
        appCredentialId: data.appCredentialId,
        contractVersion: prev?.contractVersion || snapshot.canonicalContract,
        schemaVersion: prev?.schemaVersion || '2.0.0-M2UTR',
        pairingInstructions: 'Credentials rotated cleanly. Prior refresh tokens were revoked.',
      }));
      setFeedback({
        type: 'success',
        message: `Credentials rotated to ${data.appCredentialId}. Prior refresh tokens revoked.`,
      });
    } catch {
      setFeedback({ type: 'error', message: 'Network error during credential rotation.' });
    } finally {
      setBusyAction(null);
    }
  }, [connector, snapshot.metadata.appId, snapshot.canonicalContract]);

  const handleEndpointChange = (value: string) => {
    if (looksLikeJsonInput(value)) {
      setFeedback({
        type: 'error',
        message:
          'JSON configuration cannot be pasted into the HTTPS URL field. Use Option B (Import Config JSON).',
      });
      return;
    }
    setEndpointInput(value);
  };

  const handleImportJson = () => {
    setFeedback(null);
    const res = connector.importM2TrackingConfiguration(jsonInput);
    if (res.valid && res.config) {
      setEndpointInput(res.config.apiEndpoint);
      setFeedback({
        type: 'success',
        message: `Imported M2 API configuration (${res.config.contractVersion}). Ready to connect.`,
      });
    } else {
      setFeedback({
        type: 'error',
        message: res.errors[0] || 'Invalid M2 API configuration JSON.',
      });
    }
  };

  const handleJsonFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setJsonInput(content);
      const res = connector.importM2TrackingConfiguration(content);
      if (res.valid && res.config) {
        setEndpointInput(res.config.apiEndpoint);
        setFeedback({
          type: 'success',
          message: `Imported '${file.name}' (${res.config.contractVersion}).`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.errors[0] || `Failed to import '${file.name}'.`,
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRegisterApp = async () => {
    if (!guardAccess()) return;
    setBusyAction('register');
    setFeedback(null);
    try {
      const res = await connector.registerChildApp(endpointInput);
      if (res.success && res.data) {
        setFeedback({
          type: 'success',
          message: `Registered '${res.data.appName}' (${res.data.registrationId || res.data.appCredentialId}).`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error?.message || 'Child App registration failed.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnect = async () => {
    if (!guardAccess()) return;
    setBusyAction('connect');
    setFeedback(null);
    try {
      const res = await connector.connectToM2Master(endpointInput);
      if (res.success) {
        setFeedback({
          type: 'success',
          message:
            res.summary?.instructions ||
            'Connected and authenticated with M2 Master Father Tracking Service.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Failed to connect to M2 Master Tracking API.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleReconnect = async () => {
    if (!guardAccess()) return;
    setBusyAction('reconnect');
    setFeedback(null);
    try {
      const res = await connector.remoteReconnect();
      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'Reconnected cleanly to M2 Master. Location tracking remains INACTIVE until authorized.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Reconnect failed.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartFreshRegistration = async () => {
    if (!guardAccess()) return;
    setBusyAction('fresh');
    setFeedback(null);
    try {
      const res = await connector.startFreshRegistration(endpointInput);
      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'Completed fresh Child App registration and connected cleanly to M2 Master.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Fresh registration failed.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRecoverRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardAccess()) return;
    const cleanAppId = recoveryAppId.trim();
    const cleanRegId = recoveryRegistrationId.trim();
    const cleanSecret = recoveryAppSecret.trim();
    if (!cleanAppId || !cleanRegId || !cleanSecret) {
      setFeedback({
        type: 'error',
        message: 'Enter App ID, Registration ID, and App Secret to recover an existing registration.',
      });
      return;
    }
    setBusyAction('recover');
    setFeedback(null);
    try {
      const res = await connector.recoverRegistrationWithCredentials({
        appId: cleanAppId,
        registrationId: cleanRegId,
        appSecret: cleanSecret,
        endpointOverride: endpointInput.trim() || undefined,
      });
      if (res.success) {
        // Immediately wipe secret from React state so it never lingers in memory
        setRecoveryAppSecret('');
        setShowRecoveryForm(false);
        setEditableConfig((prev) => {
          const next = { ...prev, appId: res.registration?.appId || cleanAppId };
          saveLocalEditableConfig(next);
          return next;
        });
        setFeedback({
          type: 'success',
          message: `Recovered existing registration '${res.registration?.appId || cleanAppId}' (${res.registration?.registrationId || cleanRegId}) without creating a duplicate.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Could not recover registration. Verify your App ID, Registration ID, and App Secret.',
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while attempting registration recovery.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestConnection = async () => {
    setBusyAction('test');
    setFeedback(null);
    try {
      const res = await connector.validateM2Connection(endpointInput);
      if (res.success) {
        setFeedback({
          type: 'info',
          message: `Father API reachable (${res.serverContractVersion || '4.0.0-M2FT'}, ${res.latencyMs ?? 0}ms). Status: ${res.status}.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Connection validation failed.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveConnection = () => {
    setFeedback(null);
    const res = connector.saveConnection(endpointInput);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: 'Verified M2 Master connection saved.',
      });
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'Could not save connection.',
      });
    }
  };

  const handleDisconnect = async () => {
    if (!guardAccess()) return;
    setBusyAction('disconnect');
    try {
      await connector.remoteDisconnect();
      setSharingConsent(false);
      setNotificationAck(false);
      setFeedback({
        type: 'info',
        message: 'Disconnected from M2 Master Tracking API. Registration & consent records preserved.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendHeartbeat = async () => {
    setBusyAction('heartbeat');
    setFeedback(null);
    try {
      const res = await connector.sendHeartbeat();
      if (res.success) {
        setFeedback({
          type: 'success',
          message: `Heartbeat verified by M2 Master (Last Online: ${formatTime(res.lastOnlineAt)}).`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Heartbeat failed.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCompletePairing = async () => {
    if (!guardAccess()) return;
    setBusyAction('pairing');
    setFeedback(null);
    try {
      const res = await connector.completeGuardianPairing({
        familyId,
        childId,
        guardianId,
        explicitConsent: pairingConsent,
        mode: trackingMode,
      });
      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'Parent/Guardian pairing authorized by M2 Master.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error?.message || 'Pairing authorization failed.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleTracking = async () => {
    if (!guardAccess()) return;
    setFeedback(null);
    if (snapshot.locationSharingActive) {
      setBusyAction('stop');
      try {
        await connector.stopTracking();
        setFeedback({ type: 'info', message: 'Location tracking stopped.' });
      } finally {
        setBusyAction(null);
      }
      return;
    }

    setBusyAction('sharing');
    try {
      const res = await connector.startAuthorizedTracking({
        explicitUserConsent: sharingConsent,
        notificationAcknowledged: notificationAck,
        mode: trackingMode,
      });
      if (res.started) {
        setFeedback({
          type: 'success',
          message: 'Authorized tracking active. Use "Sync Now" to transmit an immediate fix.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Location permission or authorization not granted.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncLocation = async () => {
    if (!guardAccess()) return;
    setBusyAction('sync');
    setFeedback(null);
    try {
      const res = await connector.synchronizeTrackingData();
      if (res.synced && res.fix) {
        setFeedback({
          type: 'success',
          message: `Synced fix (${res.fix.latitude.toFixed(4)}, ${res.fix.longitude.toFixed(4)}) to M2 Master.`,
        });
      } else if (res.queuedOffline) {
        setFeedback({
          type: 'info',
          message: 'Offline: location fix queued for delivery when connection resumes.',
        });
      } else if (res.locationUnavailable) {
        setFeedback({
          type: 'error',
          message: `${res.availability || 'LOCATION UNAVAILABLE'}: ${res.error || 'Unable to acquire device GPS fix.'}`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Failed to capture or send location.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeAuthorization = async () => {
    if (!guardAccess()) return;
    setBusyAction('revoke');
    setFeedback(null);
    try {
      await connector.revokeM2Authorization();
      setPairingConsent(false);
      setSharingConsent(false);
      setNotificationAck(false);
      setFeedback({
        type: 'info',
        message: 'Authorization and credentials revoked.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const badge = canonicalStatusVisual(snapshot.canonicalConnectionState);

  return (
    <div
      className="space-y-3 text-xs text-stone-800 dark:text-stone-300 min-w-0"
      data-testid="child-tracking-unlocked-console"
      onPointerDown={() => accessClient.recordActivity()}
      onKeyDown={() => accessClient.recordActivity()}
      onScrollCapture={() => accessClient.recordActivity()}
      onInputCapture={() => accessClient.recordActivity()}
    >
      {/* Header & Canonical Connection Status */}
      <div className="pb-2.5 border-b border-stone-300 dark:border-stone-800 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-tight">
                Connect to M2 Master Tracking API
              </h3>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 mt-0.5 leading-snug">
                Connect this application to your authorized M2 Master Father Tracking Service.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              data-testid="connector-status-badge"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${badge.classes}`}
            >
              {badge.icon}
              <span>{snapshot.canonicalConnectionState}</span>
            </span>
            <button
              type="button"
              onClick={onLock}
              data-testid="child-tracking-lock-btn"
              title="Lock M2 Child Tracking (background tracking continues)"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-900 text-white dark:bg-[#222222] dark:text-stone-100 text-[10px] font-semibold hover:opacity-90 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Lock className="w-2.5 h-2.5" />
              <span>Lock</span>
            </button>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-1.5 text-[10px] text-stone-600 dark:text-stone-400 font-mono">
          <span>{snapshot.connectorPackage} v{snapshot.connectorVersion}</span>
          <span aria-hidden="true">·</span>
          <span>Contract {snapshot.canonicalContract}</span>
          <span aria-hidden="true">·</span>
          <span>Father Dashboard v{snapshot.fatherDashboardVersion}</span>
          {snapshot.contractCompatible && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Compatible</span>
            </>
          )}
        </div>
      </div>

      {/* Registration Revoked Alert Banner */}
      {snapshot.registrationRevoked && (
        <div
          data-testid="registration-revoked-banner"
          className="p-3 rounded-lg border border-rose-500/40 dark:border-rose-800 bg-rose-500/15 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 space-y-2"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-bold">REGISTRATION REVOKED</p>
              <p className="text-[10px] leading-snug">
                This Child App connection was revoked or deleted by M2 Master. Silent reconnection is blocked. Start a fresh registration when re-authorized.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleStartFreshRegistration}
            disabled={busyAction !== null || !endpointInput}
            className="w-full py-1.5 px-3 rounded-md bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Start Fresh Registration</span>
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {(feedback || snapshot.statusMessage) && !snapshot.registrationRevoked && (
        <div
          className={`p-2.5 rounded-lg border text-[11px] leading-snug break-words ${
            feedback?.type === 'error'
              ? 'bg-rose-500/15 dark:bg-rose-950/40 border-rose-500/40 dark:border-rose-800 text-rose-900 dark:text-rose-300'
              : feedback?.type === 'success'
              ? 'bg-emerald-500/15 dark:bg-emerald-950/40 border-emerald-600/40 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
              : 'bg-stone-300/60 dark:bg-[#181818] border-stone-400/60 dark:border-stone-800 text-stone-800 dark:text-stone-300'
          }`}
        >
          {feedback ? feedback.message : snapshot.statusMessage}
        </div>
      )}

      {/* Responsive 10-Section Navigation Tabs */}
      <nav
        aria-label="Universal Tracker Connector Sections"
        className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-stone-300 dark:border-stone-800"
      >
        {NAV_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (!guardAccess()) return;
                setActiveTab(tab.id);
                if (tab.id === 'history') void fetchExportHistory();
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[10px] font-semibold whitespace-nowrap shrink-0 transition border ${
                isActive
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-stone-300/50 dark:bg-[#181818] text-stone-700 dark:text-stone-300 border-stone-400/40 dark:border-stone-800 hover:bg-stone-300 dark:hover:bg-[#222222]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Section Content */}
      {activeTab === 'overview' && (
        <TrackerOverviewTab
          snapshot={snapshot}
          profile={discoveredProfile}
          validation={manifestValidation}
          exportCount={exportHistory.length}
          busyAction={busyAction}
          localIds={localIds}
          satelliteReadiness={satelliteReadiness}
          onOpenSatelliteSetup={() => {
            void recheckSatelliteReadiness();
            setSatelliteModalOpen(true);
          }}
          onNavigateTab={setActiveTab}
          onGenerateJson={() => buildManifestNow(true)}
          onTestConnection={handleTestConnection}
          onConnect={handleConnect}
          onSendHeartbeat={handleSendHeartbeat}
        />
      )}

      {activeTab === 'identity' && (
        <TrackerIdentityTab
          profile={discoveredProfile}
          config={editableConfig}
          assignedAppId={importedResult?.appId || snapshot.appRegistration?.appId || null}
          discoveryLoading={discoveryLoading}
          onUpdateConfig={handleUpdateEditableConfig}
          onRefreshDiscovery={() => void fetchDiscovery()}
          onSaveConfig={handleSaveEditableConfig}
        />
      )}

      {activeTab === 'connection' && (
        <div className="space-y-3">
          {/* 1. Father API Address (Option A & Option B) */}
          <div className="p-3 rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
                1. Father API Address
              </span>
              <div className="inline-flex rounded-md border border-stone-400/60 dark:border-stone-700 p-0.5 bg-stone-200 dark:bg-[#111111]">
                <button
                  type="button"
                  onClick={() => setConfigMethod('url')}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                    configMethod === 'url'
                      ? 'bg-stone-300 dark:bg-[#222222] text-stone-950 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  Option A: HTTPS URL
                </button>
                <button
                  type="button"
                  onClick={() => setConfigMethod('json')}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                    configMethod === 'json'
                      ? 'bg-stone-300 dark:bg-[#222222] text-stone-950 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  Option B: Import JSON
                </button>
              </div>
            </div>

            {configMethod === 'url' ? (
              <div className="space-y-2">
                <label
                  htmlFor="m2-master-endpoint-input"
                  className="flex items-center gap-1.5 text-[11px] font-medium text-stone-800 dark:text-stone-300"
                >
                  <Link2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>M2 Master Tracking API Endpoint</span>
                </label>
                <input
                  id="m2-master-endpoint-input"
                  type="url"
                  value={endpointInput}
                  onChange={(e) => handleEndpointChange(e.target.value)}
                  placeholder="https://father-api.example.com/api/tracking"
                  className="w-full px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[11px] text-stone-900 dark:text-stone-100 placeholder:text-stone-600 dark:placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                {snapshot.isDevelopmentPreviewEndpoint && snapshot.endpoint && (
                  <p className="text-[10px] text-amber-800 dark:text-amber-400">
                    Preview/development endpoint detected. Do not rely on this URL for permanent production.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="m2-master-json-input"
                    className="flex items-center gap-1.5 text-[11px] font-medium text-stone-800 dark:text-stone-300"
                  >
                    <FileJson className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>Official M2 API Configuration JSON</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] text-[10px] font-semibold hover:bg-stone-300 dark:hover:bg-[#222222] shrink-0"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Load .json</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleJsonFileUpload}
                    className="hidden"
                  />
                </div>
                <textarea
                  id="m2-master-json-input"
                  rows={4}
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                  placeholder='{"apiEndpoint":"https://father-api.example.com/api/tracking","contractVersion":"4.0.0-M2FT"}'
                  className="w-full px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px] text-stone-900 dark:text-stone-100 placeholder:text-stone-600 dark:placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="w-full py-1.5 px-3 rounded-md bg-stone-900 dark:bg-[#242424] text-white border border-stone-800 dark:border-stone-700 text-[11px] font-semibold transition"
                >
                  Import M2 API Configuration
                </button>
              </div>
            )}
          </div>

          {/* 2. Child App Registration */}
          <div className="p-3 rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
                2. Child App Registration
              </span>
              <span
                className={`text-[10px] font-semibold ${
                  snapshot.registrationRevoked
                    ? 'text-rose-700 dark:text-rose-400'
                    : snapshot.appRegistration?.status === 'active' ||
                      snapshot.appRegistration?.status === 'disconnected'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {snapshot.registrationRevoked
                  ? 'REGISTRATION REVOKED'
                  : snapshot.appRegistration?.status === 'active'
                  ? 'Registered'
                  : snapshot.appRegistration?.status === 'disconnected'
                  ? 'Registered (Disconnected)'
                  : 'Not Registered'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-1 text-[10px] font-mono tabular-nums">
              <span className="text-stone-600 dark:text-stone-400">Application</span>
              <span className="text-right text-stone-900 dark:text-stone-100 truncate">
                {snapshot.metadata.appName} (v{snapshot.metadata.appVersion})
              </span>
              <span className="text-stone-600 dark:text-stone-400">App ID</span>
              <span className="text-right text-stone-900 dark:text-stone-100 truncate">
                {snapshot.metadata.appId}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Registration ID</span>
              <span className="text-right text-stone-900 dark:text-stone-100 truncate">
                {snapshot.metadata.registrationId || 'Pending'}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Environment / Platform</span>
              <span className="text-right text-stone-900 dark:text-stone-100 truncate">
                {snapshot.metadata.environment} · {snapshot.metadata.platform}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Installation ID</span>
              <span className="text-right text-stone-900 dark:text-stone-100 truncate">
                {snapshot.metadata.installationId}
              </span>
              {snapshot.metadata.registeredAt && (
                <>
                  <span className="text-stone-600 dark:text-stone-400">Registered At</span>
                  <span className="text-right text-stone-900 dark:text-stone-100 truncate">
                    {formatTime(snapshot.metadata.registeredAt)}
                  </span>
                </>
              )}
            </div>

            {!snapshot.registrationRevoked && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRegisterApp}
                  disabled={busyAction !== null || !endpointInput}
                  className="py-1.5 px-3 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold disabled:opacity-50 transition"
                >
                  Register Child App
                </button>
                <button
                  type="button"
                  onClick={handleRotateCredentials}
                  disabled={busyAction !== null || snapshot.status !== 'Connected'}
                  className="py-1.5 px-3 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1 disabled:opacity-50 transition"
                >
                  <KeyRound className="w-3 h-3 shrink-0" />
                  <span>Rotate Credentials</span>
                </button>
              </div>
            )}
          </div>

          {/* 2b. Recover Existing Registration */}
          <div className="rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] overflow-hidden">
            <button
              type="button"
              data-testid="toggle-recovery-form-btn"
              onClick={() => setShowRecoveryForm((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-stone-900 dark:text-stone-100 bg-stone-300/70 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#1f1f1f] transition"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Recover Existing Registration</span>
              </span>
              {showRecoveryForm ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>

            {showRecoveryForm && (
              <form
                onSubmit={handleRecoverRegistration}
                autoComplete="off"
                className="p-3 space-y-2 border-t border-stone-300 dark:border-stone-800"
              >
                <p className="text-[10px] text-stone-700 dark:text-stone-400 leading-snug">
                  Restore a previously registered Child App identity after clearing browser storage without creating a duplicate record in M2 Master. App Secret is sent directly to the verification API and never saved in manifests.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="m2-recovery-app-id"
                      className="block text-[10px] font-medium text-stone-800 dark:text-stone-300"
                    >
                      App ID
                    </label>
                    <input
                      id="m2-recovery-app-id"
                      type="text"
                      value={recoveryAppId}
                      onChange={(e) => setRecoveryAppId(e.target.value)}
                      placeholder="m2app_..."
                      className="w-full px-2 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px] text-stone-900 dark:text-stone-100 placeholder:text-stone-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="m2-recovery-reg-id"
                      className="block text-[10px] font-medium text-stone-800 dark:text-stone-300"
                    >
                      Registration ID
                    </label>
                    <input
                      id="m2-recovery-reg-id"
                      type="text"
                      value={recoveryRegistrationId}
                      onChange={(e) => setRecoveryRegistrationId(e.target.value)}
                      placeholder="reg_..."
                      className="w-full px-2 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px] text-stone-900 dark:text-stone-100 placeholder:text-stone-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="m2-recovery-app-secret"
                    className="block text-[10px] font-medium text-stone-800 dark:text-stone-300"
                  >
                    App Secret
                  </label>
                  <input
                    id="m2-recovery-app-secret"
                    type="password"
                    autoComplete="new-password"
                    value={recoveryAppSecret}
                    onChange={(e) => setRecoveryAppSecret(e.target.value)}
                    placeholder="Enter issued App Secret"
                    className="w-full px-2 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px] text-stone-900 dark:text-stone-100 placeholder:text-stone-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <button
                  type="submit"
                  data-testid="submit-recovery-btn"
                  disabled={busyAction !== null}
                  className="w-full py-1.5 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{busyAction === 'recover' ? 'Recovering...' : 'Recover Registration'}</span>
                </button>
              </form>
            )}
          </div>

          {/* 3. API Connection Status & Disconnect / Reconnect Controls */}
          <div className="p-3 rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
                3. Connect to M2 Master
              </span>
              <span className="text-[10px] font-mono text-stone-600 dark:text-stone-400">
                {snapshot.status}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {snapshot.status === 'Disconnected' && !snapshot.registrationRevoked ? (
                <button
                  type="button"
                  onClick={handleReconnect}
                  disabled={busyAction !== null}
                  className="px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>Reconnect</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={busyAction !== null || snapshot.registrationRevoked}
                  className="px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition disabled:opacity-50"
                >
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                  <span>Connect to M2 Master</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleTestConnection}
                disabled={busyAction !== null || snapshot.registrationRevoked}
                className="px-3 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-stone-900 dark:text-stone-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition disabled:opacity-50"
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>Test Connection</span>
              </button>

              <button
                type="button"
                onClick={handleSaveConnection}
                disabled={busyAction !== null || snapshot.registrationRevoked}
                className="px-3 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-stone-900 dark:text-stone-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>Save Connection</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnect}
                disabled={
                  busyAction !== null ||
                  snapshot.registrationRevoked ||
                  snapshot.status === 'Not Connected'
                }
                className="px-3 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-rose-500/15 dark:hover:bg-rose-950/30 hover:text-rose-700 dark:hover:text-rose-400 text-stone-800 dark:text-stone-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition disabled:opacity-50"
              >
                <Unplug className="w-3.5 h-3.5 shrink-0" />
                <span>Disconnect</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'communication' && (
        <TrackerCommunicationTab
          snapshot={snapshot}
          profile={discoveredProfile}
          config={editableConfig}
          onUpdateConfig={handleUpdateEditableConfig}
          onSaveConfig={handleSaveEditableConfig}
        />
      )}

      {activeTab === 'satellite' && (
        <div className="space-y-3">
          <TrackerSatelliteConfigCard
            snapshot={snapshot}
            config={editableConfig}
            readiness={satelliteReadiness}
            gpsBusy={gpsBusy}
            checkingReadiness={checkingSatellite}
            onOpenSetupModal={() => {
              void recheckSatelliteReadiness();
              setSatelliteModalOpen(true);
            }}
            onRecheckReadiness={() => void recheckSatelliteReadiness()}
            onAcquireGps={handleAcquireConsentedSiteCoordinates}
            onUpdateConfig={handleUpdateEditableConfig}
            onSaveConfig={handleSaveEditableConfig}
          />

          {/* Existing consent-gated Guardian Pairing & Authorized Tracking controls */}
          <div className="p-3 rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 text-[11px]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Tracking Authorization Status</span>
              </span>
              <span
                className={`text-[10px] font-semibold ${
                  snapshot.locationSharingActive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {snapshot.canonicalTrackingState}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-1 text-[10px] font-mono tabular-nums">
              <span className="text-stone-600 dark:text-stone-400">Location Permission</span>
              <span className="text-right text-stone-900 dark:text-stone-100">
                {snapshot.permission.status}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Telemetry Availability</span>
              <span className="text-right text-stone-900 dark:text-stone-100">
                {snapshot.locationTelemetry.availability}
              </span>
              {snapshot.locationTelemetry.lastKnownLocation && (
                <>
                  <span className="text-stone-600 dark:text-stone-400">
                    {snapshot.locationTelemetry.availability === 'LIVE'
                      ? 'Current Fix'
                      : 'Last Known Location'}
                  </span>
                  <span className="text-right text-stone-900 dark:text-stone-100">
                    {snapshot.locationTelemetry.lastKnownLocation.latitude.toFixed(4)},{' '}
                    {snapshot.locationTelemetry.lastKnownLocation.longitude.toFixed(4)}
                  </span>
                </>
              )}
            </div>

            {snapshot.status !== 'Connected' && (
              <p className="text-[10px] text-stone-600 dark:text-stone-400">
                Tracking remains inactive until M2 Master connection, Parent/Guardian pairing, explicit consent, and OS location permission are confirmed.
              </p>
            )}

            {snapshot.status === 'Connected' &&
              snapshot.authorizedSummary &&
              !snapshot.authorizedSummary.pairingActive && (
                <div className="space-y-2 pt-1 border-t border-stone-300 dark:border-stone-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900 dark:text-stone-200 flex items-center gap-1.5 text-[11px]">
                      <UserCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>Parent / Guardian Pairing</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedPairing((v) => !v)}
                      className="text-[10px] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200 inline-flex items-center gap-0.5"
                    >
                      <span>Details</span>
                      {showAdvancedPairing ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>

                  {showAdvancedPairing && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        value={familyId}
                        onChange={(e) => setFamilyId(e.target.value)}
                        placeholder="Family ID"
                        className="px-2 py-1 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px]"
                      />
                      <input
                        type="text"
                        value={childId}
                        onChange={(e) => setChildId(e.target.value)}
                        placeholder="Child ID"
                        className="px-2 py-1 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px]"
                      />
                      <input
                        type="text"
                        value={guardianId}
                        onChange={(e) => setGuardianId(e.target.value)}
                        placeholder="Guardian ID"
                        className="px-2 py-1 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px]"
                      />
                    </div>
                  )}

                  <label className="flex items-start gap-2 text-[10px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pairingConsent}
                      onChange={(e) => setPairingConsent(e.target.checked)}
                      className="mt-0.5 rounded border-stone-400"
                    />
                    <span>Confirm authorized Parent/Guardian pairing consent for this Child App.</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleCompletePairing}
                    disabled={busyAction !== null}
                    className="w-full py-1.5 px-3 rounded-md bg-stone-900 dark:bg-[#242424] text-white border border-stone-800 dark:border-stone-700 text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    Authorize Pairing
                  </button>
                </div>
              )}

            {snapshot.status === 'Connected' && snapshot.authorizedSummary?.pairingActive && (
              <div className="space-y-2.5 pt-1 border-t border-stone-300 dark:border-stone-800">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Guardian Pairing Verified</span>
                  </span>
                  <select
                    value={trackingMode}
                    onChange={(e) => setTrackingMode(e.target.value as TrackingMode)}
                    className="px-1.5 py-0.5 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] text-[10px]"
                  >
                    <option value="foreground">Foreground</option>
                    <option value="background">Background</option>
                  </select>
                </div>

                {!snapshot.locationSharingActive && (
                  <div className="space-y-1.5">
                    <label className="flex items-start gap-2 text-[10px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sharingConsent}
                        onChange={(e) => setSharingConsent(e.target.checked)}
                        className="mt-0.5 rounded border-stone-400"
                      />
                      <span>Explicitly grant OS location tracking consent (never activated silently).</span>
                    </label>
                    <label className="flex items-start gap-2 text-[10px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationAck}
                        onChange={(e) => setNotificationAck(e.target.checked)}
                        className="mt-0.5 rounded border-stone-400"
                      />
                      <span>Display active location-sharing notice while tracking is active.</span>
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleTracking}
                    disabled={busyAction !== null}
                    className={`px-2.5 py-1.5 rounded-md text-[10px] font-semibold whitespace-nowrap ${
                      snapshot.locationSharingActive
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {snapshot.locationSharingActive ? 'Stop Tracking' : 'Start Authorized Tracking'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSyncLocation}
                    disabled={busyAction !== null || !snapshot.locationSharingActive}
                    className="px-2.5 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50"
                  >
                    <Compass className="w-3 h-3" />
                    <span>Sync Now</span>
                  </button>
                </div>
              </div>
            )}

            {(snapshot.status === 'Connected' || snapshot.appRegistration?.status === 'active') &&
              !snapshot.registrationRevoked && (
                <button
                  type="button"
                  onClick={handleRevokeAuthorization}
                  disabled={busyAction !== null}
                  className="w-full py-1.5 px-2.5 rounded-md border border-rose-500/40 dark:border-rose-800 text-rose-800 dark:text-rose-400 hover:bg-rose-500/15 dark:hover:bg-rose-950/30 text-[10px] font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  Revoke Authorization
                </button>
              )}
          </div>
        </div>
      )}

      {activeTab === 'heartbeat' && (
        <div className="space-y-3">
          <TrackerHeartbeatConfigCard
            config={editableConfig}
            onUpdateConfig={handleUpdateEditableConfig}
            onSaveConfig={handleSaveEditableConfig}
          />

          <div className="p-3 rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <HeartPulse className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Live Heartbeat & Synchronization</span>
              </span>
              <span
                className={`text-[10px] font-semibold uppercase ${
                  snapshot.heartbeat.deviceStatus === 'online'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {snapshot.heartbeat.deviceStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-1 text-[10px] font-mono tabular-nums">
              <span className="text-stone-600 dark:text-stone-400">Last Heartbeat</span>
              <span className="text-right text-stone-900 dark:text-stone-100">
                {formatTime(snapshot.heartbeat.lastHeartbeatSuccessAt)}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Server Last Online</span>
              <span className="text-right text-stone-900 dark:text-stone-100">
                {formatTime(snapshot.heartbeat.lastOnlineAt)}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Last Synchronization</span>
              <span className="text-right text-stone-900 dark:text-stone-100">
                {formatTime(snapshot.syncStatus.lastSuccessfulSyncAt)}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Pending Offline Queue</span>
              <span className="text-right text-stone-900 dark:text-stone-100">
                {snapshot.syncStatus.pendingQueueCount} queued
              </span>
            </div>

            {snapshot.status === 'Connected' && !snapshot.registrationRevoked && (
              <button
                type="button"
                onClick={handleSendHeartbeat}
                disabled={busyAction !== null}
                className="w-full py-1.5 px-3 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold disabled:opacity-50 transition"
              >
                Report Heartbeat Now
              </button>
            )}
          </div>
        </div>
      )}

      {activeTab === 'json' && (
        <TrackerJsonGeneratorTab
          manifest={generatedManifest}
          manifestJson={manifestJson}
          validation={manifestValidation}
          busyAction={busyAction}
          importedResult={importedResult}
          config={editableConfig}
          profile={discoveredProfile}
          snapshot={snapshot}
          localIds={localIds}
          satelliteReadiness={satelliteReadiness}
          gpsBusy={gpsBusy}
          onUpdateConfig={handleUpdateEditableConfig}
          onSaveConfig={handleSaveEditableConfig}
          onAcquireGps={handleAcquireConsentedSiteCoordinates}
          onOpenSatelliteSetup={() => {
            void recheckSatelliteReadiness();
            setSatelliteModalOpen(true);
          }}
          onGenerate={() => buildManifestNow(true)}
          onValidate={() => void handleValidateManifest()}
          onDownload={() => void handleDownloadManifest()}
          onRegenerate={() => buildManifestNow(true)}
          onViewHistory={() => {
            setActiveTab('history');
            void fetchExportHistory();
          }}
          onImportToMaster={() => void handleImportManifestToMaster()}
          onCopyJson={() => void handleCopyJson()}
        />
      )}

      {activeTab === 'history' && (
        <TrackerHistoryTab
          records={exportHistory}
          onDownloadRecord={handleDownloadHistoryRecord}
        />
      )}

      {activeTab === 'status' && (
        <TrackerStatusTab
          snapshot={snapshot}
          profile={discoveredProfile}
          modules={discoveredModules}
        />
      )}

      {activeTab === 'guide' && <TrackerGuideTab />}

      {/* Collapsed Secondary Section: Advanced Diagnostics */}
      <div className="rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvancedDiagnostics((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-stone-800 dark:text-stone-300 bg-stone-300/70 dark:bg-[#111111] hover:bg-stone-300 dark:hover:bg-[#1c1c1c] transition"
        >
          <span>Advanced Diagnostics</span>
          {showAdvancedDiagnostics ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {showAdvancedDiagnostics && (
          <div className="p-3 space-y-2 border-t border-stone-300 dark:border-stone-800 text-[10px] font-mono">
            <div className="grid grid-cols-2 gap-y-1">
              <span className="text-stone-600 dark:text-stone-400">API Identifier</span>
              <span className="text-right truncate">{snapshot.metadata.apiIdentifier}</span>
              <span className="text-stone-600 dark:text-stone-400">Contract Version</span>
              <span className="text-right">
                {snapshot.serverContractVersion || snapshot.canonicalContract}
              </span>
              <span className="text-stone-600 dark:text-stone-400">Token Expires</span>
              <span className="text-right">{formatTime(snapshot.tokenExpiresAt)}</span>
              <span className="text-stone-600 dark:text-stone-400">Heartbeat Running</span>
              <span className="text-right">{snapshot.heartbeat.running ? 'Yes' : 'No'}</span>
              <span className="text-stone-600 dark:text-stone-400">Capabilities</span>
              <span className="text-right truncate">
                {snapshot.metadata.capabilities.join(', ')}
              </span>
            </div>

            {snapshot.diagnosticLogs.length > 0 && (
              <div className="pt-2 border-t border-stone-300 dark:border-stone-800 space-y-1 max-h-32 overflow-y-auto">
                <p className="text-stone-600 dark:text-stone-400 font-semibold">
                  Recent Connector Events
                </p>
                {snapshot.diagnosticLogs
                  .slice(-6)
                  .reverse()
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className="text-[9px] text-stone-700 dark:text-stone-400 break-words"
                    >
                      [{formatTime(entry.timestamp)}] ({entry.category}) {entry.message}
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      <SatelliteReadinessModal
        isOpen={satelliteModalOpen}
        readiness={satelliteReadiness}
        gpsBusy={gpsBusy}
        checking={checkingSatellite}
        latitude={editableConfig.gpsLatitude}
        longitude={editableConfig.gpsLongitude}
        accuracyMeters={editableConfig.locationAccuracyMeters}
        acquiredAt={editableConfig.coordinateAcquiredAt ?? null}
        onClose={() => setSatelliteModalOpen(false)}
        onRecheck={() => void recheckSatelliteReadiness()}
        onRequestPermissionAndCapture={handleAcquireConsentedSiteCoordinates}
        onSkipContinue={() => {
          setSatelliteModalOpen(false);
          setFeedback({
            type: 'info',
            message: 'Satellite location skipped. Coordinates stay null and JSON export remains ready.',
          });
        }}
      />
    </div>
  );
};
