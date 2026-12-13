// Обновления прямо в приложении — так же, как в Android-версии: новые версии публикуются
// релизами GitHub с тегом desktop-v<версия> и установщиком Cipherion-Setup-<версия>.exe.
// Приложение само находит релиз, показывает, что нового, скачивает установщик (с проверкой SHA-256,
// когда GitHub её сообщает) и ставит обновление поверх, после чего запускается снова.
const {createHash} = require('node:crypto');
const {createWriteStream} = require('node:fs');
const {mkdir, rm, rename} = require('node:fs/promises');
const {join} = require('node:path');

const REPO = 'OLIGARH111/Cipherion';
const RELEASES = `https://api.github.com/repos/${REPO}/releases?per_page=30`;
const TAG = /^desktop-v(\d+(?:\.\d+){0,2})$/;

function parts(v) { return String(v).split('.').map(n => parseInt(n, 10) || 0).concat([0, 0, 0]).slice(0, 3); }
function newer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
// Самый новый подходящий релиз для Windows из ответа GitHub, или null.
function pickRelease(list, platform = 'win32') {
  let best = null;
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || r.draft || r.prerelease) continue;
    const m = TAG.exec(r.tag_name || ''); if (!m) continue;
    const asset = (r.assets || []).find(a => platform === 'win32' ? /\.exe$/i.test(a.name) : false);
    if (!asset) continue;
    const release = {
      version: m[1], notes: String(r.body || '').trim(), name: r.name || `Cipherion ${m[1]}`,
      url: asset.browser_download_url, size: asset.size || 0, file: asset.name,
      sha256: /^sha256:([a-f0-9]{64})$/i.exec(asset.digest || '')?.[1]?.toLowerCase() || null
    };
    if (!best || newer(release.version, best.version)) best = release;
  }
  return best;
}

function createUpdater({net, app, current, onState, platform = process.platform}) {
  let state = {status: 'idle'}, available = null, downloading = null;
  const set = next => { state = next; onState?.(state); };
  async function check({manual = false} = {}) {
    if (downloading) return state;
    if (!manual && state.status === 'checking') return state;
    set({status: 'checking', manual});
    try {
      const res = await net.fetch(RELEASES, {headers: {Accept: 'application/vnd.github+json', 'User-Agent': 'Cipherion-Desktop'}});
      if (!res.ok) throw new Error('GitHub ответил ' + res.status);
      const release = pickRelease(await res.json(), platform);
      if (release && newer(release.version, current)) { available = release; set({status: 'available', manual, release}); }
      else { available = null; set({status: 'latest', manual, current}); }
    } catch (error) {
      set({status: 'error', manual, message: 'Не удалось проверить обновления: ' + (error.message || error)});
    }
    return state;
  }
  async function download() {
    if (!available) return null;
    if (downloading) return downloading;
    const release = available;
    downloading = (async () => {
      const dir = join(app.getPath('temp'), 'cipherion-updates');
      await mkdir(dir, {recursive: true});
      const target = join(dir, release.file), part = target + '.part';
      await rm(part, {force: true});
      const res = await net.fetch(release.url, {headers: {'User-Agent': 'Cipherion-Desktop'}});
      if (!res.ok || !res.body) throw new Error('Загрузка не удалась: ' + res.status);
      const total = Number(res.headers.get('content-length')) || release.size || 0;
      const hash = createHash('sha256'), out = createWriteStream(part);
      let received = 0, last = 0;
      const reader = res.body.getReader();
      try {
        for (;;) {
          const {done, value} = await reader.read(); if (done) break;
          hash.update(value); received += value.length;
          if (!out.write(value)) await new Promise(r => out.once('drain', r));
          const now = Date.now();
          if (now - last > 200) { last = now; set({status: 'downloading', release, received, total}); }
        }
      } finally { await new Promise(r => out.end(r)); }
      if (release.sha256 && hash.digest('hex') !== release.sha256) { await rm(part, {force: true}); throw new Error('Файл обновления повреждён, попробуйте ещё раз'); }
      await rm(target, {force: true}); await rename(part, target);
      set({status: 'ready', release, file: target});
      return target;
    })().catch(error => { set({status: 'error', release, message: error.message || String(error)}); return null; })
      .finally(() => { downloading = null; });
    return downloading;
  }
  return {check, download, get state() { return state; }, get available() { return available; }};
}

module.exports = {createUpdater, pickRelease, newer, RELEASES};
