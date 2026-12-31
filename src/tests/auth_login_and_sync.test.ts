import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import { createAuthRouter, requireAuthenticatedUser, type AuthenticatedRequest } from '../../server/authSystem.js';

const AUTH_DIR = path.resolve(process.cwd(), 'data/auth');
const AUTH_FILES = ['users.json', 'sessions.json', 'saved_logins.json', 'reset_requests.json'];
const SYNC_DIR = path.resolve(process.cwd(), 'data/cloud_sync');

function snapshotAuthFiles(): Map<string, string | null> {
  const snap = new Map<string, string | null>();
  for (const name of AUTH_FILES) {
    const file = path.join(AUTH_DIR, name);
    snap.set(name, fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null);
  }
  return snap;
}

function restoreAuthFiles(snap: Map<string, string | null>): void {
  for (const [name, content] of snap.entries()) {
    const file = path.join(AUTH_DIR, name);
    if (content === null) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } else {
      fs.writeFileSync(file, content, 'utf-8');
    }
  }
}

function syncFileFor(email: string): string {
  const key = crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  return path.join(SYNC_DIR, `${key}.json`);
}

function buildTestSyncApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter());
  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/auth')) return next();
    return requireAuthenticatedUser(req, res, next);
  });

  app.get('/api/sync/pull', (req, res) => {
    const email = ((req.query.email as string) || '').trim().toLowerCase();
    const authUser = (req as AuthenticatedRequest).authUser;
    if (!authUser?.email || authUser.email.toLowerCase() !== email) {
      return res.status(403).json({ success: false, code: 'SYNC_EMAIL_MISMATCH' });
    }
    const file = syncFileFor(email);
    if (!fs.existsSync(file)) {
      return res.json({ success: true, exists: false, conversations: [] });
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return res.json({ success: true, exists: true, conversations: data.conversations || [] });
  });

  app.post('/api/sync/push', (req, res) => {
    const email = ((req.body?.email as string) || '').trim().toLowerCase();
    const authUser = (req as AuthenticatedRequest).authUser;
    if (!authUser?.email || authUser.email.toLowerCase() !== email) {
      return res.status(403).json({ success: false, code: 'SYNC_EMAIL_MISMATCH' });
    }
    if (!fs.existsSync(SYNC_DIR)) fs.mkdirSync(SYNC_DIR, { recursive: true });
    const file = syncFileFor(email);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ email, conversations: req.body?.conversations || [], lastSyncedAt: Date.now() }),
      'utf-8'
    );
    fs.renameSync(tmp, file);
    return res.json({ success: true });
  });

  return app;
}

async function run(): Promise<void> {
  const backup = snapshotAuthFiles();
  const suffix = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const emailA = `m2synctest_a_${suffix}@example.com`;
  const emailB = `m2synctest_b_${suffix}@example.com`;
  const userA = `m2userA_${suffix}`;
  const pwd = 'TestPassword!9';
  const createdSyncFiles = [syncFileFor(emailA), syncFileFor(emailB)];

  const server = http.createServer(buildTestSyncApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api(method: string, route: string, body?: unknown, token?: string) {
    const headers: Record<string, string> = { 'X-Requested-With': 'M2-App' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers['X-M2-User-Token'] = token;
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  }

  try {
    // 1. Signup User A
    const signupA = await api('POST', '/api/auth/signup', {
      username: userA,
      email: emailA,
      password: pwd,
      confirmPassword: pwd,
      rememberMe: true,
    });
    assert.equal(signupA.status, 201);
    const tokenA = signupA.json.token as string;
    assert.ok(tokenA);

    // 2. Duplicate email signup returns 409 EMAIL_EXISTS
    const dupA = await api('POST', '/api/auth/signup', {
      username: `${userA}_dup`,
      email: emailA.toUpperCase(),
      password: pwd,
      confirmPassword: pwd,
    });
    assert.equal(dupA.status, 409);
    assert.equal(dupA.json.code, 'EMAIL_EXISTS');

    // 3. Login from fresh device with email (mixed case), username (lowercase), and email prefix
    const loginEmail = await api('POST', '/api/auth/login', {
      username: emailA.toUpperCase(),
      password: pwd,
    });
    assert.equal(loginEmail.status, 200);
    assert.equal(loginEmail.json.user.email, emailA);

    const loginUser = await api('POST', '/api/auth/login', {
      username: userA.toLowerCase(),
      password: pwd,
    });
    assert.equal(loginUser.status, 200);
    assert.equal(loginUser.json.user.id, signupA.json.user.id);

    const loginPrefix = await api('POST', '/api/auth/login', {
      username: emailA.split('@')[0],
      password: pwd,
    });
    assert.equal(loginPrefix.status, 200);
    assert.equal(loginPrefix.json.user.id, signupA.json.user.id);

    // 4. Wrong password on existing account is strictly rejected
    const wrongPwd = await api('POST', '/api/auth/login', {
      username: emailA,
      password: 'WrongPassword!',
    });
    assert.equal(wrongPwd.status, 401);
    assert.equal(wrongPwd.json.code, 'INVALID_CREDENTIALS');

    // 5. Non-existent account returns ACCOUNT_NOT_FOUND
    const missing = await api('POST', '/api/auth/login', {
      username: `nobody_${suffix}@example.com`,
      password: pwd,
    });
    assert.equal(missing.status, 401);
    assert.equal(missing.json.code, 'ACCOUNT_NOT_FOUND');

    // 6. Firebase session endpoint rejects missing or forged tokens
    const emptyFb = await api('POST', '/api/auth/firebase-session', {});
    assert.equal(emptyFb.status, 400);
    const forgedFb = await api('POST', '/api/auth/firebase-session', { idToken: 'fake.jwt.token' });
    assert.equal(forgedFb.status, 401);

    // 7. Cross-device sync isolation & pull/push
    const pushA = await api(
      'POST',
      '/api/sync/push',
      { email: emailA, conversations: [{ id: 'c1', title: 'Device A Chat', messages: [{ id: 'm1', content: 'Hello from A' }] }] },
      tokenA
    );
    assert.equal(pushA.status, 200);

    const signupB = await api('POST', '/api/auth/signup', {
      email: emailB,
      password: pwd,
      confirmPassword: pwd,
    });
    assert.equal(signupB.status, 201);
    const tokenB = signupB.json.token as string;

    // User B cannot read User A's sync data
    const crossRead = await api('GET', `/api/sync/pull?email=${encodeURIComponent(emailA)}`, undefined, tokenB);
    assert.equal(crossRead.status, 403);
    assert.equal(crossRead.json.code, 'SYNC_EMAIL_MISMATCH');

    // Device 2 logged into User A pulls User A's chat cleanly
    const pullDevice2 = await api(
      'GET',
      `/api/sync/pull?email=${encodeURIComponent(emailA)}`,
      undefined,
      loginEmail.json.token as string
    );
    assert.equal(pullDevice2.status, 200);
    assert.equal(pullDevice2.json.conversations.length, 1);
    assert.equal(pullDevice2.json.conversations[0].title, 'Device A Chat');

    console.log('auth_login_and_sync.test.ts PASSED all 7 test groups');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    restoreAuthFiles(backup);
    for (const f of createdSyncFiles) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  }
}

void run();
