// Clear liquid glass for the chat header, the composer,
// as in Cipherion for Windows: the message list flows under the floating islands
// and is seen through them without blur. Near the edge the glass bends what is
// under it, like a thick lens, with a faint rainbow and a light rim on top.
//
// The main panes use upstream optics where the browser can refract the live page.
// WebKit bends local wallpaper only, leaving messages in the original list.
import {loadGlass, wantsGlassPane, alignWallpaper} from './glass-surfaces.js';
import {glassQuality, refractionAllowed, applyRefraction, releaseRefraction} from './liquid-glass-core.js';

const enabled = () => document.body.classList.contains('glass-ui');
const refracts = () => glassQuality() === 'full';

const panes = new WeakMap();

function renderIsland(el) {
  const has = panes.get(el);
  if (!wantsGlassPane(el)) {
    if (has) removePane(el);
    if (refracts()) buildFilter(el);
    return;
  }
  if (has) { has.wallpaper?.place(); return; }
  const entry = {};
  panes.set(el, entry);
  loadGlass().then(lib => {
    if (panes.get(el) !== entry || !el.isConnected || !wantsGlassPane(el)) return;
    if (!lib) { if (refracts()) buildFilter(el); return; }
    entry.lib = lib;
    try {
      const chat = el.closest('.conversation');
      entry.wallpaper = alignWallpaper(el, chat);
      const source = !entry.wallpaper && chat?.querySelector('.messages');
      lib.glass(el, {
        type: 'panel', profile: 'bowl', depth: 15, bezel: 10, shine: 0.58,
        ...(entry.wallpaper ? {wallpaper: true, rainbow: 0, blur: 1.6} : {rainbow: 0.12, blur: 0.5}),
        ...(source ? {source} : {}),
        tint: 'color-mix(in srgb, var(--bg) 40%, transparent)'
      });
      el.classList.add('ci-glass-pane');
    } catch {
      removePane(el);
      if (refracts()) buildFilter(el);
    }
  });
}

function removePane(el) {
  panes.get(el)?.wallpaper?.release();
  panes.get(el)?.lib?.glass.remove(el);
  panes.delete(el);
  el.classList.remove('ci-glass-pane');
}

function buildFilter(el) {
  if (applyRefraction(el)) {
    const filter = el.style.getPropertyValue('--lg-filter');
    if (filter) el.style.setProperty('--cg-filter', filter);
  }
}

function release(el) {
  removePane(el);
  el.style.removeProperty('--cg-filter');
  releaseRefraction(el);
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

const CHAT_ISLANDS = '.conversation-header,.pill-head .conversation-title,.composer-field,.find-bar,.pinned-bar';

/** Lets the message list run under the header and the composer of a freshly rendered chat. */
export function mountClearGlass(conversation) {
  // Glass is decoration: without layout (tests, very old browsers) the chat works as before.
  if (!conversation || conversation._cg || typeof getComputedStyle !== 'function' || typeof requestAnimationFrame !== 'function') return;
  conversation._cg = true;
  conversation.classList.add('cg-flow');
  const messages = [...conversation.querySelectorAll('.messages')].find(node => !node.closest('lg-layer'));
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
  glassToggle.observe(conversation, {attributes: true, attributeFilter: ['class']});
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
