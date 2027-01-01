/**
 * M2 Child Tracking — Protected Module Access Gate
 * Dedicated password verification screen rendered before mounting or exposing
 * any M2 Child Tracking UI, configuration, diagnostics, registration, or exports.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  ChildTrackingAccessClient,
  type ChildTrackingAccessState,
} from '../../core/security/ChildTrackingAccessClient.js';

interface ChildTrackingAccessGateProps {
  onUnlocked?: () => void;
}

export const ChildTrackingAccessGate: React.FC<ChildTrackingAccessGateProps> = ({
  onUnlocked,
}) => {
  const client = ChildTrackingAccessClient.getInstance();
  const [accessState, setAccessState] = useState<ChildTrackingAccessState>(() => client.getState());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => client.getState().error);

  useEffect(() => {
    const unsub = client.subscribe((next) => {
      setAccessState(next);
      if (!next.authorized && next.error) {
        setError(next.error);
      }
    });
    void client.refreshStatus();
    return () => {
      unsub();
    };
  }, [client]);

  const isLockedOut = accessState.remainingLockSeconds > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || isLockedOut) return;
    setError(null);

    const candidate = password;
    // Immediately clear password from React state before sending
    setPassword('');
    setShowPassword(false);

    if (!candidate.trim()) {
      setError('Enter the access password.');
      return;
    }

    setBusy(true);
    const res = await client.unlock(candidate);
    setBusy(false);

    if (!res.success) {
      setError(res.error || 'Incorrect password. Please try again.');
      return;
    }

    setError(null);
    onUnlocked?.();
  };

  if (!accessState.loaded) {
    return (
      <div className="flex items-center justify-center p-8 text-xs text-stone-600 dark:text-stone-400 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading M2 Child Tracking...</span>
      </div>
    );
  }

  return (
    <div
      className="py-4 flex flex-col justify-center"
      data-testid="child-tracking-access-gate"
    >
      <div className="m2-skin-modal rounded-2xl border border-stone-400/70 dark:border-stone-700/80 bg-stone-300/65 dark:bg-[#181818] p-4 space-y-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-stone-900 text-white dark:bg-[#222222] border border-stone-800 dark:border-stone-700 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-stone-950 dark:text-white leading-tight">
              M2 Child Tracking
            </h3>
            <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
              Protected Module
            </p>
            <p className="text-[11px] text-stone-700 dark:text-stone-400 mt-1 leading-relaxed">
              Enter your access password to open M2 Child Tracking controls, configuration, and diagnostics.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="child-tracking-access-error"
            className="p-2.5 rounded-xl bg-rose-500/15 dark:bg-rose-950/50 border border-rose-500/40 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
          <div className="space-y-1.5">
            <label
              htmlFor="input-child-tracking-password"
              className="text-[11px] font-semibold block text-stone-800 dark:text-stone-200"
            >
              Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 absolute left-3 top-2.5 text-stone-500" />
              <input
                id="input-child-tracking-password"
                data-testid="child-tracking-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="off"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error && !isLockedOut) setError(null);
                }}
                disabled={isLockedOut || busy}
                placeholder={
                  isLockedOut
                    ? `Try again in ${accessState.remainingLockSeconds}s...`
                    : 'Enter password...'
                }
                className="m2-skin-input w-full pl-9 pr-9 py-2 rounded-xl border border-stone-400/70 dark:border-stone-700 bg-stone-200 dark:bg-[#121212] text-sm tracking-widest font-mono text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-600 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-2 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                data-testid="child-tracking-toggle-password"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            id="btn-unlock-child-tracking"
            data-testid="child-tracking-unlock-btn"
            disabled={busy || isLockedOut}
            className="m2-skin-primary-btn w-full px-4 py-2 rounded-xl bg-stone-900 text-white dark:bg-[#222222] dark:text-white border border-stone-800 dark:border-stone-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Unlock className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span>Unlock</span>
          </button>
        </form>

        <p className="text-[10px] text-stone-600 dark:text-stone-400 leading-snug text-center">
          Background tracking services continue running while this screen is locked.
        </p>
      </div>
    </div>
  );
};
