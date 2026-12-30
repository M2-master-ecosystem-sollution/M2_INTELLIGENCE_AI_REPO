/**
 * M2 Ecosystem — Universal Child App Tracker Connector Tabs
 *
 * Modular UI sections for the 10-section Universal Tracker Connector management console:
 * Overview, Identity, Global Communication, Satellite Config, Heartbeat Config,
 * JSON Generator, Export History, Connection Status, and Integration Instructions.
 */

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Eye,
  FileJson,
  Globe,
  HeartPulse,
  History,
  Info,
  Layers,
  Lock,
  Radio,
  RefreshCw,
  Satellite,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type {
  ConnectorStateSnapshot,
} from '../../modules/m2-child-tracking-connector/index.js';
import {
  DEFAULT_ORGANIZATION_NAME,
  DEFAULT_OWNER_NAME,
  M2_MASTER_IMPORT_PATH,
  TRACKING_MANIFEST_SCHEMA_VERSION,
  type ApiIntegrationStatus,
  type AutoDiscoveredAppInfo,
  type DiscoveredModuleSummary,
  type ExportReadinessStatus,
  type LocalTrackerIdentifiers,
  type M2TrackingRegistrationJson,
  type ReadinessBadgeStatus,
  type SatelliteLocationSource,
  type SatelliteReadinessReport,
  type TrackerEditableConfig,
  type TrackerExportHistoryRecord,
  type TrackingManifestValidationResult,
  type UniversalPlatformType,
} from '../../modules/m2-child-tracking-connector/registrationManifest.js';

export type TrackerTabId =
  | 'overview'
  | 'identity'
  | 'connection'
  | 'communication'
  | 'satellite'
  | 'heartbeat'
  | 'json'
  | 'history'
  | 'status'
  | 'guide';

export interface ImportedRegistrationResult {
  appId: string;
  registrationId: string;
  appCredentialId: string;
  contractVersion: string;
  schemaVersion: string;
  pairingInstructions: string;
}

function formatTs(ts?: number | null): string {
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

function originBadge(origin?: 'auto_discovered' | 'manual_override' | 'missing') {
  if (origin === 'manual_override') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-500/30">
        Manual
      </span>
    );
  }
  if (origin === 'auto_discovered') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
        Discovered
      </span>
    );
  }
  return (
    <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
      Missing
    </span>
  );
}

function readinessClasses(status: ExportReadinessStatus): string {
  if (status === 'READY') {
    return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40';
  }
  if (status === 'READY_WITH_WARNINGS') {
    return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';
  }
  return 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/40';
}

function statusPill(status: ReadinessBadgeStatus) {
  const classes =
    status === 'READY' || status === 'CONFIGURED'
      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
      : status === 'DETECTED'
      ? 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/40'
      : status === 'PERMISSION REQUIRED' || status === 'READY WITH WARNINGS'
      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40'
      : 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/40';
  return (
    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold font-mono whitespace-nowrap ${classes}`}>
      {status}
    </span>
  );
}

const INPUT_CLASS =
  'w-full px-2 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#111111] font-mono text-[10px] text-stone-900 dark:text-stone-100 placeholder:text-stone-500 focus:outline-none focus:ring-1 focus:ring-emerald-500';

const CARD_CLASS =
  'p-3 rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] space-y-2.5';

export const TrackerOverviewTab: React.FC<{
  snapshot: ConnectorStateSnapshot;
  profile: AutoDiscoveredAppInfo;
  validation: TrackingManifestValidationResult | null;
  exportCount: number;
  busyAction: string | null;
  localIds?: LocalTrackerIdentifiers;
  satelliteReadiness?: SatelliteReadinessReport | null;
  onOpenSatelliteSetup?: () => void;
  onNavigateTab: (tab: TrackerTabId) => void;
  onGenerateJson: () => void;
  onTestConnection: () => void;
  onConnect: () => void;
  onSendHeartbeat: () => void;
}> = ({
  snapshot,
  profile,
  validation,
  exportCount,
  busyAction,
  localIds,
  satelliteReadiness,
  onOpenSatelliteSetup,
  onNavigateTab,
  onGenerateJson,
  onTestConnection,
  onConnect,
  onSendHeartbeat,
}) => {
  const lifecycle = useMemo(
    () => [
      { label: '1. Discover application metadata', done: Boolean(profile.appName && profile.packageId) },
      { label: '2. Generate tracking registration JSON', done: Boolean(validation) },
      { label: '3. Validate manifest (zero-secret check)', done: Boolean(validation?.valid) },
      { label: '4. Export M2-TRACK JSON manifest', done: exportCount > 0 },
      {
        label: '5. Register with M2 Master console',
        done: Boolean(snapshot.appRegistration?.registrationId || snapshot.metadata.registrationId),
      },
      { label: '6. Configure M2 Master API endpoint', done: Boolean(snapshot.endpoint) },
      { label: '7. Complete authenticated handshake', done: snapshot.status === 'Connected' },
      {
        label: '8. Heartbeat & verified monitoring active',
        done: Boolean(snapshot.heartbeat.lastHeartbeatSuccessAt),
      },
    ],
    [profile, validation, exportCount, snapshot]
  );

  const completedSteps = lifecycle.filter((s) => s.done).length;
  const discoveryStatus: ReadinessBadgeStatus =
    profile.appName && profile.packageId ? 'DETECTED' : 'UNAVAILABLE';
  const apiContractStatus: ReadinessBadgeStatus = profile.backendApiBaseUrl
    ? 'CONFIGURED'
    : 'NOT DEPLOYED';
  const satStatus: ReadinessBadgeStatus =
    profile.gpsLatitude !== null && profile.gpsLongitude !== null
      ? 'CONFIGURED'
      : satelliteReadiness?.readinessStatus || 'DETECTED';
  const manifestStatus: ReadinessBadgeStatus =
    validation?.exportReady === 'READY'
      ? 'READY'
      : validation?.exportReady === 'READY_WITH_WARNINGS'
      ? 'READY WITH WARNINGS'
      : 'DETECTED';

  const postDeploymentFields = [
    { label: 'Product URL', value: profile.productUrl },
    { label: 'Production URL', value: profile.productionUrl },
    { label: 'API Base URL', value: profile.backendApiBaseUrl },
  ];

  return (
    <div className="space-y-3">
      {/* System Readiness Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className={CARD_CLASS}>
          <p className="text-[9px] uppercase tracking-wider text-stone-600 dark:text-stone-400">Discovery</p>
          <div className="pt-0.5">{statusPill(discoveryStatus)}</div>
        </div>
        <div className={CARD_CLASS}>
          <p className="text-[9px] uppercase tracking-wider text-stone-600 dark:text-stone-400">API Contract</p>
          <div className="pt-0.5">{statusPill(apiContractStatus)}</div>
        </div>
        <div className={CARD_CLASS}>
          <p className="text-[9px] uppercase tracking-wider text-stone-600 dark:text-stone-400">Satellite</p>
          <div className="pt-0.5">{statusPill(satStatus)}</div>
        </div>
        <div className={CARD_CLASS}>
          <p className="text-[9px] uppercase tracking-wider text-stone-600 dark:text-stone-400">Manifest</p>
          <div className="pt-0.5">{statusPill(manifestStatus)}</div>
        </div>
      </div>

      {/* Automatic Application Discovery Card */}
      <div className={CARD_CLASS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Automatic Application Discovery</span>
          </span>
          <div className="flex items-center gap-2">
            {onOpenSatelliteSetup && (
              <button
                type="button"
                onClick={onOpenSatelliteSetup}
                className="text-[10px] font-semibold text-sky-700 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
              >
                <Satellite className="w-3 h-3" />
                <span>Satellite Setup</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('identity')}
              className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Identity
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-y-1 text-[10px] font-mono">
          <span className="text-stone-600 dark:text-stone-400">App Name / Slug</span>
          <span className="text-right text-stone-900 dark:text-stone-100 truncate">
            {profile.appName || 'Not detected'}{profile.appSlug ? ` (${profile.appSlug})` : ''}
          </span>
          <span className="text-stone-600 dark:text-stone-400">Package ID</span>
          <span className="text-right text-stone-900 dark:text-stone-100 truncate">
            {profile.packageId || 'Missing'}
          </span>
          <span className="text-stone-600 dark:text-stone-400">Owner</span>
          <span className="text-right text-stone-900 dark:text-stone-100 font-semibold truncate">
            {profile.owner || DEFAULT_OWNER_NAME}
          </span>
          <span className="text-stone-600 dark:text-stone-400">Organization</span>
          <span className="text-right text-stone-900 dark:text-stone-100 font-semibold truncate">
            {profile.organization || DEFAULT_ORGANIZATION_NAME}
          </span>
          <span className="text-stone-600 dark:text-stone-400">Version / Platform</span>
          <span className="text-right text-stone-900 dark:text-stone-100 truncate">
            {profile.appVersion || '—'} · {profile.platform || '—'}
          </span>
          <span className="text-stone-600 dark:text-stone-400">Stack / Modules</span>
          <span className="text-right text-stone-900 dark:text-stone-100 truncate">
            {profile.framework || '—'} · {profile.modules.length} modules
          </span>
          <span className="text-stone-600 dark:text-stone-400">Database / Env</span>
          <span className="text-right text-stone-900 dark:text-stone-100 truncate">
            {profile.databaseType || '—'} · {profile.environment || '—'}
          </span>
          <span className="text-stone-600 dark:text-stone-400">Installation ID</span>
          <span className="text-right text-stone-900 dark:text-stone-100 truncate">
            {localIds?.installationId || snapshot.metadata.installationId}
          </span>
        </div>
      </div>

      {/* 3 Post-Deployment Fields Managed in M2 Master */}
      <div className={CARD_CLASS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>3 Post-Deployment Fields (M2 Master)</span>
          </span>
          <span className="text-[9px] font-mono text-stone-600 dark:text-stone-400">
            Schema {TRACKING_MANIFEST_SCHEMA_VERSION} · {exportCount} exported
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {postDeploymentFields.map((field) => (
            <div
              key={field.label}
              className="p-2 rounded border border-stone-400/50 dark:border-stone-800 bg-stone-200/70 dark:bg-[#111111] space-y-1 min-w-0"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {field.label}
                </span>
                {statusPill(field.value ? 'CONFIGURED' : 'NOT DEPLOYED')}
              </div>
              <p className="text-[9px] font-mono text-stone-600 dark:text-stone-400 truncate">
                {field.value || 'null (set in M2 Master after deploy)'}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Static Registration Identity vs Dynamic Runtime Telemetry */}
      <div className={CARD_CLASS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Static Identity vs Dynamic Runtime Telemetry</span>
          </span>
          {statusPill(snapshot.registrationLock?.locked ? 'CONFIGURED' : 'DETECTED')}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] font-mono">
          <div className="p-2 rounded border border-stone-400/50 dark:border-stone-800 bg-stone-200/70 dark:bg-[#111111] space-y-1">
            <p className="text-[9px] font-sans uppercase tracking-wider font-semibold text-stone-600 dark:text-stone-400">
              Static Registration (Locked)
            </p>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600 dark:text-stone-400">App ID</span>
              <span className="truncate text-stone-900 dark:text-stone-100">{snapshot.staticIdentity.appId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600 dark:text-stone-400">Registration ID</span>
              <span className="truncate text-stone-900 dark:text-stone-100">{snapshot.staticIdentity.registrationId || 'Pending'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600 dark:text-stone-400">Manifest Lock</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {snapshot.staticIdentity.locked ? 'REGISTERED & LOCKED' : 'INITIAL SETUP'}
              </span>
            </div>
          </div>
          <div className="p-2 rounded border border-stone-400/50 dark:border-stone-800 bg-stone-200/70 dark:bg-[#111111] space-y-1">
            <p className="text-[9px] font-sans uppercase tracking-wider font-semibold text-stone-600 dark:text-stone-400">
              Dynamic Telemetry (Continuous)
            </p>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600 dark:text-stone-400">Network / Health</span>
              <span className="uppercase text-stone-900 dark:text-stone-100">
                {snapshot.dynamicTelemetry.networkConnectivityStatus} · {snapshot.dynamicTelemetry.runtimeHealth}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600 dark:text-stone-400">Timezone</span>
              <span className="truncate text-stone-900 dark:text-stone-100">
                {snapshot.dynamicTelemetry.timezone || '—'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600 dark:text-stone-400">Location State</span>
              <span className="truncate text-stone-900 dark:text-stone-100">
                {snapshot.dynamicTelemetry.locationAvailability}
              </span>
            </div>
          </div>
        </div>
        <p className="text-[9px] text-stone-600 dark:text-stone-400">
          Moving cities, states, countries, IP addresses, networks, or timezones updates dynamic runtime telemetry only and never requires regenerating the manifest.
        </p>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => {
            onGenerateJson();
            onNavigateTab('json');
          }}
          disabled={busyAction !== null}
          className="px-2.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
        >
          <FileJson className="w-3.5 h-3.5 shrink-0" />
          <span>Generate JSON</span>
        </button>
        <button
          type="button"
          onClick={onTestConnection}
          disabled={busyAction !== null || snapshot.registrationRevoked}
          className="px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
        >
          <Activity className="w-3.5 h-3.5 shrink-0" />
          <span>Test Connection</span>
        </button>
        <button
          type="button"
          onClick={onConnect}
          disabled={busyAction !== null || snapshot.registrationRevoked}
          className="px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
        >
          <Wifi className="w-3.5 h-3.5 shrink-0" />
          <span>Connect Master</span>
        </button>
        <button
          type="button"
          onClick={onSendHeartbeat}
          disabled={busyAction !== null || snapshot.status !== 'Connected'}
          className="px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
        >
          <HeartPulse className="w-3.5 h-3.5 shrink-0" />
          <span>Send Heartbeat</span>
        </button>
      </div>

      {/* Lifecycle Progress Checklist (Steps 1–8) */}
      <div className={CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
            Pairing Lifecycle Progress
          </span>
          <span className="text-[10px] font-mono text-stone-600 dark:text-stone-400">
            {completedSteps}/{lifecycle.length} Complete
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-stone-400/40 dark:bg-stone-800 overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{ width: `${Math.round((completedSteps / lifecycle.length) * 100)}%` }}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {lifecycle.map((step) => (
            <div
              key={step.label}
              className="flex items-center gap-1.5 text-[10px] text-stone-800 dark:text-stone-300"
            >
              {step.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-stone-500/60 dark:border-stone-600 shrink-0" />
              )}
              <span className={step.done ? 'text-stone-900 dark:text-stone-100 font-medium' : 'text-stone-600 dark:text-stone-400'}>
                {step.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const TrackerIdentityTab: React.FC<{
  profile: AutoDiscoveredAppInfo;
  config: TrackerEditableConfig;
  assignedAppId?: string | null;
  discoveryLoading: boolean;
  onUpdateConfig: (patch: Partial<TrackerEditableConfig>) => void;
  onRefreshDiscovery: () => void;
  onSaveConfig: () => void;
}> = ({
  profile,
  config,
  assignedAppId,
  discoveryLoading,
  onUpdateConfig,
  onRefreshDiscovery,
  onSaveConfig,
}) => {
  const fieldRow = (
    label: string,
    originKey: string,
    input: React.ReactNode
  ) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[10px] font-semibold text-stone-800 dark:text-stone-300">
          {label}
        </label>
        {originBadge(profile.fieldOrigins[originKey])}
      </div>
      {input}
    </div>
  );

  return (
    <div className="space-y-3">
      <div className={CARD_CLASS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
              Application Identity & Deployment Metadata
            </h4>
            <p className="text-[10px] text-stone-600 dark:text-stone-400">
              Discovered values are read directly from this application. Missing fields stay empty until completed by an admin.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshDiscovery}
            disabled={discoveryLoading}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${discoveryLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Discovery</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {fieldRow(
            'Application Name',
            'appName',
            <input
              type="text"
              value={config.appName ?? ''}
              onChange={(e) => onUpdateConfig({ appName: e.target.value || null })}
              placeholder={profile.appName || 'Enter application name'}
              className={INPUT_CLASS}
            />
          )}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] font-semibold text-stone-800 dark:text-stone-300">
                App ID (M2 Master Assigned)
              </label>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border border-indigo-500/30">
                {assignedAppId ? 'Assigned' : 'Pending'}
              </span>
            </div>
            <input
              type="text"
              value={config.appId ?? assignedAppId ?? ''}
              onChange={(e) => onUpdateConfig({ appId: e.target.value || null })}
              placeholder="Pending M2 Master assignment"
              className={INPUT_CLASS}
            />
          </div>
          {fieldRow(
            'Package ID (reverse-DNS)',
            'packageId',
            <input
              type="text"
              value={config.packageId ?? ''}
              onChange={(e) => onUpdateConfig({ packageId: e.target.value || null })}
              placeholder={profile.packageId || 'com.company.app'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Application Version',
            'appVersion',
            <input
              type="text"
              value={config.appVersion ?? ''}
              onChange={(e) => onUpdateConfig({ appVersion: e.target.value || null })}
              placeholder={profile.appVersion || '1.0.0'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Platform',
            'platform',
            <select
              value={config.platform ?? profile.platform ?? ''}
              onChange={(e) =>
                onUpdateConfig({
                  platform: (e.target.value || null) as UniversalPlatformType | null,
                })
              }
              className={INPUT_CLASS}
            >
              <option value="">Select platform...</option>
              <option value="web">Web</option>
              <option value="pwa">Progressive Web App (PWA)</option>
              <option value="android">Android</option>
              <option value="ios">iOS</option>
              <option value="backend">Backend Service</option>
              <option value="full_stack">Full-Stack</option>
              <option value="cross_platform">Cross-Platform</option>
            </select>
          )}
          {fieldRow(
            'Environment',
            'environment',
            <select
              value={config.environment ?? profile.environment ?? ''}
              onChange={(e) =>
                onUpdateConfig({
                  environment: (e.target.value || null) as TrackerEditableConfig['environment'],
                })
              }
              className={INPUT_CLASS}
            >
              <option value="">Auto-detect</option>
              <option value="development">Development</option>
              <option value="preview">Preview</option>
              <option value="production">Production</option>
            </select>
          )}
          {fieldRow(
            'Category',
            'category',
            <input
              type="text"
              value={config.category ?? ''}
              onChange={(e) => onUpdateConfig({ category: e.target.value || null })}
              placeholder={profile.category || 'e.g. ai_companion, hospitality, ecommerce'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Owner Name (Fixed Default)',
            'owner',
            <input
              type="text"
              value={config.owner ?? DEFAULT_OWNER_NAME}
              onChange={(e) => onUpdateConfig({ owner: e.target.value || DEFAULT_OWNER_NAME })}
              placeholder={DEFAULT_OWNER_NAME}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Organization Name (Fixed Default)',
            'organization',
            <input
              type="text"
              value={config.organization ?? DEFAULT_ORGANIZATION_NAME}
              onChange={(e) => onUpdateConfig({ organization: e.target.value || DEFAULT_ORGANIZATION_NAME })}
              placeholder={DEFAULT_ORGANIZATION_NAME}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Contact Email',
            'contactEmail',
            <input
              type="email"
              value={config.contactEmail ?? ''}
              onChange={(e) => onUpdateConfig({ contactEmail: e.target.value || null })}
              placeholder="admin@example.com"
              className={INPUT_CLASS}
            />
          )}
        </div>

        {fieldRow(
          'Application Description',
          'appDescription',
          <textarea
            rows={2}
            value={config.appDescription ?? ''}
            onChange={(e) => onUpdateConfig({ appDescription: e.target.value || null })}
            placeholder={profile.appDescription || 'Describe application purpose'}
            className={INPUT_CLASS}
          />
        )}
      </div>

      <div className={CARD_CLASS}>
        <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
          Deployment & Stack Details
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {fieldRow(
            'Product URL (HTTPS, optional)',
            'productUrl',
            <input
              type="url"
              value={config.productUrl ?? ''}
              onChange={(e) => onUpdateConfig({ productUrl: e.target.value || null })}
              placeholder={profile.productUrl || 'https://product.example.com (blank if unavailable)'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Production URL (HTTPS, optional)',
            'productionUrl',
            <input
              type="url"
              value={config.productionUrl ?? ''}
              onChange={(e) => onUpdateConfig({ productionUrl: e.target.value || null })}
              placeholder={profile.productionUrl || 'https://app.example.com'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Development URL (never used as Product URL)',
            'developmentUrl',
            <input
              type="url"
              value={config.developmentUrl ?? ''}
              onChange={(e) => onUpdateConfig({ developmentUrl: e.target.value || null })}
              placeholder={profile.developmentUrl || 'Optional development URL'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Backend API Base URL',
            'backendApiBaseUrl',
            <input
              type="text"
              value={config.backendApiBaseUrl ?? ''}
              onChange={(e) => onUpdateConfig({ backendApiBaseUrl: e.target.value || null })}
              placeholder={profile.backendApiBaseUrl || '/api/tracking'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Hosting Provider',
            'hostingProvider',
            <input
              type="text"
              value={config.hostingProvider ?? ''}
              onChange={(e) => onUpdateConfig({ hostingProvider: e.target.value || null })}
              placeholder="e.g. Cloud Run, Vercel, Firebase Hosting"
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Framework',
            'framework',
            <input
              type="text"
              value={config.framework ?? ''}
              onChange={(e) => onUpdateConfig({ framework: e.target.value || null })}
              placeholder={profile.framework || 'Detected framework'}
              className={INPUT_CLASS}
            />
          )}
          {fieldRow(
            'Database Type',
            'databaseType',
            <input
              type="text"
              value={config.databaseType ?? ''}
              onChange={(e) => onUpdateConfig({ databaseType: e.target.value || null })}
              placeholder={profile.databaseType || 'Detected database architecture'}
              className={INPUT_CLASS}
            />
          )}
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-600 dark:text-stone-400">
          <span className="font-mono truncate">
            Sources: {profile.discoverySources.length > 0 ? profile.discoverySources.join(', ') : 'runtime'}
          </span>
          <button
            type="button"
            onClick={onSaveConfig}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition"
          >
            <Save className="w-3 h-3" />
            <span>Save Manual Overrides</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const TrackerCommunicationTab: React.FC<{
  snapshot: ConnectorStateSnapshot;
  profile: AutoDiscoveredAppInfo;
  config: TrackerEditableConfig;
  onUpdateConfig: (patch: Partial<TrackerEditableConfig>) => void;
  onSaveConfig: () => void;
}> = ({ snapshot, profile, config, onUpdateConfig, onSaveConfig }) => (
  <div className="space-y-3">
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>API Readiness &amp; Global Communication</span>
        </span>
        {statusPill(profile.backendApiBaseUrl ? 'CONFIGURED' : 'NOT DEPLOYED')}
      </div>

      <div className="grid grid-cols-2 gap-y-1 text-[10px] font-mono p-2 rounded border border-stone-400/50 dark:border-stone-800 bg-stone-200/70 dark:bg-[#111111]">
        <span className="text-stone-600 dark:text-stone-400">API Contract</span>
        <span className="text-right font-semibold">{snapshot.canonicalContract}</span>
        <span className="text-stone-600 dark:text-stone-400">Relative API Path</span>
        <span className="text-right font-semibold">{profile.relativeApiPath || '/api/tracking'}</span>
        <span className="text-stone-600 dark:text-stone-400">Public API Base URL</span>
        <span className="text-right font-semibold truncate">
          {profile.backendApiBaseUrl || 'null (set in M2 Master)'}
        </span>
        <span className="text-stone-600 dark:text-stone-400">Connection State</span>
        <span className="text-right">{snapshot.canonicalConnectionState}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="flex items-center justify-between gap-2 p-2 rounded border border-stone-400/50 dark:border-stone-700 bg-stone-200/70 dark:bg-[#111111] cursor-pointer text-[10px]">
          <span className="font-semibold">Communication Enabled</span>
          <input
            type="checkbox"
            checked={config.communicationEnabled}
            onChange={(e) => onUpdateConfig({ communicationEnabled: e.target.checked })}
            className="rounded border-stone-400"
          />
        </label>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold">Communication Protocol</label>
          <select
            value={config.communicationProtocol}
            onChange={(e) =>
              onUpdateConfig({
                communicationProtocol: e.target.value as TrackerEditableConfig['communicationProtocol'],
              })
            }
            className={INPUT_CLASS}
          >
            <option value="https_rest">HTTPS REST (JSON)</option>
            <option value="https_rest_sse">HTTPS REST + SSE Events</option>
            <option value="https_rest_ws">HTTPS REST + WebSocket</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {(
          [
            ['apiIntegrationSupport', 'API Integration Support'],
            ['moduleCommunicationSupport', 'Module Communication Support'],
            ['dataSynchronizationSupport', 'Data Synchronization Support'],
            ['eventCommunicationSupport', 'Event Communication Support'],
          ] as const
        ).map(([key, label]) => (
          <label
            key={key}
            className="flex items-center justify-between gap-2 p-2 rounded border border-stone-400/50 dark:border-stone-700 bg-stone-200/70 dark:bg-[#111111] cursor-pointer text-[10px]"
          >
            <span>{label}</span>
            <input
              type="checkbox"
              checked={config[key]}
              onChange={(e) => onUpdateConfig({ [key]: e.target.checked })}
              className="rounded border-stone-400"
            />
          </label>
        ))}
      </div>

      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold text-stone-800 dark:text-stone-300">
          Declared Capabilities ({profile.capabilities.length})
        </p>
        <div className="flex flex-wrap gap-1">
          {profile.capabilities.map((cap) => (
            <span
              key={cap}
              className="px-1.5 py-0.5 rounded font-mono text-[9px] bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-700 text-stone-800 dark:text-stone-300"
            >
              {cap}
            </span>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onSaveConfig}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition"
        >
          <Save className="w-3 h-3" />
          <span>Save Communication Settings</span>
        </button>
      </div>
    </div>
  </div>
);

export const TrackerSatelliteConfigCard: React.FC<{
  snapshot: ConnectorStateSnapshot;
  config: TrackerEditableConfig;
  readiness?: SatelliteReadinessReport | null;
  gpsBusy?: boolean;
  checkingReadiness?: boolean;
  onOpenSetupModal?: () => void;
  onRecheckReadiness?: () => void;
  onAcquireGps?: () => void;
  onUpdateConfig: (patch: Partial<TrackerEditableConfig>) => void;
  onSaveConfig: () => void;
}> = ({
  snapshot,
  config,
  readiness,
  gpsBusy = false,
  checkingReadiness = false,
  onOpenSetupModal,
  onRecheckReadiness,
  onAcquireGps,
  onUpdateConfig,
  onSaveConfig,
}) => {
  const effectivePermission =
    config.locationPermissionStatusOverride ||
    readiness?.permissionState ||
    snapshot.permission.status;
  const badgeStatus: ReadinessBadgeStatus =
    config.gpsLatitude !== null && config.gpsLongitude !== null
      ? 'CONFIGURED'
      : readiness?.readinessStatus || 'DETECTED';

  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
          <Satellite className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>Satellite Readiness &amp; Site Reference</span>
        </span>
        {statusPill(badgeStatus)}
      </div>

      <div className="p-2 rounded border border-sky-500/30 bg-sky-500/10 text-[10px] text-sky-900 dark:text-sky-200 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <span>
          Application/site reference coordinates stay separate from personal user telemetry. GPS is requested only after explicit user consent and never blocks JSON export when unavailable.
        </span>
      </div>

      <div className="grid grid-cols-2 gap-y-1 text-[10px] font-mono p-2 rounded border border-stone-400/50 dark:border-stone-800 bg-stone-200/70 dark:bg-[#111111]">
        <span className="text-stone-600 dark:text-stone-400">Browser Geolocation</span>
        <span className="text-right font-semibold">{readiness?.browserGeolocationSupported ? 'Supported' : 'Unavailable'}</span>
        <span className="text-stone-600 dark:text-stone-400">HTTPS Secure Context</span>
        <span className="text-right font-semibold">{readiness?.secureContext ? 'Yes' : 'No (Required)'}</span>
        <span className="text-stone-600 dark:text-stone-400">Permission State</span>
        <span className="text-right font-semibold uppercase">{effectivePermission}</span>
        <span className="text-stone-600 dark:text-stone-400">GPS / Network</span>
        <span className="text-right font-semibold">
          {readiness?.gpsCapability || 'unknown'} / {readiness?.networkLocationCapability || 'unknown'}
        </span>
        <span className="text-stone-600 dark:text-stone-400">Site Coordinates</span>
        <span className="text-right font-semibold">
          {config.gpsLatitude !== null && config.gpsLongitude !== null
            ? `${config.gpsLatitude.toFixed(4)}, ${config.gpsLongitude.toFixed(4)}${
                config.locationAccuracyMeters !== null ? ` (±${config.locationAccuracyMeters}m)` : ''
              }`
            : 'null (optional)'}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onOpenSetupModal && (
            <button
              type="button"
              onClick={onOpenSetupModal}
              className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition"
            >
              Open Satellite Setup
            </button>
          )}
          {onRecheckReadiness && (
            <button
              type="button"
              onClick={onRecheckReadiness}
              disabled={checkingReadiness}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${checkingReadiness ? 'animate-spin' : ''}`} />
              <span>Recheck</span>
            </button>
          )}
          {onAcquireGps && (
            <button
              type="button"
              onClick={onAcquireGps}
              disabled={gpsBusy}
              className="px-2.5 py-1.5 rounded-md border border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-900 dark:text-sky-200 text-[10px] font-semibold disabled:opacity-50"
            >
              {gpsBusy ? 'Requesting...' : 'Capture Site GPS'}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            onUpdateConfig({
              gpsLatitude: null,
              gpsLongitude: null,
              locationAccuracyMeters: null,
              locationSource: null,
              coordinateAcquiredAt: null,
            });
            onSaveConfig();
          }}
          className="px-2.5 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold"
        >
          Clear Coordinates
        </button>
      </div>
    </div>
  );
};

export const TrackerHeartbeatConfigCard: React.FC<{
  config: TrackerEditableConfig;
  onUpdateConfig: (patch: Partial<TrackerEditableConfig>) => void;
  onSaveConfig: () => void;
}> = ({ config, onUpdateConfig, onSaveConfig }) => (
  <div className={CARD_CLASS}>
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
        <Radio className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
        <span>Heartbeat & Retry Policy Configuration</span>
      </span>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <label className="flex items-center justify-between gap-2 p-2 rounded border border-stone-400/50 dark:border-stone-700 bg-stone-200/70 dark:bg-[#111111] cursor-pointer text-[10px]">
        <span className="font-semibold">Heartbeat Enabled</span>
        <input
          type="checkbox"
          checked={config.heartbeatEnabled}
          onChange={(e) => onUpdateConfig({ heartbeatEnabled: e.target.checked })}
          className="rounded border-stone-400"
        />
      </label>
      <label className="flex items-center justify-between gap-2 p-2 rounded border border-stone-400/50 dark:border-stone-700 bg-stone-200/70 dark:bg-[#111111] cursor-pointer text-[10px]">
        <span className="font-semibold">Connection Recovery Support</span>
        <input
          type="checkbox"
          checked={config.connectionRecoverySupport}
          onChange={(e) => onUpdateConfig({ connectionRecoverySupport: e.target.checked })}
          className="rounded border-stone-400"
        />
      </label>
      <div className="space-y-1">
        <label className="text-[10px] font-semibold">Heartbeat Interval (sec)</label>
        <input
          type="number"
          min={5}
          max={3600}
          value={config.heartbeatIntervalSeconds}
          onChange={(e) =>
            onUpdateConfig({
              heartbeatIntervalSeconds: Math.max(5, Math.min(3600, Number(e.target.value) || 30)),
            })
          }
          className={INPUT_CLASS}
        />
      </div>
      <div className="space-y-1">
        <label className="text-[10px] font-semibold">Connection Timeout (ms)</label>
        <input
          type="number"
          min={1000}
          max={120000}
          step={500}
          value={config.connectionTimeoutMs}
          onChange={(e) =>
            onUpdateConfig({
              connectionTimeoutMs: Math.max(1000, Math.min(120000, Number(e.target.value) || 12000)),
            })
          }
          className={INPUT_CLASS}
        />
      </div>
      <div className="space-y-1">
        <label className="text-[10px] font-semibold">Retry Max Attempts (0–10)</label>
        <input
          type="number"
          min={0}
          max={10}
          value={config.retryMaxAttempts}
          onChange={(e) =>
            onUpdateConfig({
              retryMaxAttempts: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
            })
          }
          className={INPUT_CLASS}
        />
      </div>
      <div className="space-y-1">
        <label className="text-[10px] font-semibold">Retry Backoff (ms)</label>
        <input
          type="number"
          min={250}
          max={60000}
          step={250}
          value={config.retryBackoffMs}
          onChange={(e) =>
            onUpdateConfig({
              retryBackoffMs: Math.max(250, Math.min(60000, Number(e.target.value) || 1500)),
            })
          }
          className={INPUT_CLASS}
        />
      </div>
    </div>

    <div className="flex justify-end">
      <button
        type="button"
        onClick={onSaveConfig}
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition"
      >
        <Save className="w-3 h-3" />
        <span>Save Heartbeat Policy</span>
      </button>
    </div>
  </div>
);

export const TrackerJsonGeneratorTab: React.FC<{
  manifest: M2TrackingRegistrationJson | null;
  manifestJson: string;
  validation: TrackingManifestValidationResult | null;
  busyAction: string | null;
  importedResult: ImportedRegistrationResult | null;
  config: TrackerEditableConfig;
  profile: AutoDiscoveredAppInfo;
  snapshot: ConnectorStateSnapshot;
  localIds?: LocalTrackerIdentifiers;
  satelliteReadiness?: SatelliteReadinessReport | null;
  gpsBusy?: boolean;
  onUpdateConfig: (patch: Partial<TrackerEditableConfig>) => void;
  onSaveConfig: () => void;
  onAcquireGps: () => void;
  onOpenSatelliteSetup?: () => void;
  onGenerate: () => void;
  onValidate: () => void;
  onDownload: () => void;
  onRegenerate: () => void;
  onViewHistory: () => void;
  onImportToMaster: () => void;
  onCopyJson: () => void;
}> = ({
  manifest,
  manifestJson,
  validation,
  busyAction,
  importedResult,
  config,
  profile,
  snapshot,
  localIds,
  satelliteReadiness,
  gpsBusy = false,
  onUpdateConfig,
  onSaveConfig,
  onAcquireGps,
  onOpenSatelliteSetup,
  onGenerate,
  onValidate,
  onDownload,
  onRegenerate,
  onViewHistory,
  onImportToMaster,
  onCopyJson,
}) => {
  const [showPreview, setShowPreview] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const parseNullableNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  const pendingMaster = validation?.pendingMasterFields ?? ['productUrl', 'productionUrl', 'apiBaseUrl'];

  return (
    <div className="space-y-3">
      {/* Automatic Readiness Header Card */}
      <div className={CARD_CLASS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <FileJson className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Automatic M2 Tracking Manifest Generator</span>
            </h4>
            <p className="text-[10px] text-stone-600 dark:text-stone-400 font-mono">
              Target file: {manifest?.metadata.exportFileName || 'M2-TRACK-[APP-NAME]-[VERSION].json'}
            </p>
          </div>
          {validation && (
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${readinessClasses(validation.exportReady)}`}
            >
              {validation.exportReady}
            </span>
          )}
        </div>

        {snapshot.registrationLock?.locked && (
          <div className="p-2 rounded border border-emerald-600/40 bg-emerald-500/10 text-[10px] text-emerald-900 dark:text-emerald-200 flex items-start gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              <strong>One-Time Manifest Registered &amp; Locked</strong> ({snapshot.registrationLock.appId} / {snapshot.registrationLock.registrationId}). Geographic, city, state, country, IP, network, and timezone updates flow through continuous telemetry — do <strong>not</strong> regenerate unless executing a breaking contract migration, new installation, or authorized re-registration.
            </span>
          </div>
        )}

        {/* Fixed Defaults & Auto-Discovered Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] font-mono p-2 rounded border border-stone-400/50 dark:border-stone-800 bg-stone-200/70 dark:bg-[#111111]">
          <div>
            <span className="text-stone-600 dark:text-stone-400">Owner: </span>
            <span className="font-semibold text-stone-900 dark:text-stone-100">{profile.owner || DEFAULT_OWNER_NAME}</span>
          </div>
          <div>
            <span className="text-stone-600 dark:text-stone-400">Organization: </span>
            <span className="font-semibold text-stone-900 dark:text-stone-100">{profile.organization || DEFAULT_ORGANIZATION_NAME}</span>
          </div>
          <div>
            <span className="text-stone-600 dark:text-stone-400">Local Install ID: </span>
            <span className="text-stone-900 dark:text-stone-100">{localIds?.installationId || snapshot.metadata.installationId}</span>
          </div>
          <div>
            <span className="text-stone-600 dark:text-stone-400">Relative API Path: </span>
            <span className="text-stone-900 dark:text-stone-100">{profile.relativeApiPath || '/api/tracking'}</span>
          </div>
        </div>

        {/* 3 Post-Deployment Fields Remaining for M2 Master */}
        <div className="p-2 rounded border border-amber-500/30 bg-amber-500/10 text-[10px] space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-amber-900 dark:text-amber-200">
              Only 3 Fields Left for M2 Master After Deployment
            </span>
            <span className="font-mono text-[9px] text-amber-800 dark:text-amber-300">
              {pendingMaster.length} pending
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['productUrl', 'productionUrl', 'apiBaseUrl'] as const).map((field) => {
              const isPending = pendingMaster.includes(field);
              return (
                <span key={field} className="inline-flex items-center gap-1 font-mono text-[9px]">
                  <span>{field}:</span>
                  {statusPill(isPending ? 'NOT DEPLOYED' : 'CONFIGURED')}
                </span>
              );
            })}
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onGenerate}
            disabled={busyAction !== null}
            className="px-2.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>GENERATE TRACKING JSON</span>
          </button>
          <button
            type="button"
            onClick={onValidate}
            disabled={busyAction !== null || !manifest}
            className="px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>VALIDATE JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            disabled={!manifestJson}
            className="px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>PREVIEW JSON</span>
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={busyAction !== null || !manifestJson || validation?.exportReady === 'BLOCKED'}
            className="px-2.5 py-2 rounded-md bg-stone-900 dark:bg-[#242424] hover:bg-stone-800 dark:hover:bg-[#303030] text-white border border-stone-800 dark:border-stone-700 text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>DOWNLOAD JSON</span>
          </button>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={busyAction !== null}
            className="px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span>REGENERATE JSON</span>
          </button>
          <button
            type="button"
            onClick={onViewHistory}
            className="px-2.5 py-2 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>VIEW EXPORT HISTORY</span>
          </button>
        </div>

        {/* Direct M2 Master Import & Satellite Setup Shortcuts */}
        <div className="pt-2 border-t border-stone-400/40 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {onOpenSatelliteSetup && (
              <button
                type="button"
                onClick={onOpenSatelliteSetup}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-900 dark:text-sky-200 text-[10px] font-semibold"
              >
                <Satellite className="w-3 h-3" />
                <span>Satellite Setup ({satelliteReadiness?.readinessStatus || 'DETECTED'})</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onImportToMaster}
            disabled={busyAction !== null || !manifest || validation?.exportReady === 'BLOCKED'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold transition disabled:opacity-50"
          >
            <Send className="w-3 h-3 shrink-0" />
            <span>Import into M2 Master</span>
          </button>
        </div>
      </div>

      {/* Optional Collapsed Manual Overrides (Not Required) */}
      <div className="rounded-lg border border-stone-400/60 dark:border-stone-800 bg-stone-300/50 dark:bg-[#181818] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between text-[10px] font-semibold text-stone-800 dark:text-stone-300 hover:bg-stone-300/80 dark:hover:bg-[#222222] transition"
        >
          <span>Optional Post-Deployment URLs &amp; Advanced Overrides (Not Required Before Export)</span>
          <span>{showAdvanced ? 'Hide' : 'Show'}</span>
        </button>
        {showAdvanced && (
          <div className="p-3 border-t border-stone-400/40 dark:border-stone-800 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold">Product URL (M2 Master)</label>
                <input
                  type="url"
                  value={config.productUrl ?? ''}
                  onChange={(e) => onUpdateConfig({ productUrl: e.target.value || null })}
                  placeholder="https://product.example.com"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold">Production URL (M2 Master)</label>
                <input
                  type="url"
                  value={config.productionUrl ?? ''}
                  onChange={(e) => onUpdateConfig({ productionUrl: e.target.value || null })}
                  placeholder="https://app.example.com"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold">API Base URL (M2 Master)</label>
                <input
                  type="url"
                  value={config.backendApiBaseUrl ?? ''}
                  onChange={(e) => onUpdateConfig({ backendApiBaseUrl: e.target.value || null })}
                  placeholder="https://api.example.com/api/tracking"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold">Satellite Latitude (optional)</label>
                <input
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  value={config.gpsLatitude ?? ''}
                  onChange={(e) => onUpdateConfig({ gpsLatitude: parseNullableNumber(e.target.value) })}
                  placeholder="null"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold">Satellite Longitude (optional)</label>
                <input
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  value={config.gpsLongitude ?? ''}
                  onChange={(e) => onUpdateConfig({ gpsLongitude: parseNullableNumber(e.target.value) })}
                  placeholder="null"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold">Location Source</label>
                <select
                  value={config.locationSource ?? ''}
                  onChange={(e) =>
                    onUpdateConfig({
                      locationSource: (e.target.value || null) as SatelliteLocationSource | null,
                    })
                  }
                  className={INPUT_CLASS}
                >
                  <option value="">Auto</option>
                  <option value="manual">Manual</option>
                  <option value="configured_site">Configured Site</option>
                  <option value="gps_consented">GPS (Consented)</option>
                  <option value="network_consented">Network (Consented)</option>
                  <option value="unknown">Unknown</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onAcquireGps}
                  disabled={gpsBusy}
                  className="px-2.5 py-1 rounded-md border border-sky-500/50 bg-sky-500/15 text-[10px] font-semibold disabled:opacity-50"
                >
                  {gpsBusy ? 'Requesting GPS...' : 'Capture Site GPS'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      gpsLatitude: null,
                      gpsLongitude: null,
                      locationAccuracyMeters: null,
                      locationSource: null,
                      coordinateAcquiredAt: null,
                    })
                  }
                  className="px-2.5 py-1 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] text-[10px] font-semibold"
                >
                  Clear GPS
                </button>
              </div>
              <button
                type="button"
                onClick={onSaveConfig}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold"
              >
                <Save className="w-3 h-3" />
                <span>Save Overrides</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Server-Issued M2 Master Registration Result */}
      {importedResult && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 space-y-1.5 text-[10px]">
          <p className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Registered via M2 Master JSON Import Console</span>
          </p>
          <div className="grid grid-cols-2 gap-y-0.5 font-mono">
            <span className="text-stone-600 dark:text-stone-400">Assigned App ID</span>
            <span className="text-right font-semibold text-stone-900 dark:text-stone-100">{importedResult.appId}</span>
            <span className="text-stone-600 dark:text-stone-400">Registration ID</span>
            <span className="text-right font-semibold text-stone-900 dark:text-stone-100">{importedResult.registrationId}</span>
            <span className="text-stone-600 dark:text-stone-400">Credential ID</span>
            <span className="text-right font-semibold text-stone-900 dark:text-stone-100">{importedResult.appCredentialId}</span>
            <span className="text-stone-600 dark:text-stone-400">Contract</span>
            <span className="text-right text-stone-900 dark:text-stone-100">{importedResult.contractVersion}</span>
          </div>
          <p className="text-stone-700 dark:text-stone-300 pt-1">{importedResult.pairingInstructions}</p>
        </div>
      )}

      {/* Validation Summary Metrics */}
      {validation && (
        <div className={CARD_CLASS}>
          <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
            Manifest Validation Summary
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-center font-mono">
            <div className="p-2 rounded bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-800">
              <div className="text-[9px] text-stone-600 dark:text-stone-400">Total</div>
              <div className="text-sm font-bold text-stone-900 dark:text-stone-100">{validation.totalFields}</div>
            </div>
            <div className="p-2 rounded bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-800">
              <div className="text-[9px] text-stone-600 dark:text-stone-400">Valid</div>
              <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400">{validation.validFields}</div>
            </div>
            <div className="p-2 rounded bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-800">
              <div className="text-[9px] text-stone-600 dark:text-stone-400">Missing Opt</div>
              <div className="text-sm font-bold text-amber-700 dark:text-amber-400">
                {(validation.missingOptionalFields ?? validation.missingFields).length}
              </div>
            </div>
            <div className="p-2 rounded bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-800">
              <div className="text-[9px] text-stone-600 dark:text-stone-400">Pending Master</div>
              <div className="text-sm font-bold text-sky-700 dark:text-sky-400">{pendingMaster.length}</div>
            </div>
            <div className="p-2 rounded bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-800">
              <div className="text-[9px] text-stone-600 dark:text-stone-400">Invalid</div>
              <div className="text-sm font-bold text-rose-700 dark:text-rose-400">{validation.invalidFields.length}</div>
            </div>
            <div className="p-2 rounded bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-800">
              <div className="text-[9px] text-stone-600 dark:text-stone-400">Readiness</div>
              <div className="text-[9px] font-bold mt-1 text-stone-900 dark:text-stone-100">{validation.exportReady}</div>
            </div>
          </div>

          {validation.secretLeaks.length > 0 && (
            <div className="p-2 rounded border border-rose-500/50 bg-rose-500/15 text-rose-900 dark:text-rose-200 text-[10px] space-y-1">
              <p className="font-bold flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                <span>Security Block — Sensitive Data Detected</span>
              </p>
              {validation.secretLeaks.map((leak, idx) => (
                <p key={idx} className="font-mono">{leak}</p>
              ))}
            </div>
          )}

          {validation.invalidFields.length > 0 && (
            <div className="p-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200 text-[10px] space-y-0.5">
              <p className="font-semibold">Invalid Fields</p>
              {validation.invalidFields.map((item) => (
                <p key={item.field} className="font-mono">
                  • {item.field}: {item.reason}
                </p>
              ))}
            </div>
          )}

          {validation.warnings.length > 0 && (
            <div className="p-2 rounded border border-stone-400/60 dark:border-stone-700 bg-stone-200/70 dark:bg-[#111111] text-[10px] space-y-0.5">
              <p className="font-semibold flex items-center gap-1 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3 h-3" />
                <span>Post-Deployment Notices</span>
              </p>
              {validation.warnings.map((w, idx) => (
                <p key={idx}>• {w}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Formatted JSON Preview Pane */}
      {showPreview && manifestJson && (
        <div className={CARD_CLASS}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
              JSON Manifest Preview
            </span>
            <button
              type="button"
              onClick={onCopyJson}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold"
            >
              <ClipboardCopy className="w-3 h-3" />
              <span>Copy JSON</span>
            </button>
          </div>
          <pre className="p-2.5 rounded-md border border-stone-400/60 dark:border-stone-800 bg-stone-950 text-emerald-300 text-[10px] font-mono max-h-72 overflow-auto whitespace-pre-wrap break-words">
            {manifestJson}
          </pre>
        </div>
      )}
    </div>
  );
};

export const TrackerHistoryTab: React.FC<{
  records: TrackerExportHistoryRecord[];
  onDownloadRecord: (record: TrackerExportHistoryRecord) => void;
}> = ({ records, onDownloadRecord }) => {
  const [previewId, setPreviewId] = useState<string | null>(null);

  if (records.length === 0) {
    return (
      <div className={`${CARD_CLASS} text-center py-6`}>
        <History className="w-5 h-5 mx-auto text-stone-500" />
        <p className="text-[11px] font-semibold text-stone-800 dark:text-stone-200">
          No Export History Yet
        </p>
        <p className="text-[10px] text-stone-600 dark:text-stone-400">
          Generate and download a tracking registration JSON file to record it here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {records.map((rec) => {
        const isOpen = previewId === rec.id;
        return (
          <div key={rec.id} className={CARD_CLASS}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-mono font-bold text-stone-900 dark:text-stone-100 break-all">
                  {rec.fileName}
                </p>
                <p className="text-[10px] text-stone-600 dark:text-stone-400 font-mono">
                  {formatTs(rec.exportedAt)} · Schema {rec.schemaVersion} · {rec.validFields}/{rec.totalFields} valid
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded border text-[9px] font-semibold shrink-0 ${readinessClasses(rec.readiness)}`}
              >
                {rec.readiness}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewId(isOpen ? null : rec.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#141414] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold"
              >
                <Eye className="w-3 h-3" />
                <span>{isOpen ? 'Hide Preview' : 'Preview'}</span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadRecord(rec)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-stone-900 dark:bg-[#242424] text-white border border-stone-800 dark:border-stone-700 text-[10px] font-semibold"
              >
                <Download className="w-3 h-3" />
                <span>Download</span>
              </button>
            </div>

            {isOpen && (
              <pre className="p-2 rounded border border-stone-400/60 dark:border-stone-800 bg-stone-950 text-emerald-300 text-[9px] font-mono max-h-52 overflow-auto whitespace-pre-wrap break-words">
                {rec.jsonContent}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const TrackerStatusTab: React.FC<{
  snapshot: ConnectorStateSnapshot;
  profile: AutoDiscoveredAppInfo;
  modules: DiscoveredModuleSummary[];
}> = ({ snapshot, profile, modules }) => (
  <div className="space-y-3">
    <div className={CARD_CLASS}>
      <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
        Runtime Health & Monitoring Status
      </h4>
      <div className="grid grid-cols-2 gap-y-1 text-[10px] font-mono">
        <span className="text-stone-600 dark:text-stone-400">Connection State</span>
        <span className="text-right font-semibold">{snapshot.canonicalConnectionState}</span>
        <span className="text-stone-600 dark:text-stone-400">Tracking State</span>
        <span className="text-right">{snapshot.canonicalTrackingState}</span>
        <span className="text-stone-600 dark:text-stone-400">App / Connector Version</span>
        <span className="text-right">
          {profile.appVersion || '—'} / {snapshot.connectorVersion}
        </span>
        <span className="text-stone-600 dark:text-stone-400">Server Contract</span>
        <span className="text-right">
          {snapshot.serverContractVersion || snapshot.canonicalContract}
        </span>
        <span className="text-stone-600 dark:text-stone-400">Last Heartbeat</span>
        <span className="text-right">{formatTs(snapshot.heartbeat.lastHeartbeatSuccessAt)}</span>
        <span className="text-stone-600 dark:text-stone-400">Server Last Online</span>
        <span className="text-right">{formatTs(snapshot.heartbeat.lastOnlineAt)}</span>
        <span className="text-stone-600 dark:text-stone-400">Last Successful Sync</span>
        <span className="text-right">{formatTs(snapshot.syncStatus.lastSuccessfulSyncAt)}</span>
        <span className="text-stone-600 dark:text-stone-400">Offline Queue</span>
        <span className="text-right">{snapshot.syncStatus.pendingQueueCount} pending</span>
        <span className="text-stone-600 dark:text-stone-400">Token Expires</span>
        <span className="text-right">{formatTs(snapshot.tokenExpiresAt)}</span>
        <span className="text-stone-600 dark:text-stone-400">Recovery Status</span>
        <span className="text-right">
          {snapshot.registrationRevoked ? 'Manual Fresh Registration Required' : 'Auto-Recovery Ready'}
        </span>
      </div>
      {snapshot.syncStatus.lastSyncError && (
        <div className="p-2 rounded border border-rose-500/40 bg-rose-500/10 text-[10px] font-mono text-rose-900 dark:text-rose-200">
          Last Error: {snapshot.syncStatus.lastSyncError}
        </div>
      )}
    </div>

    <div className={CARD_CLASS}>
      <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
        Registered Application Modules ({modules.length})
      </h4>
      <div className="max-h-48 overflow-y-auto divide-y divide-stone-400/30 dark:divide-stone-800 text-[10px] font-mono">
        {modules.length === 0 ? (
          <p className="py-2 text-stone-600 dark:text-stone-400">No runtime modules registered.</p>
        ) : (
          modules.map((m) => (
            <div key={m.id} className="py-1.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-semibold text-stone-900 dark:text-stone-100">{m.name}</span>
                <span className="text-stone-600 dark:text-stone-400 ml-1.5">
                  ({m.id}{typeof m.layer === 'number' ? ` · L${m.layer}` : ''})
                </span>
              </div>
              <span className="shrink-0 text-emerald-700 dark:text-emerald-400">
                v{m.version} · {m.status}
              </span>
            </div>
          ))
        )}
      </div>
    </div>

    <div className={CARD_CLASS}>
      <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100">
        Integration Event Log ({snapshot.diagnosticLogs.length})
      </h4>
      <div className="max-h-44 overflow-y-auto space-y-1 text-[9px] font-mono">
        {snapshot.diagnosticLogs.length === 0 ? (
          <p className="text-stone-600 dark:text-stone-400">No connector events recorded yet.</p>
        ) : (
          snapshot.diagnosticLogs
            .slice(-20)
            .reverse()
            .map((entry) => (
              <div
                key={entry.id}
                className="text-stone-800 dark:text-stone-300 break-words border-b border-stone-400/20 dark:border-stone-800/60 pb-1"
              >
                <span className="text-stone-500">[{formatTs(entry.timestamp)}]</span>{' '}
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">({entry.category})</span>{' '}
                {entry.message}
              </div>
            ))
        )}
      </div>
    </div>
  </div>
);

export const TrackerGuideTab: React.FC = () => {
  const steps = [
    { n: '1', title: 'Generate Tracking JSON', desc: 'Open the JSON Gen tab and click GENERATE TRACKING JSON to inspect auto-discovered application metadata.' },
    { n: '2', title: 'Complete Missing Info', desc: 'Use the Identity tab to fill in optional owner, organization, or production URL details without fabricating data.' },
    { n: '3', title: 'Validate Manifest', desc: 'Click VALIDATE JSON to verify schema compliance, field coverage, and zero embedded secrets.' },
    { n: '4', title: 'Download Export File', desc: 'Download M2-TRACK-[APP-NAME]-[VERSION].json with standard application/json formatting.' },
    { n: '5', title: 'Import into M2 Master', desc: `Navigate to ${M2_MASTER_IMPORT_PATH} and upload the exported file (or use direct Import into M2 Master).` },
    { n: '6', title: 'Provision Approved Pairing Config', desc: 'Enter the M2 Master HTTPS API URL or import the approved configuration JSON in the Connection tab.' },
    { n: '7', title: 'Authenticate & Pair', desc: 'Connect to M2 Master to complete the authenticated handshake and authorize Guardian pairing when location sharing is needed.' },
    { n: '8', title: 'Monitor Heartbeat & Status', desc: 'Verify online heartbeats, last synchronization timestamps, and credential rotation health from Overview and Status.' },
  ];

  return (
    <div className="space-y-3">
      <div className={CARD_CLASS}>
        <h4 className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>M2 Master Integration Instructions</span>
        </h4>
        <div className="p-2 rounded bg-stone-200 dark:bg-[#111111] border border-stone-400/50 dark:border-stone-700 font-mono text-[10px] text-emerald-800 dark:text-emerald-300 break-words">
          {M2_MASTER_IMPORT_PATH}
        </div>
        <div className="space-y-2 pt-1">
          {steps.map((s) => (
            <div key={s.n} className="flex items-start gap-2 text-[10px]">
              <span className="w-5 h-5 rounded-full bg-emerald-600/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 font-mono font-bold flex items-center justify-center shrink-0">
                {s.n}
              </span>
              <div>
                <p className="font-semibold text-stone-900 dark:text-stone-100">{s.title}</p>
                <p className="text-stone-700 dark:text-stone-400 leading-snug">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-semibold">Security & Privacy Guarantee</p>
          <p className="leading-snug">
            Exported tracking registration manifests never contain passwords, private keys, API keys, database credentials, permanent app secrets, or live access tokens. Personal user GPS coordinates are never collected automatically.
          </p>
        </div>
      </div>
    </div>
  );
};
