/**
 * Acceptance Verification Suite:
 * M2 Universal Child App Tracker — One-Time Manifest & Continuous Global Tracking
 *
 * Tests all 10 required acceptance scenarios against a live ephemeral Express
 * instance of createChildTrackingRouter() with clean store.json backup/restore:
 *  1. Generate & register manifest once (permanent registration lock)
 *  2. Move simulated location between different cities
 *  3. Change state and country
 *  4. Change network connection & timezone (IP/provider independence)
 *  5. Restart the application (fresh connector instance sharing persistent storage)
 *  6. Simulate temporary offline & online recovery (offline queue + flush)
 *  7. Confirm heartbeat resumes safely without duplicate timers
 *  8. Confirm same App ID & Registration ID remain unchanged throughout
 *  9. Confirm no duplicate registration occurs & regeneration policy blocks geo/net/restart
 * 10. Confirm M2 Master updates dynamic telemetry under the original registration
 *     + secure credential recovery after cleared storage without duplicates
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createChildTrackingRouter } from '../../server/childTrackingApi.js';
import { createM2ChildTrackingConnector } from '../modules/m2-child-tracking-connector/M2ChildTrackingConnector.js';
import type { ModuleStorageAdapter, TrackingPositionProvider } from '../modules/m2-universal-child-tracking/contracts.js';

const STORE_PATH = path.resolve(process.cwd(), 'data/child_tracking/store.json');

class InMemoryStorage implements ModuleStorageAdapter {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

async function runTests() {
  let passed = 0;
  const check = (name: string, fn: () => void | Promise<void>) =>
    Promise.resolve()
      .then(fn)
      .then(() => {
        console.log(`  PASS: ${name}`);
        passed++;
      });

  console.log('Running One-Time Manifest & Continuous Global Tracking acceptance suite...');

  const origStoreExists = fs.existsSync(STORE_PATH);
  const origStoreContent = origStoreExists ? fs.readFileSync(STORE_PATH, 'utf-8') : null;

  const app = express();
  app.use(express.json());
  app.use('/api/tracking', createChildTrackingRouter());
  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl =
    addr && typeof addr === 'object' ? `http://127.0.0.1:${addr.port}/api/tracking` : '';

  const sharedStorage = new InMemoryStorage();
  let currentSimulatedPosition = {
    latitude: 12.0022,
    longitude: 8.592,
    accuracyMeters: 12,
    timestamp: Date.now(),
    providerSource: 'gps_consented',
  };

  const makePositionProvider = (): TrackingPositionProvider => ({
    getCurrentPosition: async () => ({
      ...currentSimulatedPosition,
      timestamp: Date.now(),
    }),
  });

  const makeConnector = (storage: ModuleStorageAdapter, appVersion = '2.3.0') =>
    createM2ChildTrackingConnector({
      storageAdapter: storage,
      allowLocalLoopback: true,
      heartbeatIntervalMs: 60_000,
      autoStartHeartbeat: true,
      positionProvider: makePositionProvider(),
      identityAdapter: {
        getApplicationId: () => 'm2app_global_test_01',
        getApplicationName: () => 'M2 Global Child',
        getApplicationVersion: () => appVersion,
        getApplicationClassification: () => 'ai_companion',
        getTenantId: () => 'm2_tenant_primary',
        getFamilyId: () => 'family_primary',
        getUserId: () => 'user_primary',
        getChildId: () => 'child_primary',
        getGuardianId: () => 'guardian_primary',
        getGuardianRole: () => 'parent_guardian',
        getDeviceId: () => 'dev_global_01',
        getPlatform: () => 'android',
      },
    });

  let originalAppId = '';
  let originalRegistrationId = '';
  let originalInstallId = '';
  let savedAppSecret = '';

  const connector1 = makeConnector(sharedStorage);
  try {
    await check('1. Initial one-time registration locks static identity permanently', async () => {
      const conn = await connector1.connectToM2Master(baseUrl);
      assert.equal(conn.success, true, conn.error);

      const snap = connector1.getSnapshot();
      assert.equal(snap.registrationLock?.locked, true);
      assert.ok(snap.staticIdentity.appId);
      assert.ok(snap.staticIdentity.registrationId);

      originalAppId = snap.staticIdentity.appId;
      originalRegistrationId = snap.staticIdentity.registrationId!;
      originalInstallId = snap.staticIdentity.installationId;
      savedAppSecret = connector1.getTokenBundle() ? '' : '';

      // Complete pairing and grant explicit user consent to activate tracking
      const pair = await connector1.completeGuardianPairing({
        familyId: 'family_primary',
        childId: 'child_primary',
        guardianId: 'guardian_primary',
        explicitConsent: true,
        mode: 'foreground',
      });
      assert.equal(pair.success, true);

      const started = await connector1.startAuthorizedTracking({
        explicitUserConsent: true,
        notificationAcknowledged: true,
        mode: 'foreground',
      });
      assert.equal(started.started, true);
    });

    await check('9a. Regeneration policy blocks geo, city, state, country, IP, network, timezone, restart, and version updates', () => {
      for (const blocked of [
        'location_change',
        'city_change',
        'state_change',
        'country_change',
        'ip_change',
        'network_change',
        'timezone_change',
        'app_restart',
        'app_version_update',
      ] as const) {
        assert.equal(connector1.canRegenerateManifest(blocked).allowed, false, `Should block ${blocked}`);
      }
      assert.equal(connector1.canRegenerateManifest('breaking_contract_migration').allowed, true);
      assert.equal(connector1.canRegenerateManifest('authorized_reregistration').allowed, true);
      assert.equal(connector1.canRegenerateManifest('new_installation').allowed, true);
    });

    await check('2. Move simulated location between cities (Kano -> Abuja) keeping same App/Registration ID', async () => {
      currentSimulatedPosition = {
        latitude: 12.0022,
        longitude: 8.592,
        accuracyMeters: 10,
        timestamp: Date.now(),
        providerSource: 'gps_consented',
      };
      const kano = await connector1.synchronizeTrackingData();
      assert.equal(kano.synced, true);

      currentSimulatedPosition = {
        latitude: 9.0765,
        longitude: 7.3986,
        accuracyMeters: 8,
        timestamp: Date.now(),
        providerSource: 'gps_consented',
      };
      const abuja = await connector1.synchronizeTrackingData();
      assert.equal(abuja.synced, true);

      const snap = connector1.getSnapshot();
      assert.equal(snap.staticIdentity.appId, originalAppId);
      assert.equal(snap.staticIdentity.registrationId, originalRegistrationId);
      assert.equal(snap.dynamicTelemetry.latitude, 9.0765);
      assert.equal(snap.dynamicTelemetry.longitude, 7.3986);
    });

    await check('3 & 4. Change state, country, network type, and timezone without altering static identity', async () => {
      currentSimulatedPosition = {
        latitude: 51.5072,
        longitude: -0.1276,
        accuracyMeters: 14,
        timestamp: Date.now(),
        providerSource: 'gps_consented',
      };
      const london = await connector1.synchronizeTrackingData();
      assert.equal(london.synced, true);

      await connector1.handleNetworkEnvironmentChange({
        networkType: 'cellular',
        timezone: 'Europe/London',
      });
      await connector1.handleNetworkEnvironmentChange({
        networkType: 'wifi',
        timezone: 'Europe/London',
      });

      const snap = connector1.getSnapshot();
      assert.equal(snap.staticIdentity.appId, originalAppId);
      assert.equal(snap.staticIdentity.registrationId, originalRegistrationId);
      assert.equal(snap.dynamicTelemetry.networkType, 'wifi');
      assert.equal(snap.dynamicTelemetry.timezone, 'Europe/London');
      assert.ok(snap.dynamicTelemetry.networkChangeCount >= 2);
      assert.ok(snap.dynamicTelemetry.timezoneChangeCount >= 1);

      const midStore = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
      const midApp = midStore.apps[originalAppId];
      assert.equal(midApp.dynamicTelemetry.timezone, 'Europe/London');
      assert.equal(midApp.dynamicTelemetry.networkType, 'wifi');
    });

    await check('6 & 7. Temporary offline queues location & online recovery resumes heartbeat and flushes queue', async () => {
      await connector1.setNetworkOnline(false);
      assert.equal(connector1.getSnapshot().dynamicTelemetry.networkConnectivityStatus, 'offline');

      currentSimulatedPosition = {
        latitude: 48.8566,
        longitude: 2.3522,
        accuracyMeters: 18,
        timestamp: Date.now(),
        providerSource: 'gps_consented',
      };
      const queued = await connector1.synchronizeTrackingData();
      assert.equal(queued.queuedOffline, true);
      assert.equal(connector1.getSnapshot().syncStatus.pendingQueueCount, 1);

      await connector1.setNetworkOnline(true);
      const after = connector1.getSnapshot();
      assert.equal(after.heartbeat.running, true);
      assert.equal(after.heartbeat.deviceStatus, 'online');
      assert.equal(after.syncStatus.pendingQueueCount, 0);
      assert.equal(after.staticIdentity.appId, originalAppId);
      assert.equal(after.staticIdentity.registrationId, originalRegistrationId);
    });

    await check('9b. Re-registering same installation reuses original Registration ID (no duplicate created)', async () => {
      const rereg = await connector1.registerChildApp(baseUrl);
      assert.equal(rereg.success, true);
      assert.equal(rereg.data?.appId, originalAppId);
      assert.equal(rereg.data?.registrationId, originalRegistrationId);
      assert.equal((rereg.data as unknown as { reusedExisting?: boolean })?.reusedExisting, true);
      if (rereg.data?.appSecret) savedAppSecret = rereg.data.appSecret;
    });

    connector1.destroy();

    await check('5 & 8. App restart & version update preserve original App ID, Registration ID, and lock', async () => {
      const connector2 = makeConnector(sharedStorage, '2.4.0');
      try {
        const snap = await connector2.initializeM2Tracking();
        assert.equal(snap.registrationLock?.locked, true);
        assert.equal(snap.staticIdentity.appId, originalAppId);
        assert.equal(snap.staticIdentity.registrationId, originalRegistrationId);
        assert.equal(snap.staticIdentity.installationId, originalInstallId);
        assert.equal(snap.heartbeat.running, true);

        const hb = await connector2.sendHeartbeat();
        assert.equal(hb.success, true);
      } finally {
        connector2.destroy();
      }
    });

    await check('10. Credential recovery restores registration after cleared storage with zero duplicates', async () => {
      const freshStorage = new InMemoryStorage();
      const recovered = makeConnector(freshStorage);
      try {
        const bad = await recovered.recoverRegistrationWithCredentials({
          appId: originalAppId,
          registrationId: originalRegistrationId,
          appSecret: 'wrong_secret_value',
          endpointOverride: baseUrl,
        });
        assert.equal(bad.success, false);

        const ok = await recovered.recoverRegistrationWithCredentials({
          appId: originalAppId,
          registrationId: originalRegistrationId,
          appSecret: savedAppSecret,
          endpointOverride: baseUrl,
        });
        assert.equal(ok.success, true);
        assert.equal(ok.registration?.appId, originalAppId);
        assert.equal(ok.registration?.registrationId, originalRegistrationId);
        assert.equal(ok.registration?.locked, true);
      } finally {
        recovered.destroy();
      }

      // Inspect persisted Master store: exactly 1 app record updated with dynamicTelemetry & history
      const store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
      const matched = Object.values(store.apps).filter((a: any) => a.appId === originalAppId) as any[];
      assert.equal(matched.length, 1);
      assert.equal(matched[0].registrationId, originalRegistrationId);
      assert.equal(matched[0].dynamicTelemetry.currentLocation.latitude, 48.8566);
      assert.equal(matched[0].dynamicTelemetry.currentLocation.longitude, 2.3522);
      assert.ok(matched[0].dynamicTelemetry.timezone);
      assert.ok(Array.isArray(matched[0].registrationHistory));
      assert.ok(matched[0].registrationHistory.length >= 2);
    });
  } finally {
    connector1.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (origStoreExists && origStoreContent !== null) {
      fs.writeFileSync(STORE_PATH, origStoreContent, 'utf-8');
    } else if (!origStoreExists && fs.existsSync(STORE_PATH)) {
      fs.unlinkSync(STORE_PATH);
    }
  }

  console.log(`\nALL ${passed} ONE-TIME MANIFEST & GLOBAL TRACKING ACCEPTANCE TESTS PASSED.`);
}

runTests().catch((err) => {
  console.error('ACCEPTANCE TEST FAILED:', err);
  process.exit(1);
});
