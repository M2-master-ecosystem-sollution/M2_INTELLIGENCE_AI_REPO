/**
 * Unit & Integration Verification Suite:
 * M2 Invisible Offline-First Engine — Background-Only Integration
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  OfflinePersistenceEngine,
  computeBackoffDelayMs,
  resolveVersionConflict,
  sanitizeOfflineErrorMessage,
  stripSensitiveFields,
  type StorageLike,
} from '../core/sync/OfflinePersistenceEngine.ts';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

async function run() {
  let fakeNow = Date.now();
  const storage = new MemoryStorage();
  const makeEngine = () =>
    new OfflinePersistenceEngine({
      storage,
      disableIndexedDB: true,
      nowProvider: () => fakeNow,
    });

  // 1. Local records persistence & TTL cache pruning (durable records preserved)
  {
    const engine = makeEngine();
    await engine.putRecord('user_a@example.com', 'durable_doc', { title: 'Keep me' });
    await engine.putRecord('user_a@example.com', 'temp_cache', { hit: 1 }, { ttlMs: 5000 });

    assert.deepEqual(await engine.getRecord('user_a@example.com', 'durable_doc'), { title: 'Keep me' });
    assert.deepEqual(await engine.getRecord('user_a@example.com', 'temp_cache'), { hit: 1 });

    fakeNow += 6000;
    const pruned = await engine.pruneExpiredCache('user_a@example.com');
    assert.equal(pruned, 1);
    assert.equal(await engine.getRecord('user_a@example.com', 'temp_cache'), null);
    assert.deepEqual(await engine.getRecord('user_a@example.com', 'durable_doc'), { title: 'Keep me' });
    console.log('✓ 1. Local persistence and safe TTL cache pruning verified');
  }

  // 2. Strict account/tenant namespace isolation
  {
    const engine = makeEngine();
    await engine.putRecord('alice@example.com', 'secret_note', { text: 'Alice only' });
    engine.saveDraftSync('alice@example.com', 'chat_input:c1', 'Draft for Alice');
    await engine.enqueueOperation({
      namespace: 'alice@example.com',
      opType: 'conversations_push',
      entityId: 'all',
      payload: { count: 2 },
    });

    assert.equal(await engine.getRecord('bob@example.com', 'secret_note'), null);
    assert.equal(await engine.getDraft('bob@example.com', 'chat_input:c1'), '');
    assert.equal((await engine.getPendingOperations('bob@example.com')).length, 0);
    console.log('✓ 2. Account/tenant namespace isolation enforced');
  }

  // 3. Draft preservation across app restart & cleanup on empty send
  {
    const engine1 = makeEngine();
    engine1.saveDraftSync('alice@example.com', 'chat_input:c2', 'Unsent offline message');

    // Simulate complete restart with fresh engine instance over same persistent storage
    const engine2 = makeEngine();
    assert.equal(engine2.getDraftSync('alice@example.com', 'chat_input:c2'), 'Unsent offline message');
    assert.equal(await engine2.getDraft('alice@example.com', 'chat_input:c2'), 'Unsent offline message');

    engine2.saveDraftSync('alice@example.com', 'chat_input:c2', '');
    assert.equal(await makeEngine().getDraft('alice@example.com', 'chat_input:c2'), '');
    console.log('✓ 3. Draft preservation across restarts and clear-on-send verified');
  }

  // 4. Durable pending queue survival across restart + coalescing (no duplicate submissions)
  {
    const engine1 = makeEngine();
    const op1 = await engine1.enqueueOperation({
      namespace: 'sync_user@example.com',
      opType: 'conversations_push',
      entityId: 'all_conversations',
      payload: { version: 1 },
    });
    const op2 = await engine1.enqueueOperation({
      namespace: 'sync_user@example.com',
      opType: 'conversations_push',
      entityId: 'all_conversations',
      payload: { version: 2 },
    });
    assert.equal(op1.id, op2.id, 'Repeated mutations to same entity must coalesce');
    assert.notEqual(op1.idempotencyKey, op2.idempotencyKey, 'Newer coalesced payload gets fresh idempotency key');

    // Explicit idempotency key deduplication
    const dupA = await engine1.enqueueOperation({
      namespace: 'sync_user@example.com',
      opType: 'note_create',
      entityId: 'n1',
      idempotencyKey: 'fixed_key_001',
      coalesce: false,
      payload: { text: 'once' },
    });
    const dupB = await engine1.enqueueOperation({
      namespace: 'sync_user@example.com',
      opType: 'note_create',
      entityId: 'n1',
      idempotencyKey: 'fixed_key_001',
      coalesce: false,
      payload: { text: 'once' },
    });
    assert.equal(dupA.id, dupB.id);

    // Restart engine: pending queue must survive intact
    const engine2 = makeEngine();
    const pending = await engine2.getPendingOperations('sync_user@example.com');
    assert.equal(pending.length, 2);
    const convOp = pending.find((o) => o.opType === 'conversations_push');
    assert.deepEqual(convOp?.payload, { version: 2 });
    console.log('✓ 4. Pending queue persistence, coalescing & duplicate prevention verified');
  }

  // 5. Interrupted in_flight recovery + retry backoff + auth pause/resume + ACK-gated removal
  {
    const engine1 = makeEngine();
    const [op] = await engine1.getPendingOperations('sync_user@example.com');
    await engine1.markOperationInFlight(op.id);

    // Simulate crash/reload before ACK
    const engine2 = makeEngine();
    const recovered = await engine2.recoverInterruptedOperations('sync_user@example.com');
    assert.equal(recovered, 1);

    // Transient failure schedules exponential backoff and KEEPS record queued
    const retried = await engine2.markOperationRetry(op.id, new Error('Network unreachable'));
    assert.equal(retried?.status, 'pending');
    assert.equal(retried?.attempts, 1);
    assert.ok((retried?.nextRetryAt ?? 0) > fakeNow);
    const dueNow = await engine2.getPendingOperations('sync_user@example.com', { dueOnly: true });
    assert.equal(dueNow.some((o) => o.id === op.id), false);

    // Auth failure (401/403) pauses without bypassing authorization
    const paused = await engine2.markOperationRetry(op.id, 'HTTP 401', { authRequired: true });
    assert.equal(paused?.status, 'paused_auth');
    assert.equal(
      (await engine2.getPendingOperations('sync_user@example.com')).some((o) => o.id === op.id),
      false
    );
    assert.equal(await engine2.resumeAuthPausedOperations('sync_user@example.com'), 1);

    // Only explicit server ACK removes the operation
    await engine2.acknowledgeOperation(op.id);
    const afterAck = await engine2.getPendingOperations('sync_user@example.com', {
      includeAuthPaused: true,
    });
    assert.equal(afterAck.some((o) => o.id === op.id), false);

    // Verify backoff grows exponentially and stays capped
    assert.ok(computeBackoffDelayMs(3) > computeBackoffDelayMs(0));
    assert.ok(computeBackoffDelayMs(20) <= 5 * 60 * 1000 * 1.2);
    console.log('✓ 5. Interrupted recovery, backoff retry, auth pause & ACK-gated deletion verified');
  }

  // 6. Conflict detection & safe non-destructive merge
  {
    const newerLocal = resolveVersionConflict(
      { value: { title: 'Updated offline' }, updatedAt: 200 },
      { value: { title: 'Old server' }, updatedAt: 100 }
    );
    assert.equal(newerLocal.hasConflict, true);
    assert.equal(newerLocal.resolution, 'local');
    assert.equal(newerLocal.value.title, 'Updated offline');

    const merged = resolveVersionConflict(
      { value: ['m1', 'm2'], updatedAt: 150 },
      { value: ['m1', 'm3'], updatedAt: 200 },
      (l, r) => Array.from(new Set([...l, ...r]))
    );
    assert.equal(merged.resolution, 'merged');
    assert.deepEqual(merged.value, ['m1', 'm2', 'm3']);
    console.log('✓ 6. Conflict detection and safe merge helper verified');
  }

  // 7. Secret/credential scrubbing & error sanitization
  {
    const scrubbed = stripSensitiveFields({
      title: 'Safe',
      password: 'should-be-removed',
      accessToken: 'tok_secret',
      nested: {
        apiKey: 'key_secret',
        keep: true,
      },
    }) as Record<string, any>;
    assert.equal(scrubbed.title, 'Safe');
    assert.equal('password' in scrubbed, false);
    assert.equal('accessToken' in scrubbed, false);
    assert.equal('apiKey' in scrubbed.nested, false);
    assert.equal(scrubbed.nested.keep, true);

    const sanitizedErr = sanitizeOfflineErrorMessage(
      'Failed Bearer eyJhbGciOiJIUzI1NiJ9.abc.xyz for alice@example.com?token=12345'
    );
    assert.equal(sanitizedErr.includes('eyJhbGci'), false);
    assert.equal(sanitizedErr.includes('alice@example.com'), false);
    assert.equal(sanitizedErr.includes('12345'), false);
    console.log('✓ 7. Credential scrubbing & error sanitization verified');
  }

  // 8. Zero UI exposure & battery-friendly sync hygiene
  {
    const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
    assert.equal(appTsx.includes('<OfflineIndicator'), false, 'Visible OfflineIndicator must not be mounted in App.tsx');
    assert.equal(appTsx.includes('OfflineIndicator'), false);

    const syncSrc = fs.readFileSync(path.resolve('src/core/sync/CloudSyncManager.ts'), 'utf-8');
    assert.equal(syncSrc.includes('}, 15000)'), false, 'Aggressive 15s polling must be replaced');
    assert.equal(/console\.log\(.*email/i.test(syncSrc), false, 'No email addresses in console.log');
    console.log('✓ 8. Zero UI exposure & lightweight sync hygiene verified');
  }

  console.log('\nALL_OFFLINE_FIRST_ENGINE_TESTS_PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
