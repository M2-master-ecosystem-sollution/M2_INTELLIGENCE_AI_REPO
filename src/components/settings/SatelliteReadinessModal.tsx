/**
 * M2 Universal Child App Tracker Connector — Satellite Readiness Setup Modal
 *
 * Guides users cleanly through optional location permission & device readiness checks.
 * Privacy guarantee:
 * - Coordinates are strictly for optional application/site reference (separate from personal user telemetry).
 * - Location permission is ONLY requested after explicit user consent and an intentional button click.
 * - Never claims a device setting was enabled unless the browser/device confirms it.
 * - Missing or denied location NEVER blocks JSON manifest export.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  RefreshCw,
  Satellite,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ReadinessBadgeStatus,
  SatelliteReadinessReport,
} from '../../modules/m2-child-tracking-connector/registrationManifest.js';

function statusBadgeStyle(status: ReadinessBadgeStatus): string {
  switch (status) {
    case 'READY':
    case 'CONFIGURED':
      return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40';
    case 'PERMISSION REQUIRED':
    case 'READY WITH WARNINGS':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';
    case 'UNAVAILABLE':
    case 'NOT DEPLOYED':
      return 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/40';
    case 'DETECTED':
    default:
      return 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/40';
  }
}

export interface SatelliteReadinessModalProps {
  isOpen: boolean;
  readiness: SatelliteReadinessReport | null;
  gpsBusy: boolean;
  checking: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  acquiredAt: string | null;
  onClose: () => void;
  onRecheck: () => void;
  onRequestPermissionAndCapture: () => void;
  onSkipContinue: () => void;
}

export const SatelliteReadinessModal: React.FC<SatelliteReadinessModalProps> = ({
  isOpen,
  readiness,
  gpsBusy,
  checking,
  latitude,
  longitude,
  accuracyMeters,
  acquiredAt,
  onClose,
  onRecheck,
  onRequestPermissionAndCapture,
  onSkipContinue,
}) => {
  const [consentChecked, setConsentChecked] = useState(false);

  // Automatically recheck location availability when user returns from device settings
  useEffect(() => {
    if (!isOpen) return;
    const handleReturn = () => {
      if (document.visibilityState === 'visible') {
        onRecheck();
      }
    };
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [isOpen, onRecheck]);

  if (!isOpen) return null;

  const badgeStatus: ReadinessBadgeStatus =
    latitude !== null && longitude !== null
      ? 'CONFIGURED'
      : readiness?.readinessStatus || 'DETECTED';

  const isDenied = readiness?.permissionState === 'denied';
  const isUnavailable =
    !readiness?.browserGeolocationSupported ||
    !readiness?.secureContext ||
    readiness?.deviceLocationServiceAvailable === false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="satellite-setup-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-stone-400/70 dark:border-stone-700 bg-stone-100 dark:bg-[#141414] text-stone-900 dark:text-stone-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-stone-300 dark:border-stone-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Satellite className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h3 id="satellite-setup-modal-title" className="text-sm font-bold truncate">
              Satellite Readiness Setup
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-2 py-0.5 rounded border text-[9px] font-semibold font-mono ${statusBadgeStyle(badgeStatus)}`}
            >
              {badgeStatus}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Satellite Setup"
              className="p-1 rounded hover:bg-stone-300/70 dark:hover:bg-stone-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 text-[11px] max-h-[75vh] overflow-y-auto">
          <div className="p-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-950 dark:text-sky-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Why location access is requested (Optional)</p>
              <p className="leading-snug text-[10px]">
                Location access lets this Child App optionally record verified application/site reference coordinates in the registration manifest. These are kept strictly separate from personal user location telemetry. You can skip this step and export the JSON manifest safely with null coordinates.
              </p>
            </div>
          </div>

          {/* Detected Capabilities Matrix */}
          <div className="p-2.5 rounded-lg border border-stone-300 dark:border-stone-800 bg-stone-200/60 dark:bg-[#1a1a1a] grid grid-cols-2 gap-y-1.5 text-[10px] font-mono">
            <span className="text-stone-600 dark:text-stone-400">Browser Geolocation</span>
            <span className="text-right font-semibold">
              {readiness?.browserGeolocationSupported ? 'Supported' : 'Unavailable'}
            </span>
            <span className="text-stone-600 dark:text-stone-400">Secure Context (HTTPS)</span>
            <span className="text-right font-semibold">
              {readiness?.secureContext ? 'Yes' : 'No (Required)'}
            </span>
            <span className="text-stone-600 dark:text-stone-400">Permission State</span>
            <span className="text-right font-semibold uppercase">
              {readiness?.permissionState || 'prompt'}
            </span>
            <span className="text-stone-600 dark:text-stone-400">Device Location Service</span>
            <span className="text-right font-semibold">
              {readiness?.deviceLocationServiceAvailable === true
                ? 'Confirmed Active'
                : readiness?.deviceLocationServiceAvailable === false
                ? 'Disabled / Unavailable'
                : 'Unverified'}
            </span>
            <span className="text-stone-600 dark:text-stone-400">Platform</span>
            <span className="text-right font-semibold">
              {readiness?.settingsGuidance.platformLabel || 'Web'}
            </span>
            {latitude !== null && longitude !== null && (
              <>
                <span className="text-stone-600 dark:text-stone-400">Captured Site Fix</span>
                <span className="text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                  {latitude.toFixed(4)}, {longitude.toFixed(4)}
                  {accuracyMeters !== null ? ` (±${accuracyMeters}m)` : ''}
                </span>
              </>
            )}
            {acquiredAt && (
              <>
                <span className="text-stone-600 dark:text-stone-400">Acquired At</span>
                <span className="text-right truncate">
                  {new Date(acquiredAt).toLocaleString()}
                </span>
              </>
            )}
          </div>

          {/* Honest Issue & Device Settings Guidance */}
          {(isDenied || isUnavailable) && (
            <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-200 space-y-2 text-[10px]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">
                    {isDenied ? 'Location Permission Denied' : 'Location Service Unavailable'}
                  </p>
                  <p>{readiness?.lastErrorReason || 'Enable device location and browser permission manually.'}</p>
                </div>
              </div>
              <div className="space-y-1 pl-6">
                <p className="font-semibold">
                  How to enable on {readiness?.settingsGuidance.platformLabel || 'your device'}:
                </p>
                <ol className="list-decimal list-inside space-y-0.5 leading-snug">
                  {(readiness?.settingsGuidance.steps || []).map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
                <p className="text-[9px] text-amber-900/80 dark:text-amber-300/80 pt-1">
                  Direct OS settings shortcuts are not supported inside web browsers. After changing settings, return to this window and readiness will recheck automatically.
                </p>
              </div>
            </div>
          )}

          {/* Explicit Consent Checkbox */}
          {!isUnavailable && (
            <label className="flex items-start gap-2 p-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-200/70 dark:bg-[#1a1a1a] cursor-pointer text-[10px]">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 rounded border-stone-400"
              />
              <span>
                I explicitly consent to requesting location permission once to capture optional application/site reference coordinates (never collected in the background).
              </span>
            </label>
          )}

          {/* Confirmed Captured Banner */}
          {latitude !== null && longitude !== null && (
            <div className="p-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 text-[10px] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Site reference coordinates captured and ready for JSON manifest generation.</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-stone-300 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 bg-stone-200/50 dark:bg-[#111111]">
          <button
            type="button"
            onClick={onRecheck}
            disabled={checking || gpsBusy}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-100 dark:bg-[#1a1a1a] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
            <span>Recheck Availability</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSkipContinue}
              className="px-2.5 py-1.5 rounded-md border border-stone-400/70 dark:border-stone-700 bg-stone-100 dark:bg-[#1a1a1a] hover:bg-stone-300 dark:hover:bg-[#222222] text-[10px] font-semibold"
            >
              Skip (Keep Null)
            </button>
            <button
              type="button"
              onClick={onRequestPermissionAndCapture}
              disabled={!consentChecked || gpsBusy || isUnavailable}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold disabled:opacity-50 transition"
            >
              <MapPin className="w-3 h-3" />
              <span>{gpsBusy ? 'Requesting...' : 'Request Permission'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
