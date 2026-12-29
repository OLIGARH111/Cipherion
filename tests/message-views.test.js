import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {migrate, schemaVersion} from '../server/migrations.js';
import {formatViews} from '../public/message-views.js';

let server, base, dir;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cipherion-views-'));
  server = spawn(process.execPath, ['server/index.js'], {env: {...process.env, DATA_DIR: dir, PORT: '0', HOST: '127.0.0.1'}, stdio: ['ignore', 'pipe', 'pipe']});
  base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timed out')), 10000);
    server.stdout.on('data', chunk => {
      const match = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once('exit', code => reject(new Error('Server exit ' + code)));
  });
});
after(async () => {
  server?.kill();
  await new Promise(resolve => server?.exitCode !== null ? resolve() : server.once('exit', resolve));
  await rm(dir, {recursive: true, force: true});
});

async function request(path, cookie, method = 'GET', data) {
  const response = await fetch(base + '/api' + path, {method, headers: {...(cookie ? {Cookie: cookie} : {}), ...(data !== undefined ? {'Content-Type': 'application/json'} : {})}, body: data === undefined ? undefined : JSON.stringify(data)});
  return {status: response.status, data: await response.json().catch(() => null), cookie: response.headers.get('set-cookie')?.split(';')[0]};
}
const account = async username => {
  const r = await request('/auth', null, 'POST', {register: true, username, name: username, password: 'test-password-12345'});
  return {id: r.data.user.id, cookie: r.cookie};
};

test('view counts format like a compact messenger counter', () => {
  assert.equal(formatViews(0), '0');
  assert.equal(formatViews(12), '12');
  assert.equal(formatViews(1200), '1.2K');
  assert.equal(formatViews(15000), '15K');
});

test('schema 3 adds unique message views without dropping existing rows', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY);
    CREATE TABLE messages(id TEXT PRIMARY KEY);
    CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES(1,'release-foundation',1);
    INSERT INTO schema_migrations VALUES(2,'usernames-and-pinned-channel',2);
    INSERT INTO users VALUES('u1');
    INSERT INTO messages VALUES('m1');`);
  migrate(db);
  assert.equal(schemaVersion, 4);
  assert.equal(db.prepare('SELECT MAX(version) v FROM schema_migrations').get().v, 4);
  assert.equal(db.prepare("SELECT name FROM schema_migrations WHERE version=3").get().name, 'message-views');
  db.prepare('INSERT INTO message_views VALUES(?,?,?)').run('m1', 'u1', 10);
  db.prepare('INSERT OR IGNORE INTO message_views VALUES(?,?,?)').run('m1', 'u1', 11);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM message_views').get().n, 1);
  migrate(db);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM message_views').get().n, 1);
  db.close();
});

test('unique views are counted in channels, groups and private chats, and outsiders cannot read or record them', async () => {
  const owner = await account('views_owner');
  const member = await account('views_member');
  const stranger = await account('views_stranger');

  const channel = (await request('/chats', owner.cookie, 'POST', {kind: 'channel', title: 'Новости', users: [member.id]})).data;
  const group = (await request('/chats', owner.cookie, 'POST', {kind: 'group', title: 'Команда', users: [member.id]})).data;
  const direct = (await request('/chats', owner.cookie, 'POST', {users: [member.id]})).data;

  const post = (await request(`/chats/${channel.id}/messages`, owner.cookie, 'POST', {body: 'Пост канала'})).data;
  const groupMsg = (await request(`/chats/${group.id}/messages`, owner.cookie, 'POST', {body: 'Сообщение группы'})).data;
  const directMsg = (await request(`/chats/${direct.id}/messages`, owner.cookie, 'POST', {body: 'Личное сообщение'})).data;

  for (const [chat, message] of [[channel, post], [group, groupMsg], [direct, directMsg]]) {
    const listed = (await request(`/chats/${chat.id}/messages`, owner.cookie)).data.find(m => m.id === message.id);
    assert.equal(listed.views, 0);
    assert.equal(listed.viewers, undefined);
    assert.equal((await request(`/chats/${chat.id}/views`, stranger.cookie, 'POST', {messages: [message.id]})).status, 403);
    assert.equal((await request(`/chats/${chat.id}/messages`, stranger.cookie)).status, 403);

    const first = await request(`/chats/${chat.id}/views`, owner.cookie, 'POST', {messages: [message.id]});
    assert.equal(first.status, 200);
    assert.equal(first.data.views[0].views, 1);
    assert.equal(first.data.viewers, undefined);

    const again = await request(`/chats/${chat.id}/views`, owner.cookie, 'POST', {messages: [message.id, message.id]});
    assert.equal(again.data.views[0].views, 1);

    const second = await request(`/chats/${chat.id}/views`, member.cookie, 'POST', {messages: [message.id]});
    assert.equal(second.data.views[0].views, 2);

    const seen = (await request(`/messages/${message.id}`, member.cookie)).data;
    assert.equal(seen.views, 2);
    assert.equal(seen.viewers, undefined);
  }

  const batched = await request(`/chats/${group.id}/messages`, member.cookie, 'POST', {body: 'Ещё одно'});
  const extra = (await request(`/chats/${group.id}/messages`, owner.cookie, 'POST', {body: 'И ещё'})).data;
  const batch = await request(`/chats/${group.id}/views`, member.cookie, 'POST', {messages: [batched.data.id, extra.id, 'missing-id']});
  assert.equal(batch.status, 200);
  assert.equal(batch.data.views.length, 2);
  assert.ok(batch.data.views.every(row => row.views === 1));
});

test('a live views event reaches the other member of a private chat', async () => {
  const a = await account('views_live_a'), b = await account('views_live_b');
  const chat = (await request('/chats', a.cookie, 'POST', {users: [b.id]})).data;
  const message = (await request(`/chats/${chat.id}/messages`, a.cookie, 'POST', {body: 'смотри'})).data;
  const streamController = new AbortController();
  const stream = await fetch(base + '/api/events', {headers: {Cookie: a.cookie}, signal: streamController.signal});
  const reader = stream.body.getReader();
  await reader.read();
  assert.equal((await request(`/chats/${chat.id}/views`, b.cookie, 'POST', {messages: [message.id]})).status, 200);
  let events = '';
  for (let n = 0; n < 12 && !events.includes('event: views'); n++) events += new TextDecoder().decode((await reader.read()).value);
  streamController.abort();
  assert.match(events, /event: views/);
  assert.match(events, new RegExp(message.id));
});
