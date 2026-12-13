import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const {resolveUiPath, uiResponse} = require('../ui-server.js');
const {pickRelease, newer, createUpdater} = require('../updater.js');
const here = dirname(fileURLToPath(import.meta.url));

test('интерфейс отдаётся с диска, данные — с сервера', async () => {
  const ui = await mkdtemp(join(tmpdir(), 'cipherion-ui-'));
  await writeFile(join(ui, 'index.html'), '<!doctype html>');
  await writeFile(join(ui, 'app.js'), 'export{}');
  assert.equal(resolveUiPath(ui, '/'), join(ui, 'index.html'));
  assert.equal(resolveUiPath(ui, '/v/0123456789ab/app.js'), join(ui, 'app.js'));
  assert.equal(resolveUiPath(ui, '/api/me'), null);
  assert.equal(resolveUiPath(ui, '/sw.js'), null);
  assert.equal(resolveUiPath(ui, '/../secret'), null);
  assert.equal(resolveUiPath(ui, '/%2e%2e/secret'), null);
  const page = await uiResponse(ui, '/');
  assert.match(page.headers['Content-Type'], /text\/html/);
  assert.match(page.headers['Content-Security-Policy'], /script-src 'self'/);
  assert.equal(await uiResponse(ui, '/missing.js'), null);
  await rm(ui, {recursive: true, force: true});
});

test('встроенный интерфейс подключает desktop.js и не содержит сервис-воркер', async () => {
  const html = await readFile(join(here, '..', 'ui', 'index.html'), 'utf8').catch(() => null);
  if (html === null) return; // ui появляется после npm run prepare-ui
  assert.match(html, /<script src="\/desktop\.js"><\/script><\/head>/);
  await assert.rejects(readFile(join(here, '..', 'ui', 'sw.js')));
});

test('выбор релиза: только desktop-v* с установщиком, самый новый', () => {
  const list = [
    {tag_name: 'android-v1.2', assets: [{name: 'Cipherion-Android-1.2.apk'}]},
    {tag_name: 'desktop-v1.0.1', assets: [{name: 'Cipherion-Setup-1.0.1.exe', browser_download_url: 'u1', size: 5}]},
    {tag_name: 'desktop-v1.2.0', draft: true, assets: [{name: 'Cipherion-Setup-1.2.0.exe'}]},
    {tag_name: 'desktop-v1.1.0', body: 'Что нового', assets: [{name: 'Cipherion-Setup-1.1.0.exe', browser_download_url: 'u2', size: 7, digest: 'sha256:' + 'a'.repeat(64)}]}
  ];
  const r = pickRelease(list, 'win32');
  assert.equal(r.version, '1.1.0'); assert.equal(r.url, 'u2'); assert.equal(r.sha256, 'a'.repeat(64)); assert.equal(r.notes, 'Что нового');
  assert.ok(newer('1.10.0', '1.9.9')); assert.ok(!newer('1.0.0', '1.0.0')); assert.ok(newer('2', '1.9'));
});

test('обновление скачивается и сверяется по SHA-256', async () => {
  const payload = Buffer.alloc(300000, 7), sha = createHash('sha256').update(payload).digest('hex');
  let digest = 'sha256:' + sha;
  const server = createServer((req, res) => {
    if (req.url.startsWith('/releases')) { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify([{tag_name: 'desktop-v9.0.0', body: 'новое', assets: [{name: 'Cipherion-Setup-9.0.0.exe', size: payload.length, digest, browser_download_url: `http://127.0.0.1:${server.address().port}/file.exe`}]}])); }
    res.setHeader('Content-Length', payload.length); res.end(payload);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const temp = await mkdtemp(join(tmpdir(), 'cipherion-upd-'));
  const net = {fetch: (url, opts) => fetch(url.startsWith('https://api.github.com') ? `http://127.0.0.1:${server.address().port}/releases` : url, opts)};
  const states = [];
  const updater = createUpdater({net, app: {getPath: () => temp}, current: '1.0.0', platform: 'win32', onState: s => states.push(s.status)});
  assert.equal((await updater.check()).status, 'available');
  const file = await updater.download();
  assert.ok(file); assert.deepEqual(await readFile(file), payload);
  assert.equal(updater.state.status, 'ready');
  digest = 'sha256:' + 'b'.repeat(64);
  await updater.check();
  assert.equal(await updater.download(), null);
  assert.equal(updater.state.status, 'error');
  server.close(); await rm(temp, {recursive: true, force: true});
});
