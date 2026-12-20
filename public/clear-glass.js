// Clear liquid glass for the chat header, the composer and the profile buttons,
// as in Cipherion for Windows: the message list flows under the floating islands
// and is seen through them without blur. Near the edge the glass bends what is
// under it, like a thick lens, with a faint rainbow and a light rim on top.
//
// The main panes use upstream optics where the browser can refract the live page.
// Smaller islands keep their light-weight filters; Safari keeps the clear tint.
import {glassButtonsEnabled, loadGlass, wantsGlassPane} from './glass-surfaces.js';

const NS = 'http://www.w3.org/2000/svg';
const enabled = () => document.body.classList.contains('glass-ui');
const refracts = () => !!navigator.userAgentData?.brands?.some(b => /Chromium/.test(b.brand));

let defs = null;
let serial = 0;
const maps = new Map();
const panes = new WeakMap();

function renderIsland(el) {
  if (el.matches('button') && glassButtonsEnabled()) {
    if (el._cgId) release(el);
    return;
  }
  const has = panes.get(el);
  if (!wantsGlassPane(el)) {
    if (has) removePane(el);
    if (refracts()) buildFilter(el);
    return;
  }
  if (has) return;
  const entry = {};
  panes.set(el, entry);
  loadGlass().then(lib => {
    if (panes.get(el) !== entry || !el.isConnected || !wantsGlassPane(el)) return;
    if (!lib) { if (refracts()) buildFilter(el); return; }
    entry.lib = lib;
    try {
      lib.glass(el, {type: 'panel', blur: 0, depth: 18, bezel: 12, tint: 'var(--cg-wash)'});
      el.classList.add('ci-glass-pane');
    } catch {
      removePane(el);
      if (refracts()) buildFilter(el);
    }
  });
}

function removePane(el) {
  panes.get(el)?.lib?.glass.remove(el);
  panes.delete(el);
  el.classList.remove('ci-glass-pane');
}

function ensureDefs() {
  if (defs?.isConnected) return defs;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  defs = document.createElementNS(NS, 'defs');
  svg.append(defs);
  document.body.append(svg);
  return defs;
}

// Displacement map for a rounded rectangle: red and green hold how far each
// pixel looks sideways. Flat in the middle, bending inward over the bezel.
function displacementMap(w, h, r, bezel) {
  const key = `${w}x${h}r${r}b${bezel}`;
  if (maps.has(key)) return maps.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  const hw = w / 2, hh = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw, py = y + 0.5 - hh;
      const qx = Math.abs(px) - (hw - r), qy = Math.abs(py) - (hh - r);
      let d, gx = 0, gy = 0;
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy);
        d = len - r;
        gx = (qx / len) * Math.sign(px);
        gy = (qy / len) * Math.sign(py);
      } else if (qx > qy) {
        d = qx - r;
        gx = Math.sign(px);
      } else {
        d = qy - r;
        gy = Math.sign(py);
      }
      const e = Math.min(1, Math.max(0, -d / bezel));
      const t = 1 - e;
      const k = 1 - Math.sqrt(1 - t * t); // a round lens edge: flat inside, steep at the rim
      const i = (y * w + x) * 4;
      img.data[i] = Math.round(127.5 * (1 - gx * k));
      img.data[i + 1] = Math.round(127.5 * (1 - gy * k));
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  if (maps.size > 64) maps.clear();
  maps.set(key, url);
  return url;
}

const channel = (row) => {
  const m = ['0 0 0 0 0', '0 0 0 0 0', '0 0 0 0 0', '0 0 0 1 0'];
  m[row] = ['1 0 0 0 0', '0 1 0 0 0', '0 0 1 0 0'][row];
  return m.join(' ');
};

function buildFilter(el) {
  const rect = el.getBoundingClientRect();
  const w = Math.round(rect.width), h = Math.round(rect.height);
  if (w < 8 || h < 8) return;
  const half = Math.min(w, h) / 2;
  const raw = getComputedStyle(el).borderTopLeftRadius || '0';
  const r = Math.min(half, raw.includes('%') ? half : parseFloat(raw) || 0);
  const bezel = Math.max(6, Math.min(22, half * 0.85));
  const strength = Math.min(14, bezel * 0.6);
  const sig = `${w}x${h}r${r}`;
  if (el._cgSig === sig) return;
  const url = displacementMap(w, h, Math.round(r), bezel);
  if (!url) return;
  el._cgSig = sig;
  const id = el._cgId || (el._cgId = `cg-${++serial}`);
  let filter = ensureDefs().querySelector(`#${id}`);
  if (!filter) {
    filter = document.createElementNS(NS, 'filter');
    filter.id = id;
    defs.append(filter);
  }
  for (const [k, v] of Object.entries({x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB'})) filter.setAttribute(k, v);
  const scale = strength * 2;
  filter.innerHTML =
    `<feImage href="${url}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
    [[1.08, 0, 'r'], [1, 1, 'g'], [0.92, 2, 'b']].map(([f, row, name]) =>
      `<feDisplacementMap in="SourceGraphic" in2="map" scale="${(scale * f).toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="d${name}"/>` +
      `<feColorMatrix in="d${name}" type="matrix" values="${channel(row)}" result="${name}"/>`).join('') +
    '<feComposite in="r" in2="g" operator="arithmetic" k2="1" k3="1" result="rg"/>' +
    '<feComposite in="rg" in2="b" operator="arithmetic" k2="1" k3="1"/>';
  el.style.setProperty('--cg-filter', `url(#${id}) saturate(1.6) brightness(1.06)`);
}

function release(el) {
  removePane(el);
  el.style.removeProperty('--cg-filter');
  if (el._cgId) defs?.querySelector(`#${el._cgId}`)?.remove();
  el._cgId = el._cgSig = undefined;
}

// Elements whose stylesheet marks them as clear-glass islands right now.
const isIsland = el => getComputedStyle(el).getPropertyValue('--cg-island').trim() === '1';

function bend(root, selector, tracked, ro) {
  const found = new Set([...root.querySelectorAll(selector)].filter(isIsland));
  for (const el of tracked) if (!found.has(el)) { release(el); tracked.delete(el); ro?.unobserve(el); }
  if (!enabled()) {
    for (const el of tracked) { release(el); ro?.unobserve(el); }
    tracked.clear();
    return;
  }
  for (const el of found) {
    if (!tracked.has(el)) { tracked.add(el); ro?.observe(el); }
    renderIsland(el);
  }
}

const CHAT_ISLANDS = '.scroll-down,.conversation-header,.pill-head>.mobile-back,.pill-head .conversation-title,.composer>.icon-button,.composer-field,.find-bar,.pinned-bar';

/** Lets the message list run under the header and the composer of a freshly rendered chat. */
export function mountClearGlass(conversation) {
  // Glass is decoration: without layout (tests, very old browsers) the chat works as before.
  if (!conversation || conversation._cg || typeof getComputedStyle !== 'function' || typeof requestAnimationFrame !== 'function') return;
  conversation._cg = true;
  conversation.classList.add('cg-flow');
  const messages = conversation.querySelector('.messages');
  const tracked = new Set();
  let queued = false;
  const islandRO = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { for (const el of tracked) renderIsland(el); }) : null;
  const measure = () => {
    queued = false;
    try { layout(); } catch { /* the glass must never break the chat */ }
  };
  const layout = () => {
    if (!conversation.isConnected) { stop(); return; }
    const box = conversation.getBoundingClientRect();
    let top = 0;
    for (const el of conversation.querySelectorAll(':scope>.conversation-header,:scope>#chat-find-bar,:scope>#pinned-bar')) {
      if (!el.offsetHeight) continue;
      top = Math.max(top, el.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0) - box.top);
    }
    const composer = conversation.querySelector(':scope>.composer-wrap');
    const bottom = composer ? composer.offsetHeight + (parseFloat(getComputedStyle(composer).marginTop) || 0) + (parseFloat(getComputedStyle(composer).marginBottom) || 0) : 0;
    const pinned = messages && messages.scrollHeight - messages.scrollTop - messages.clientHeight < 48;
    conversation.style.setProperty('--cg-top', `${Math.round(top)}px`);
    conversation.style.setProperty('--cg-bottom', `${Math.round(bottom)}px`);
    if (pinned) messages.scrollTop = messages.scrollHeight;
    bend(conversation, CHAT_ISLANDS, tracked, islandRO);
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(measure); } };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(queue) : null;
  for (const el of conversation.querySelectorAll(':scope>.conversation-header,:scope>#chat-find-bar,:scope>#pinned-bar,:scope>.composer-wrap')) ro?.observe(el);
  ro?.observe(conversation);
  const glassToggle = new MutationObserver(queue);
  glassToggle.observe(document.body, {attributes: true, attributeFilter: ['class']});
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const contrast = globalThis.matchMedia?.('(forced-colors: active)');
  motion?.addEventListener?.('change', queue);
  contrast?.addEventListener?.('change', queue);
  function stop() {
    ro?.disconnect(); islandRO?.disconnect(); glassToggle.disconnect();
    motion?.removeEventListener?.('change', queue);
    contrast?.removeEventListener?.('change', queue);
    for (const el of tracked) release(el);
    tracked.clear();
    conversation._cg = false;
  }
  measure();
}

const PROFILE_ISLANDS = 'dialog#modal.tgp-modal>header #modal-close,.cp-edit';

/** Bends the edges of the floating buttons on top of a profile. */
export function installClearGlass() {
  if (typeof MutationObserver !== 'function' || typeof requestAnimationFrame !== 'function') return;
  const modal = document.getElementById('modal');
  if (!modal || modal._cg) return;
  modal._cg = true;
  const tracked = new Set();
  let queued = false;
  const run = () => { queued = false; bend(modal.open ? modal : document.createDocumentFragment(), PROFILE_ISLANDS, tracked, null); };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(queue).observe(modal, {attributes: true, attributeFilter: ['open', 'class'], childList: true, subtree: true});
}
