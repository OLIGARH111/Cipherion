import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

const dom = new JSDOM('<!doctype html><body class="glass-ui"><button id="open-search">Поиск</button><button id="new-chat">Чат</button><div class="ctx-menu" role="menu"></div></body>', {url: 'https://cipherion.example'});
const {window} = dom;
for (const key of ['window', 'document', 'navigator', 'getComputedStyle', 'MutationObserver', 'HTMLElement']) {
  Object.defineProperty(globalThis, key, {configurable: true, value: window[key]});
}
globalThis.matchMedia = query => ({matches: false, addEventListener() {}, media: query});
globalThis.requestAnimationFrame = cb => setTimeout(cb, 0);
globalThis.CSS = {supports: (prop, value) => prop.includes('backdrop-filter') && String(value).includes('blur')};
Object.defineProperty(navigator, 'hardwareConcurrency', {configurable: true, value: 8});
Object.defineProperty(navigator, 'deviceMemory', {configurable: true, value: 8});
after(() => { delete globalThis.requestAnimationFrame; dom.window.close(); });

test('quality tiers follow glass, lite, transparency and weak devices', async () => {
  const core = await import('../public/liquid-glass-core.js');
  document.body.className = 'glass-ui';
  assert.equal(core.glassQuality({glass: false}), 'off');
  assert.equal(core.syncGlassQuality({glass: true, glassLite: true}), 'lite');
  assert.equal(document.body.classList.contains('glass-lite'), true);
  assert.equal(core.glassQuality({glass: true}), 'full');

  globalThis.matchMedia = query => ({matches: /prefers-reduced-transparency/.test(query), addEventListener() {}});
  assert.equal(core.glassQuality({glass: true}), 'solid');
  globalThis.matchMedia = query => ({matches: false, addEventListener() {}});

  const memory = navigator.deviceMemory;
  Object.defineProperty(navigator, 'deviceMemory', {configurable: true, value: 2});
  assert.equal(core.glassQuality({glass: true}), 'lite');
  Object.defineProperty(navigator, 'deviceMemory', {configurable: true, value: memory});
});

test('chrome marks only floating controls and menus, and lite mode stays marked without refraction', async () => {
  const {installGlassChrome, syncGlassQuality} = await import('../public/glass-surfaces.js');
  document.body.className = 'glass-ui';
  syncGlassQuality({glass: true, glassLite: true});
  installGlassChrome();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(document.querySelector('#open-search').isConnected, true);
  assert.equal(document.querySelector('#new-chat').isConnected, true);
  assert.equal(document.querySelector('.ctx-menu').isConnected, true);
  assert.equal(document.querySelectorAll('filter').length, 0, 'lite mode does not build SVG refraction');
  document.body.classList.remove('glass-ui');
  syncGlassQuality({glass: false});
  await new Promise(r => setTimeout(r, 30));
  assert.equal(document.body.dataset.glassQuality, 'off');
});

test('full optics clear the parent blur so nested glass can sample the page', async () => {
  const {readFile} = await import('node:fs/promises');
  const css = await readFile(new URL('../public/glass-surfaces.css', import.meta.url), 'utf8');
  assert.match(css, /body\.glass-ui\.glass-full \.side/);
  assert.match(css, /backdrop-filter: none !important/);
  assert.match(css, /data-glass-engine="safari"/);
  assert.match(css, /blur\(18px\) saturate\(170%\)/);
  assert.doesNotMatch(css, /clip-path: inset\(0 round 999px\)/);
});

test('reduced motion keeps quality calculation independent from lite refraction', async () => {
  const core = await import('../public/liquid-glass-core.js');
  globalThis.matchMedia = query => ({matches: /prefers-reduced-motion/.test(query), addEventListener() {}});
  document.body.classList.add('glass-ui');
  document.body.classList.remove('glass-lite-user');
  assert.equal(core.calmMotion(), true);
  assert.equal(core.opticsAllowed(), false);
  globalThis.matchMedia = query => ({matches: false, addEventListener() {}});
});
