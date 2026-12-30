/**
 * Verification Suite: M2 Ecosystem Universal Child App Tracker Connector
 *
 * Verifies:
 * 1. Auto-discovery & manual override origin tracking (never invents missing values)
 * 2. Complete Universal Tracking Registration JSON generation (2.0.0-M2UTR)
 * 3. Strict schema validation, readiness statuses, coordinate checks, & secret-leak blocking
 * 4. Standardized export filename formatting: M2-TRACK-[APP-NAME]-[VERSION].json
 * 5. Backend router endpoints on an ephemeral port (with store.json backup & clean restore)
 * 6. Regression contract checks on M2ChildTrackingConnectorPanel.tsx
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createChildTrackingRouter } from '../../server/childTrackingApi.js';
import {
  DEFAULT_ORGANIZATION_NAME,
  DEFAULT_OWNER_NAME,
  DEFAULT_RELATIVE_API_PATH,
  M2_MASTER_IMPORT_PATH,
  POST_DEPLOYMENT_MASTER_FIELDS,
  TRACKING_MANIFEST_SCHEMA_VERSION,
  TRACKING_REGISTRATION_TYPE,
  buildExportFileName,
  buildTrackingRegistrationJson,
  createDefaultEditableConfig,
  detectEmbeddedSecrets,
  detectSatelliteReadiness,
  generateSecureId,
  getOrCreateLocalIdentifiers,
  resolveDiscoveredProfile,
  validateTrackingRegistrationJson,
} from '../modules/m2-child-tracking-connector/registrationManifest.js';

const STORE_PATH = path.resolve(process.cwd(), 'data/child_tracking/store.json');

async function runTests() {
  let passed = 0;
  const check = (name: string, fn: () => void | Promise<void>) =>
    Promise.resolve()
      .then(fn)
      .then(() => {
        console.log(`  PASS: ${name}`);
        passed++;
      });

  console.log('Running M2 Universal Child App Tracker Connector test suite...');

  // 1. Auto-discovery & manual override origins
  await check('resolveDiscoveredProfile tracks origins without fabricating missing fields', () => {
    const profile = resolveDiscoveredProfile({
      serverDiscovery: {
        appName: 'M2 Intelligence AI',
        packageId: 'com.m2intelligence.ai',
        appVersion: '2.3.0',
        platform: 'full_stack',
        category: 'ai_companion',
        environment: 'production',
        owner: null,
        organization: null,
        contactEmail: null,
        productionUrl: null,
        hostingProvider: null,
        databaseType: 'Firebase Firestore + Server JSON Store',
        framework: 'React + Vite + Express + TypeScript',
        pwaEnabled: true,
        mobileCapacitorConfigured: true,
        backendApiBaseUrl: '/api/tracking',
        discoverySources: ['package.json', 'metadata.json', 'capacitor.config.json'],
      },
      manualConfig: {
        owner: 'M2 Ecosystem Admin',
        productionUrl: 'https://m2.example.com',
      },
    });

    assert.equal(profile.appName, 'M2 Intelligence AI');
    assert.equal(profile.fieldOrigins.appName, 'auto_discovered');
    assert.equal(profile.fieldOrigins.owner, 'manual_override');
    assert.equal(profile.fieldOrigins.productionUrl, 'manual_override');
    assert.equal(profile.organization, DEFAULT_ORGANIZATION_NAME, 'Organization must enforce fixed default');
    assert.equal(profile.relativeApiPath, DEFAULT_RELATIVE_API_PATH, 'Relative path must stay in relativeApiPath');
    assert.equal(profile.backendApiBaseUrl, null, 'Relative /api/tracking must not become public apiBaseUrl');
    assert.equal(profile.hostingProvider, null, 'Missing hostingProvider must remain null');
    assert.equal(profile.fieldOrigins.hostingProvider, 'missing');
  });

  // 2. Export filename formatting
  await check('buildExportFileName produces M2-TRACK-[APP-NAME]-[VERSION].json', () => {
    assert.equal(
      buildExportFileName('M2 Intelligence AI', '2.3.0'),
      'M2-TRACK-M2-INTELLIGENCE-AI-2.3.0.json'
    );
    assert.equal(
      buildExportFileName('My Hotel Booking App!', '1.0.2-beta'),
      'M2-TRACK-MY-HOTEL-BOOKING-APP-1.0.2-beta.json'
    );
  });

  // 3. Complete JSON generation & privacy/security guarantees
  const baseProfile = resolveDiscoveredProfile({
    serverDiscovery: {
      appName: 'M2 Intelligence AI',
      appDescription: 'Unified AI platform',
      packageId: 'com.m2intelligence.ai',
      appVersion: '2.3.0',
      platform: 'full_stack',
      category: 'ai_companion',
      environment: 'production',
      owner: 'M2 Admin',
      organization: 'M2 Labs',
      contactEmail: 'admin@example.com',
      productUrl: 'https://product.m2.example.com',
      productionUrl: 'https://m2.example.com',
      backendApiBaseUrl: 'https://m2.example.com/api/tracking',
      hostingProvider: 'Cloud Run',
      databaseType: 'Firebase Firestore',
      framework: 'React + Vite + Express + TypeScript',
      pwaEnabled: true,
      mobileCapacitorConfigured: true,
      discoverySources: ['package.json'],
    },
    modules: [
      { id: 'ai_core', name: 'AI Core', version: '2.0.0', layer: 1, status: 'active' },
    ],
  });

  const baseManifest = buildTrackingRegistrationJson({
    profile: baseProfile,
    config: createDefaultEditableConfig(),
    installationId: 'inst_test_01',
    connectionStatus: 'CONNECTED',
    isHttpsEndpoint: true,
  });

  await check('buildTrackingRegistrationJson includes all required sections & security defaults', () => {
    assert.equal(baseManifest.schemaVersion, TRACKING_MANIFEST_SCHEMA_VERSION);
    assert.equal(baseManifest.registrationType, TRACKING_REGISTRATION_TYPE);
    assert.equal(baseManifest.satelliteConfiguration.autoCollectUserGps, false);
    assert.equal(baseManifest.satelliteConfiguration.gpsLatitude, null);
    assert.equal(baseManifest.satelliteConfiguration.gpsLongitude, null);
    assert.equal(baseManifest.securityRequirements.containsSecrets, false);
    assert.equal(baseManifest.apiIntegrationRequirements.masterImportTarget, M2_MASTER_IMPORT_PATH);
    assert.equal(baseManifest.metadata.exportFileName, 'M2-TRACK-M2-INTELLIGENCE-AI-2.3.0.json');
    assert.equal(baseManifest.moduleRegistry.length, 1);
    assert.equal(detectEmbeddedSecrets(baseManifest).length, 0);
  });

  // 4. Schema validation matrix
  await check('validateTrackingRegistrationJson accepts complete manifest as READY', () => {
    const res = validateTrackingRegistrationJson(baseManifest);
    assert.equal(res.valid, true);
    assert.equal(res.exportReady, 'READY');
    assert.equal(res.invalidFields.length, 0);
    assert.equal(res.secretLeaks.length, 0);
    assert.ok(res.totalFields >= 20);
    assert.ok(res.validFields >= 20);
  });

  await check('validateTrackingRegistrationJson blocks missing critical fields', () => {
    const broken = structuredClone(baseManifest);
    broken.applicationIdentity.appName = null;
    const res = validateTrackingRegistrationJson(broken);
    assert.equal(res.valid, false);
    assert.equal(res.exportReady, 'BLOCKED');
    assert.ok(res.missingFields.includes('applicationIdentity.appName'));
  });

  await check('validateTrackingRegistrationJson blocks bad packageId and insecure URLs', () => {
    const broken = structuredClone(baseManifest);
    broken.packageInformation.packageId = 'invalid_package';
    broken.deploymentInformation.productionUrl = 'http://insecure.example.com';
    broken.deploymentInformation.backendApiBaseUrl = 'javascript:alert(1)';
    const res = validateTrackingRegistrationJson(broken);
    assert.equal(res.valid, false);
    assert.equal(res.exportReady, 'BLOCKED');
    assert.ok(res.invalidFields.some((i) => i.field === 'packageInformation.packageId'));
    assert.ok(res.invalidFields.some((i) => i.field === 'deploymentInformation.productionUrl'));
    assert.ok(res.invalidFields.some((i) => i.field === 'deploymentInformation.backendApiBaseUrl'));
  });

  await check('validateTrackingRegistrationJson blocks partial coordinates, out-of-range GPS, and autoCollectUserGps=true', () => {
    const partial = structuredClone(baseManifest);
    partial.satelliteConfiguration.gpsLatitude = 12.0;
    partial.satelliteConfiguration.gpsLongitude = null;
    const resPartial = validateTrackingRegistrationJson(partial);
    assert.equal(resPartial.valid, false);
    assert.ok(resPartial.invalidFields.some((i) => i.field === 'satelliteConfiguration.coordinates'));

    const outOfRange = structuredClone(baseManifest);
    outOfRange.satelliteConfiguration.gpsLatitude = 120;
    outOfRange.satelliteConfiguration.gpsLongitude = 200;
    outOfRange.satelliteConfiguration.autoCollectUserGps = true as unknown as false;
    const resOor = validateTrackingRegistrationJson(outOfRange);
    assert.equal(resOor.valid, false);
    assert.ok(resOor.invalidFields.some((i) => i.field === 'satelliteConfiguration.gpsLatitude'));
    assert.ok(resOor.invalidFields.some((i) => i.field === 'satelliteConfiguration.gpsLongitude'));
    assert.ok(resOor.invalidFields.some((i) => i.field === 'satelliteConfiguration.autoCollectUserGps'));
  });

  await check('validateTrackingRegistrationJson flags unsupported capabilities as warnings', () => {
    const withUnknown = structuredClone(baseManifest);
    withUnknown.applicationCapabilities.push('non_existent_capability_xyz');
    const res = validateTrackingRegistrationJson(withUnknown);
    assert.equal(res.valid, true);
    assert.equal(res.exportReady, 'READY_WITH_WARNINGS');
    assert.ok(res.unsupportedCapabilities.includes('non_existent_capability_xyz'));
  });

  await check('validateTrackingRegistrationJson blocks embedded secrets', () => {
    const leaky = {
      ...structuredClone(baseManifest),
      password: 'super-secret-value-123',
    };
    const res = validateTrackingRegistrationJson(leaky);
    assert.equal(res.valid, false);
    assert.equal(res.exportReady, 'BLOCKED');
    assert.ok(res.secretLeaks.length > 0);
  });

  // 5. Ephemeral Express server test for new API routes (with clean store backup/restore)
  const originalStoreExists = fs.existsSync(STORE_PATH);
  const originalStoreContent = originalStoreExists ? fs.readFileSync(STORE_PATH, 'utf-8') : null;

  const app = express();
  app.use(express.json());
  app.use('/api/tracking', createChildTrackingRouter());
  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl =
    addr && typeof addr === 'object' ? `http://127.0.0.1:${addr.port}/api/tracking` : '';

  try {
    await check('GET /api/tracking/discovery returns real non-secret app metadata with fixed defaults and null URLs', async () => {
      const resp = await fetch(`${baseUrl}/discovery`);
      assert.equal(resp.status, 200);
      const body = await resp.json();
      assert.equal(body.success, true);
      assert.equal(body.discovery.packageId, 'com.m2intelligence.ai');
      assert.equal(body.discovery.owner, DEFAULT_OWNER_NAME);
      assert.equal(body.discovery.organization, DEFAULT_ORGANIZATION_NAME);
      assert.equal(body.discovery.relativeApiPath, DEFAULT_RELATIVE_API_PATH);
      assert.equal(body.discovery.backendApiBaseUrl, null);
      assert.equal(body.discovery.productUrl, null);
      assert.equal(body.discovery.productionUrl, null);
      assert.equal(detectEmbeddedSecrets(body).length, 0);
    });

    await check('POST /api/tracking/manifest/validate validates schema server-side', async () => {
      const resp = await fetch(`${baseUrl}/manifest/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: baseManifest }),
      });
      assert.equal(resp.status, 200);
      const body = await resp.json();
      assert.equal(body.success, true);
      assert.equal(body.validation.exportReady, 'READY');
    });

    let registeredAppId = '';
    let issuedSecret = '';

    await check('POST /api/tracking/apps/import-manifest rejects secret leaks with 400', async () => {
      const resp = await fetch(`${baseUrl}/apps/import-manifest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          manifest: {
            ...structuredClone(baseManifest),
            apiKey: 'AIzaSyFakeSecretValueForTesting1234567890',
          },
        }),
      });
      assert.equal(resp.status, 400);
      const body = await resp.json();
      assert.equal(body.code, 'SECRET_EMBEDDED_IN_MANIFEST');
    });

    let registeredRegistrationId = '';

    await check('POST /api/tracking/apps/import-manifest registers app and issues pairing credentials', async () => {
      const resp = await fetch(`${baseUrl}/apps/import-manifest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: baseManifest }),
      });
      assert.equal(resp.status, 201);
      const body = await resp.json();
      assert.equal(body.success, true);
      assert.equal(body.duplicateDetected, false);
      assert.ok(body.appId.startsWith('m2app_'));
      assert.ok(body.registrationId.startsWith('reg_'));
      assert.ok(body.appCredentialId.startsWith('cred_'));
      assert.ok(body.appSecret.startsWith('m2appsec_'));
      registeredAppId = body.appId;
      registeredRegistrationId = body.registrationId;
      issuedSecret = body.appSecret;
    });

    await check('POST /api/tracking/apps/import-manifest detects duplicates (200 reuse & 409 rejectDuplicates)', async () => {
      const rejectResp = await fetch(`${baseUrl}/apps/import-manifest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: baseManifest, rejectDuplicates: true }),
      });
      assert.equal(rejectResp.status, 409);
      const rejectBody = await rejectResp.json();
      assert.equal(rejectBody.code, 'DUPLICATE_REGISTRATION_DETECTED');

      const reuseResp = await fetch(`${baseUrl}/apps/import-manifest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: baseManifest }),
      });
      assert.equal(reuseResp.status, 200);
      const reuseBody = await reuseResp.json();
      assert.equal(reuseBody.success, true);
      assert.equal(reuseBody.duplicateDetected, true);
      assert.equal(reuseBody.duplicateAction, 'updated_existing');
      assert.equal(reuseBody.appId, registeredAppId);
      assert.equal(reuseBody.registrationId, registeredRegistrationId);
      issuedSecret = reuseBody.appSecret;
    });

    await check('POST /api/tracking/apps/rotate-credentials rotates secret and rejects unauthorized calls', async () => {
      const denied = await fetch(`${baseUrl}/apps/rotate-credentials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: registeredAppId, appSecret: 'wrong-secret' }),
      });
      assert.equal(denied.status, 401);

      const rotated = await fetch(`${baseUrl}/apps/rotate-credentials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: registeredAppId, appSecret: issuedSecret }),
      });
      assert.equal(rotated.status, 200);
      const body = await rotated.json();
      assert.equal(body.success, true);
      assert.notEqual(body.appSecret, issuedSecret);
      assert.ok(body.appCredentialId.startsWith('cred_'));
    });

    await check('POST /api/tracking/exports & GET /api/tracking/exports persist and return history', async () => {
      const now = Date.now();
      const postResp = await fetch(`${baseUrl}/exports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          record: {
            id: 'exp_test_unit_001',
            fileName: baseManifest.metadata.exportFileName,
            schemaVersion: baseManifest.schemaVersion,
            connectorVersion: baseManifest.connectorVersion,
            appName: baseManifest.applicationIdentity.appName,
            appVersion: baseManifest.packageInformation.appVersion,
            exportedAt: now,
            exportedAtIso: new Date(now).toISOString(),
            readiness: 'READY',
            totalFields: 24,
            validFields: 24,
            missingCount: 0,
            invalidCount: 0,
            jsonContent: JSON.stringify(baseManifest, null, 2),
          },
        }),
      });
      assert.equal(postResp.status, 201);

      const getResp = await fetch(`${baseUrl}/exports`);
      assert.equal(getResp.status, 200);
      const body = await getResp.json();
      assert.equal(body.success, true);
      assert.ok(body.exports.some((e: { id: string }) => e.id === 'exp_test_unit_001'));
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (originalStoreExists && originalStoreContent !== null) {
      fs.writeFileSync(STORE_PATH, originalStoreContent, 'utf-8');
    }
  }

  // 6. Regression contract checks on M2ChildTrackingConnectorPanel.tsx
  await check('M2ChildTrackingConnectorPanel preserves all required strings and forbidden symbols remain absent', () => {
    const panelPath = path.resolve(process.cwd(), 'src/components/settings/M2ChildTrackingConnectorPanel.tsx');
    const src = fs.readFileSync(panelPath, 'utf-8');
    const required = [
      'Connect to M2 Master Tracking API',
      'Connect this application to your authorized M2 Master Father Tracking Service.',
      'Connect to M2 Master',
      'Test Connection',
      'Save Connection',
      'Disconnect',
    ];
    for (const s of required) {
      assert.ok(src.includes(s), `Missing required string: ${s}`);
    }
    assert.ok(!src.includes('exportModuleZipPackage'), 'Must not include exportModuleZipPackage');
    assert.ok(!src.includes('generateChildAppWithModules'), 'Must not include generateChildAppWithModules');
    assert.ok(
      !fs.existsSync(path.resolve(process.cwd(), 'src/components/settings/M2ChildTrackingPanel.tsx')),
      'Legacy duplicate M2ChildTrackingPanel.tsx must not exist'
    );
  });

  // 7. Upgraded JSON Generator tests (Organization, Product URL, Satellite, API, Backward Compatibility, Round-Trip)
  await check('Owner and Organization enforce fixed defaults even when blank strings are supplied', () => {
    const emptyServer = resolveDiscoveredProfile({
      serverDiscovery: {
        appName: 'Demo Child',
        packageId: 'com.m2.demo',
        appVersion: '1.0.0',
        platform: 'web',
        owner: null,
        organization: null,
        contactEmail: null,
      },
      manualConfig: {},
    });

    const withDefaultOrg = buildTrackingRegistrationJson({
      profile: emptyServer,
      config: createDefaultEditableConfig(),
    });
    assert.equal(withDefaultOrg.ownerInformation.owner, DEFAULT_OWNER_NAME);
    assert.equal(withDefaultOrg.ownerInformation.organization, DEFAULT_ORGANIZATION_NAME);
    assert.equal(withDefaultOrg.organizationInformation?.organizationName, DEFAULT_ORGANIZATION_NAME);
    assert.equal(withDefaultOrg.organizationInformation?.defaultApplied, true);
    assert.equal(withDefaultOrg.organizationInformation?.fixedDefaultsEnforced, true);
    assert.equal(withDefaultOrg.ownerInformation.contactEmail, null);

    const blankSupplied = buildTrackingRegistrationJson({
      profile: emptyServer,
      config: { ...createDefaultEditableConfig(), owner: '', organization: '   ' },
    });
    assert.equal(blankSupplied.ownerInformation.owner, DEFAULT_OWNER_NAME);
    assert.equal(blankSupplied.ownerInformation.organization, DEFAULT_ORGANIZATION_NAME);
    assert.equal(blankSupplied.organizationInformation?.organizationName, DEFAULT_ORGANIZATION_NAME);
    assert.equal(blankSupplied.organizationInformation?.defaultApplied, true);

    const customOrg = buildTrackingRegistrationJson({
      profile: emptyServer,
      config: { ...createDefaultEditableConfig(), organization: 'Custom Partner Org' },
    });
    assert.equal(customOrg.ownerInformation.organization, 'Custom Partner Org');
    assert.equal(customOrg.organizationInformation?.organizationName, 'Custom Partner Org');
    assert.equal(customOrg.organizationInformation?.defaultApplied, false);
  });

  await check('Product URL never substitutes developmentUrl and optional blank fields do not block export', () => {
    const devOnlyProfile = resolveDiscoveredProfile({
      serverDiscovery: {
        appName: 'DevOnly App',
        packageId: 'com.m2.devonly',
        appVersion: '1.2.0',
        platform: 'pwa',
        environment: 'development',
        developmentUrl: 'https://dev.example.com',
        productionUrl: null,
        productUrl: null,
        backendApiBaseUrl: null,
      },
      manualConfig: {},
    });
    assert.equal(devOnlyProfile.productUrl, null);
    assert.equal(devOnlyProfile.productionUrl, null);
    assert.equal(devOnlyProfile.backendApiBaseUrl, null);

    const manifest = buildTrackingRegistrationJson({
      profile: devOnlyProfile,
      config: { ...createDefaultEditableConfig(), backendApiBaseUrl: null },
    });
    assert.equal(manifest.productInformation?.productUrl, null);
    assert.equal(manifest.apiIntegrationRequirements.apiBaseUrl, null);
    assert.equal(manifest.apiIntegrationRequirements.apiDocumentationUrl, null);
    assert.equal(manifest.satelliteConfiguration.satelliteLatitude, null);
    assert.equal(manifest.satelliteConfiguration.satelliteLongitude, null);

    const res = validateTrackingRegistrationJson(manifest);
    assert.equal(res.valid, true, 'Missing optional fields must not block export');
    assert.notEqual(res.exportReady, 'BLOCKED');
    assert.ok(res.missingOptionalFields.length > 0);
    assert.ok(res.missingOptionalFields.includes('productInformation.productUrl'));
    assert.deepEqual(res.pendingMasterFields, [...POST_DEPLOYMENT_MASTER_FIELDS]);
  });

  await check('Invalid productUrl, apiDocumentationUrl, apiVersion, accuracy, and locationSource are blocked', () => {
    const invalid = structuredClone(baseManifest);
    invalid.productInformation = {
      productUrl: 'http://insecure-product.example.com',
      productionUrl: null,
      developmentUrl: null,
      hostingProvider: null,
      urlSource: 'manual_override',
    };
    invalid.apiIntegrationRequirements.apiDocumentationUrl = 'javascript:alert(1)';
    invalid.apiIntegrationRequirements.apiVersion = 'bad version with spaces!';
    invalid.satelliteConfiguration.gpsLatitude = 11.9964;
    invalid.satelliteConfiguration.gpsLongitude = 8.5167;
    invalid.satelliteConfiguration.satelliteLatitude = 11.9964;
    invalid.satelliteConfiguration.satelliteLongitude = 8.5167;
    invalid.satelliteConfiguration.locationAccuracyMeters = -5;
    invalid.satelliteConfiguration.locationSource = 'fabricated_source' as unknown as 'manual';

    const res = validateTrackingRegistrationJson(invalid);
    assert.equal(res.valid, false);
    assert.equal(res.exportReady, 'BLOCKED');
    assert.ok(res.invalidFields.some((f) => f.field === 'productInformation.productUrl'));
    assert.ok(res.invalidFields.some((f) => f.field === 'apiIntegrationRequirements.apiDocumentationUrl'));
    assert.ok(res.invalidFields.some((f) => f.field === 'apiIntegrationRequirements.apiVersion'));
    assert.ok(res.invalidFields.some((f) => f.field === 'satelliteConfiguration.locationAccuracyMeters'));
    assert.ok(res.invalidFields.some((f) => f.field === 'satelliteConfiguration.locationSource'));
  });

  await check('Valid site satellite coordinates sync gpsLatitude/satelliteLatitude and keep site reference scope', () => {
    const withCoords = buildTrackingRegistrationJson({
      profile: baseProfile,
      config: {
        ...createDefaultEditableConfig(),
        gpsLatitude: 11.9964,
        gpsLongitude: 8.5167,
        locationAccuracyMeters: 15,
        locationSource: 'configured_site',
      },
    });
    assert.equal(withCoords.satelliteConfiguration.gpsLatitude, 11.9964);
    assert.equal(withCoords.satelliteConfiguration.satelliteLatitude, 11.9964);
    assert.equal(withCoords.satelliteConfiguration.gpsLongitude, 8.5167);
    assert.equal(withCoords.satelliteConfiguration.satelliteLongitude, 8.5167);
    assert.equal(withCoords.satelliteConfiguration.locationAccuracyMeters, 15);
    assert.equal(withCoords.satelliteConfiguration.locationSource, 'configured_site');
    assert.equal(withCoords.satelliteConfiguration.scope, 'application_site_reference');
    const res = validateTrackingRegistrationJson(withCoords);
    assert.equal(res.valid, true);
  });

  await check('Extended secret detector blocks dbPassword, connection strings, sessionToken, authSecret, apiSecret, authToken, privateKeyPem', () => {
    for (const [key, val] of [
      ['dbPassword', 's3cr3tPass!'],
      ['connectionString', 'postgres://user:pass@db/main'],
      ['databaseUrl', 'mysql://user:pass@db/main'],
      ['sessionToken', 'sess_1234567890'],
      ['authSecret', 'authsec_1234567890'],
      ['apiSecret', 'sec_1234567890'],
      ['authToken', 'tok_1234567890'],
      ['privateKeyPem', '-----BEGIN PRIVATE KEY-----'],
    ]) {
      const candidate = { ...structuredClone(baseManifest), [key]: val };
      const res = validateTrackingRegistrationJson(candidate);
      assert.equal(res.valid, false, `Should reject secret key '${key}'`);
      assert.ok(res.secretLeaks.length > 0, `Should report leak for '${key}'`);
    }
  });

  await check('Local identifier generation & Node satellite readiness report work honestly', async () => {
    const id1 = generateSecureId('inst', 8);
    const id2 = generateSecureId('inst', 8);
    assert.ok(id1.startsWith('inst_'));
    assert.ok(id2.startsWith('inst_'));
    assert.notEqual(id1, id2);

    const localIds = getOrCreateLocalIdentifiers();
    assert.ok(localIds.installationId.startsWith('inst_'));
    assert.ok(localIds.localConnectorInstanceId.startsWith('conn_'));
    assert.ok(localIds.localDeviceInstallationRef.startsWith('devref_'));

    const readiness = await detectSatelliteReadiness();
    assert.equal(readiness.browserGeolocationSupported, false);
    assert.equal(readiness.permissionState, 'unavailable');
    assert.equal(readiness.readinessStatus, 'UNAVAILABLE');
    assert.ok(readiness.settingsGuidance.steps.length > 0);
  });

  await check('Backward compatibility: legacy 2.0.0-M2UTR manifest without new sections validates and imports cleanly', async () => {
    const legacy = structuredClone(baseManifest);
    delete legacy.organizationInformation;
    delete legacy.productInformation;
    delete legacy.satelliteConfiguration.satelliteLatitude;
    delete legacy.satelliteConfiguration.satelliteLongitude;
    delete legacy.satelliteConfiguration.locationSource;
    delete legacy.satelliteConfiguration.scope;
    delete legacy.apiIntegrationRequirements.apiBaseUrl;
    delete legacy.apiIntegrationRequirements.apiVersion;
    delete legacy.apiIntegrationRequirements.apiProtocol;
    delete legacy.apiIntegrationRequirements.apiIntegrationStatus;
    delete legacy.apiIntegrationRequirements.apiAuthenticationMethod;
    delete legacy.apiIntegrationRequirements.apiCapabilities;
    delete legacy.apiIntegrationRequirements.apiDocumentationUrl;

    const val = validateTrackingRegistrationJson(legacy);
    assert.equal(val.valid, true);

    const origExists = fs.existsSync(STORE_PATH);
    const origContent = origExists ? fs.readFileSync(STORE_PATH, 'utf-8') : null;
    const compatApp = express();
    compatApp.use(express.json());
    compatApp.use('/api/tracking', createChildTrackingRouter());
    const compatServer: http.Server = await new Promise((resolve) => {
      const s = compatApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const compatAddr = compatServer.address();
    const compatBase =
      compatAddr && typeof compatAddr === 'object' ? `http://127.0.0.1:${compatAddr.port}/api/tracking` : '';
    try {
      const legacyResp = await fetch(`${compatBase}/apps/import-manifest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: legacy }),
      });
      assert.equal(legacyResp.status, 201);

      // Full upgraded JSON serialize -> parse -> re-import round-trip (same installationId)
      const upgraded = buildTrackingRegistrationJson({
        profile: baseProfile,
        installationId: legacy.applicationIdentity.installationId,
        config: {
          ...createDefaultEditableConfig(),
          productUrl: 'https://product.m2.example.com',
          gpsLatitude: 11.9964,
          gpsLongitude: 8.5167,
          locationAccuracyMeters: 12,
          locationSource: 'gps_consented',
          apiVersion: '4.0.0-M2FT',
          apiProtocol: 'https_rest',
          apiIntegrationStatus: 'configured',
          apiDocumentationUrl: 'https://docs.m2.example.com/tracking',
        },
      });
      const serialized = JSON.stringify(upgraded, null, 2);
      const reparsed = JSON.parse(serialized);
      assert.equal(reparsed.metadata.exportFileName, 'M2-TRACK-M2-INTELLIGENCE-AI-2.3.0.json');

      const rtResp = await fetch(`${compatBase}/apps/import-manifest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: reparsed }),
      });
      assert.equal(rtResp.status, 200);
      const rtBody = await rtResp.json();
      assert.equal(rtBody.success, true);
      assert.equal(rtBody.duplicateDetected, true);
      assert.equal(rtBody.duplicateAction, 'updated_existing');

      // Verify discovery exposes default organization name & zero secrets
      const discResp = await fetch(`${compatBase}/discovery`);
      const discBody = await discResp.json();
      assert.equal(discBody.discovery.organization, DEFAULT_ORGANIZATION_NAME);
      assert.equal(discBody.discovery.productUrl, null);
      assert.equal(detectEmbeddedSecrets(discBody).length, 0);
    } finally {
      await new Promise<void>((resolve) => compatServer.close(() => resolve()));
      if (origExists && origContent !== null) {
        fs.writeFileSync(STORE_PATH, origContent, 'utf-8');
      }
    }
  });

  console.log(`\nALL ${passed} UNIVERSAL TRACKER CONNECTOR TESTS PASSED.`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
