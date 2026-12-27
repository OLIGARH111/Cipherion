import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { database } from '../server/db.js';

let server, base, dir;
const password = 'session-test-password-123';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const sessionId = cookie => createHash('sha256').update(cookie.split('=')[1]).digest('hex');

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cipherion-session-'));
  server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, DATA_DIR: dir, PORT: '0', HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Startup timeout')), 10_000);
    server.stdout.on('data', d => {
      const m = String(d).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) {
        clearTimeout(timer);
        resolve(m[0]);
      }
    });
    server.once('exit', code => reject(Error('Server exit ' + code)));
  });
});

after(async () => {
  server?.kill();
  if (server?.exitCode === null) await new Promise(r => server.once('exit', r));
  await rm(dir, { recursive: true, force: true });
});

async function request(path, cookie, method = 'GET', data) {
  const r = await fetch(base + '/api' + path, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}

function setSessionAge(cookie, ageMs) {
  const db = database(dir);
  try {
    db.prepare('UPDATE sessions SET created=? WHERE id=?').run(Date.now() - ageMs, sessionId(cookie));
  } finally {
    db.close();
  }
}

test('sessions cannot terminate other devices until 24 hours after sign-in', async () => {
  const first = await request('/auth', null, 'POST', { register: true, username: 'session_guard', password });
  assert.equal(first.status, 200);

  // With no other session to terminate, DELETE succeeds cleanly.
  assert.equal((await request('/sessions', first.cookie, 'DELETE', { id: 'all' })).status, 200);

  const second = await request('/auth', null, 'POST', { username: 'session_guard', password });
  assert.equal(second.status, 200);

  const list = await request('/sessions', first.cookie);
  assert.equal(list.status, 200);
  const current = list.data.find(s => s.current);
  const other = list.data.find(s => !s.current);
  assert.ok(current && other);
  assert.equal(current.terminateAfter, current.created + DAY);
  assert.equal(other.terminateAfter, undefined);

  // Both targeted and "all" termination are blocked while under 24 hours old.
  const single = await request('/sessions', first.cookie, 'DELETE', { id: other.id });
  assert.equal(single.status, 403);
  assert.match(single.data.error, /24 часа/);

  const allBlocked = await request('/sessions', first.cookie, 'DELETE', { id: 'all' });
  assert.equal(allBlocked.status, 403);
  assert.equal((await request('/me', second.cookie)).status, 200);

  // Still blocked just before the 24-hour boundary (rounds up to 1 hour remaining).
  setSessionAge(first.cookie, DAY - 60_000);
  const almostReady = await request('/sessions', first.cookie, 'DELETE', { id: other.id });
  assert.equal(almostReady.status, 403);
  assert.match(almostReady.data.error, /осталось 1 ч/);
  assert.equal((await request('/me', second.cookie)).status, 200);

  // Allowed once the current session is at least 24 hours old.
  setSessionAge(first.cookie, DAY + 1000);
  const revoked = await request('/sessions', first.cookie, 'DELETE', { id: other.id });
  assert.equal(revoked.status, 200);
  assert.equal((await request('/me', second.cookie)).status, 401);
  assert.equal((await request('/me', first.cookie)).status, 200);

  // Deleting all other sessions also succeeds for an aged session.
  const third = await request('/auth', null, 'POST', { username: 'session_guard', password });
  assert.equal(third.status, 200);
  assert.equal((await request('/sessions', first.cookie, 'DELETE', { id: 'all' })).status, 200);
  assert.equal((await request('/me', third.cookie)).status, 401);
  assert.equal((await request('/me', first.cookie)).status, 200);
});
