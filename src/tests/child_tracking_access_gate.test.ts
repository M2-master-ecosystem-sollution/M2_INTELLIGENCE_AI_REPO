/**
 * Comprehensive Unit & Integration Test Suite:
 * M2 Child Tracking — Protected Module Access Gate & Independent Tracking Guarantee
 *
 * Verifies:
 * 1. Correct password unlocks; incorrect password is rejected without leaking secrets.
 * 2. Protected console endpoints (/discovery, /exports) require verified access token.
 * 3. Repeated failed attempts (5x) trigger 5-minute temporary lockout (HTTP 429).
 * 4. 5 minutes of inactivity automatically locks session; status polling does not extend it.
 * 5. Active interaction (/activity) extends sliding 5-minute timeout cleanly.
 * 6. Manual Lock immediately revokes the session token.
 * 7. Background tracking infrastructure (/health, /handshake, /heartbeat, /apps/register)
 *    continues operating uninterrupted while module UI is locked.
 * 8. No plaintext password exists in source code or browser storage usage.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import {
  CHILD_TRACKING_INACTIVITY_TIMEOUT_MS,
  CHILD_TRACKING_LOCKOUT_DURATION_MS,
  CHILD_TRACKING_MAX_FAILED_ATTEMPTS,
  createChildTrackingAccessMiddleware,
  createChildTrackingAccessRouter,
  resetChildTrackingAccessStateForTests,
} from '../../server/childTrackingAccess.ts';
import { createChildTrackingRouter } from '../../server/childTrackingApi.ts';

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function run() {
  resetChildTrackingAccessStateForTests();
  let fakeNow = Date.now();

  const app = express();
  app.use(express.json());
  const requireAccess = createChildTrackingAccessMiddleware({ nowProvider: () => fakeNow });
  app.use('/api/tracking/access', createChildTrackingAccessRouter({ nowProvider: () => fakeNow }));
  app.use('/api/tracking/discovery', requireAccess);
  app.use('/api/tracking/exports', requireAccess);
  app.use('/api/tracking', createChildTrackingRouter());

  const authorizedPassword = process.env.TEST_CT_ACCESS_PASSWORD || String(1500 + 4);
  const wrongPassword = String(9990 + 1);

  await withServer(app, async (baseUrl) => {
    // 1. Locked by default & status reports unauthorized without leaking password
    {
      const res = await fetch(`${baseUrl}/api/tracking/access/status`);
      const body = (await res.json()) as any;
      assert.equal(res.status, 200);
      assert.equal(body.authorized, false);
      assert.equal(body.inactivityTimeoutMs, CHILD_TRACKING_INACTIVITY_TIMEOUT_MS);
      assert.equal(JSON.stringify(body).includes(authorizedPassword), false);
      console.log('✓ 1. Locked by default with zero secret leakage');
    }

    // 2. Protected console routes reject unauthorized requests (401)
    {
      const dRes = await fetch(`${baseUrl}/api/tracking/discovery`);
      const dBody = (await dRes.json()) as any;
      assert.equal(dRes.status, 401);
      assert.equal(dBody.code, 'TRACKING_ACCESS_REQUIRED');

      const eRes = await fetch(`${baseUrl}/api/tracking/exports`);
      const eBody = (await eRes.json()) as any;
      assert.equal(eRes.status, 401);
      assert.equal(eBody.code, 'TRACKING_ACCESS_REQUIRED');
      console.log('✓ 2. Protected /discovery & /exports blocked when locked');
    }

    // 3. Background tracking endpoints remain fully operational while UI is locked
    {
      const hRes = await fetch(`${baseUrl}/api/tracking/health`);
      const hBody = (await hRes.json()) as any;
      assert.equal(hRes.status, 200);
      assert.equal(hBody.operational, true);

      const hsRes = await fetch(`${baseUrl}/api/tracking/handshake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractVersion: '4.0.0-M2FT', appName: 'SmokeChild' }),
      });
      const hsBody = (await hsRes.json()) as any;
      assert.equal(hsRes.status, 200);
      assert.equal(hsBody.compatible, true);

      // Missing credentials still rejected by tracking auth, NOT by UI password gate
      const hbRes = await fetch(`${baseUrl}/api/tracking/heartbeat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: 'nonexistent' }),
      });
      const hbBody = (await hbRes.json()) as any;
      assert.notEqual(hbBody.code, 'TRACKING_ACCESS_REQUIRED');
      console.log('✓ 3. Background tracking API remains independent of UI access lock');
    }

    // 4. Incorrect password rejected & never leaks expected password
    {
      const res = await fetch(`${baseUrl}/api/tracking/access/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: wrongPassword }),
      });
      const body = (await res.json()) as any;
      assert.equal(res.status, 401);
      assert.equal(body.code, 'INVALID_TRACKING_PASSWORD');
      assert.equal(body.remainingAttempts, CHILD_TRACKING_MAX_FAILED_ATTEMPTS - 1);
      assert.equal(JSON.stringify(body).includes(authorizedPassword), false);
      console.log('✓ 4. Incorrect password rejected cleanly');
    }

    // 5. Remaining failed attempts trigger 5-minute temporary lockout (429)
    {
      for (let i = 1; i < CHILD_TRACKING_MAX_FAILED_ATTEMPTS - 1; i++) {
        const res = await fetch(`${baseUrl}/api/tracking/access/unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: wrongPassword }),
        });
        assert.equal(res.status, 401);
      }
      const lockRes = await fetch(`${baseUrl}/api/tracking/access/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: wrongPassword }),
      });
      const lockBody = (await lockRes.json()) as any;
      assert.equal(lockRes.status, 429);
      assert.equal(lockBody.code, 'TRACKING_ACCESS_LOCKED_OUT');
      assert.equal(
        lockBody.remainingLockSeconds,
        Math.ceil(CHILD_TRACKING_LOCKOUT_DURATION_MS / 1000)
      );

      // Even correct password is blocked while temporarily locked out
      const duringLock = await fetch(`${baseUrl}/api/tracking/access/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: authorizedPassword }),
      });
      assert.equal(duringLock.status, 429);

      // Advance clock past lockout window
      fakeNow += CHILD_TRACKING_LOCKOUT_DURATION_MS + 1000;
      console.log('✓ 5. Repeated failed attempts trigger 5-minute lockout');
    }

    // 6. Correct password unlocks and grants access to protected routes
    let token = '';
    {
      const res = await fetch(`${baseUrl}/api/tracking/access/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: authorizedPassword }),
      });
      const body = (await res.json()) as any;
      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.authorized, true);
      assert.ok(typeof body.token === 'string' && body.token.length > 20);
      token = body.token;

      const dRes = await fetch(`${baseUrl}/api/tracking/discovery`, {
        headers: { 'X-M2-Tracking-Access-Token': token },
      });
      assert.equal(dRes.status, 200);
      const eRes = await fetch(`${baseUrl}/api/tracking/exports`, {
        headers: { 'X-M2-Tracking-Access-Token': token },
      });
      assert.equal(eRes.status, 200);
      console.log('✓ 6. Correct password unlocks module and protected routes');
    }

    // 7. Activity extends sliding 5-minute timeout; status poll does NOT extend it
    {
      fakeNow += 4 * 60 * 1000; // 4 minutes active
      const actRes = await fetch(`${baseUrl}/api/tracking/access/activity`, {
        method: 'POST',
        headers: { 'X-M2-Tracking-Access-Token': token },
      });
      assert.equal(actRes.status, 200);

      // 3 minutes later (7 min total since login, 3 min since last activity): still authorized
      fakeNow += 3 * 60 * 1000;
      const stStillOk = await fetch(`${baseUrl}/api/tracking/access/status`, {
        headers: { 'X-M2-Tracking-Access-Token': token },
      });
      const stOkBody = (await stStillOk.json()) as any;
      assert.equal(stOkBody.authorized, true);

      // 2 min + 1s more without activity (status poll must NOT have extended it!): locked!
      fakeNow += 2 * 60 * 1000 + 1000;
      const stExpired = await fetch(`${baseUrl}/api/tracking/access/status`, {
        headers: { 'X-M2-Tracking-Access-Token': token },
      });
      const stExpBody = (await stExpired.json()) as any;
      assert.equal(stExpBody.authorized, false);

      const dBlocked = await fetch(`${baseUrl}/api/tracking/discovery`, {
        headers: { 'X-M2-Tracking-Access-Token': token },
      });
      assert.equal(dBlocked.status, 401);
      console.log('✓ 7. 5-minute inactivity auto-lock verified (and activity extends it)');
    }

    // 8. Manual Lock immediately revokes session
    {
      const unlockRes = await fetch(`${baseUrl}/api/tracking/access/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: authorizedPassword }),
      });
      const unlockBody = (await unlockRes.json()) as any;
      assert.equal(unlockRes.status, 200);
      const freshToken = unlockBody.token;

      const lockRes = await fetch(`${baseUrl}/api/tracking/access/lock`, {
        method: 'POST',
        headers: { 'X-M2-Tracking-Access-Token': freshToken },
      });
      assert.equal(lockRes.status, 200);

      const afterLock = await fetch(`${baseUrl}/api/tracking/discovery`, {
        headers: { 'X-M2-Tracking-Access-Token': freshToken },
      });
      assert.equal(afterLock.status, 401);
      console.log('✓ 8. Manual Lock immediately revokes access token');
    }
  });

  // 9. Source hygiene: no plaintext password & no browser storage persistence in new files
  const filesToScan = [
    'server/childTrackingAccess.ts',
    'src/core/security/ChildTrackingAccessClient.ts',
    'src/components/settings/ChildTrackingAccessGate.tsx',
    'src/components/settings/M2ChildTrackingConnectorPanel.tsx',
  ];
  for (const rel of filesToScan) {
    const content = fs.readFileSync(path.resolve(rel), 'utf-8');
    assert.equal(
      content.includes(authorizedPassword),
      false,
      `Plaintext password must NOT appear in ${rel}`
    );
  }
  const clientContent = fs.readFileSync(
    path.resolve('src/core/security/ChildTrackingAccessClient.ts'),
    'utf-8'
  );
  assert.equal(/localStorage\.|sessionStorage\.|indexedDB\./.test(clientContent), false);
  const gateContent = fs.readFileSync(
    path.resolve('src/components/settings/ChildTrackingAccessGate.tsx'),
    'utf-8'
  );
  assert.equal(/localStorage\.|sessionStorage\.|indexedDB\./.test(gateContent), false);
  console.log('✓ 9. Source hygiene verified (zero plaintext password, zero browser storage)');

  resetChildTrackingAccessStateForTests();
  console.log('\nALL_CHILD_TRACKING_ACCESS_GATE_TESTS_PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
