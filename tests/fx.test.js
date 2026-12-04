import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { validWallpaper, validateWallpaperSettings } from '../server/wallpapers.js';
import { messageFingerprint } from '../server/release.js';

test('live wallpapers: only known presets are stored', () => {
  assert.ok(validWallpaper({ kind: 'live', id: 'aurora' }));
  assert.ok(validWallpaper({ kind: 'live', id: 'theme', dim: .2 }));
  assert.ok(!validWallpaper({ kind: 'live', id: 'nope' }));
  assert.ok(!validWallpaper({ kind: 'live', id: 'lava', colors: ['url(javascript:1)'] }), 'colours of a live wallpaper come from the client, never from settings');
  assert.equal(validateWallpaperSettings({ chatWallpapers: { c1: { kind: 'live', id: 'neon' } } }), null);
});

test('a send effect changes the fingerprint of a retried message', () => {
  assert.notEqual(messageFingerprint('c', { body: 'hi' }), messageFingerprint('c', { body: 'hi', effect: 'confetti' }));
  assert.equal(messageFingerprint('c', { body: 'hi' }), messageFingerprint('c', { body: 'hi', effect: undefined }));
});

test('client: live wallpaper layer, effect bookkeeping and the gradient switch', async () => {
  const dom = new JSDOM('<section class="conversation"></section>', { url: 'https://cipherion.example' });
  for (const key of ['window', 'document', 'localStorage', 'navigator']) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  try {
    const { wallpaperCSS, resolveWallpaper, syncBackdrop, LIVE_WALLPAPERS } = await import('../public/wallpapers.js');
    assert.equal(LIVE_WALLPAPERS.length, 6);
    assert.equal(resolveWallpaper({ kind: 'live', id: 'ocean' }).kind, 'live');
    assert.match(wallpaperCSS({ kind: 'live', id: 'ocean' }), /linear-gradient\(160deg,#021526,#03346e\)/);
    const el = document.querySelector('.conversation');
    const layer = syncBackdrop(el, { kind: 'live', id: 'lava', dim: .3 });
    assert.ok(layer.classList.contains('live'));
    assert.equal(layer.style.getPropertyValue('--lw2'), '#ff5f2e');
    assert.equal(layer.style.getPropertyValue('--fx-dim'), '0.3');
    // A still wallpaper needs no layer unless parallax is on.
    assert.equal(syncBackdrop(el, { kind: 'preset', id: 'aurora' }), null);
    assert.equal(el.querySelector('.fx-backdrop'), null);
    document.body.classList.add('fx-parallax');
    assert.ok(syncBackdrop(el, { kind: 'preset', id: 'aurora' }));

    const { markPlayed, wasPlayed, effectIds, playEffect } = await import('../public/fx-effects.js');
    assert.deepEqual(effectIds, ['confetti', 'hearts', 'fire', 'fireworks']);
    assert.equal(wasPlayed({ id: 'm1', clientMessageId: 'local-1' }), false);
    markPlayed('m1');
    assert.equal(wasPlayed({ id: 'm1' }), true);
    assert.equal(wasPlayed({ id: 'm2', clientMessageId: 'local-2' }), false);
    assert.equal(playEffect('unknown'), false);

    const { applyDepthSettings } = await import('../public/fx-depth.js');
    applyDepthSettings({ bubbleGradient: true, parallax: false });
    assert.ok(document.body.classList.contains('fx-gradient'));
    assert.ok(!document.body.classList.contains('fx-parallax'));
  } finally { dom.window.close(); }
});

let server, base, dir;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cipherion-fx-'));
  server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, DATA_DIR: dir, PORT: '0', HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  base = await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error('Server startup timed out')), 10000); server.stdout.on('data', chunk => { const match = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/); if (match) { clearTimeout(timeout); resolve(match[0]); } }); server.once('exit', code => reject(new Error('Server exit ' + code))); });
});
after(async () => { server?.kill(); await new Promise(resolve => server?.exitCode !== null ? resolve() : server.once('exit', resolve)); await rm(dir, { recursive: true, force: true }); });
async function request(path, cookie, method = 'GET', data) { const response = await fetch(base + '/api' + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) }); return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] }; }
const account = username => request('/auth', null, 'POST', { register: true, username, name: username, password: 'test-password-12345' });

test('send effects travel with the message to the recipient', async () => {
  const a = await account('fxalice'), b = await account('fxbob');
  const direct = (await request('/chats', a.cookie, 'POST', { kind: 'direct', users: [b.data.user.id] })).data;
  const sent = await request(`/chats/${direct.id}/messages`, a.cookie, 'POST', { body: 'С днём рождения!', effect: 'fireworks' });
  assert.equal(sent.status, 201); assert.equal(sent.data.effect, 'fireworks');
  const seen = (await request(`/chats/${direct.id}/messages`, b.cookie)).data.find(m => m.id === sent.data.id);
  assert.equal(seen.effect, 'fireworks');
  assert.equal((await request(`/chats/${direct.id}/messages`, a.cookie, 'POST', { body: 'x', effect: 'explode' })).status, 400);
  const plain = await request(`/chats/${direct.id}/messages`, a.cookie, 'POST', { body: 'без эффекта' });
  assert.equal(plain.data.effect, null);
  // Live wallpapers are accepted in settings.
  const settings = (await request('/me', a.cookie)).data.settings;
  assert.equal((await request('/me', a.cookie, 'PATCH', { settings: { ...settings, wallpaper: { kind: 'live', id: 'aurora' } } })).status, 200);
  assert.equal((await request('/me', a.cookie, 'PATCH', { settings: { ...settings, wallpaper: { kind: 'live', id: 'evil' } } })).status, 400);
});
