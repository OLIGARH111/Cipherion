// Millkivey Liquid Glass is the optics engine: clear centre, Snell refraction at the rim,
// and a liquid drop on the tab bar. Cipherion still owns tab state and navigation.
import {
  glassEnabled, calmMotion, glassQuality, syncGlassQuality, canSvgBackdrop
} from './liquid-glass-core.js';

let modulePromise;
export const loadGlass = () => {
  if (glassQuality() !== 'full') return Promise.resolve(null);
  // The app bundle starts from a blob URL, which cannot resolve a root-relative import.
  // document.baseURI stays the page, so the vendor loads from this origin.
  const boot = document.querySelector('script[src^="/v/"][src$="/boot.js"]');
  const href = new URL('liquid-glass-vendor.js', boot?.src || document.baseURI).href;
  return modulePromise ??= import(href).catch(() => null);
};
export {glassEnabled, syncGlassQuality, glassQuality};

const media = query => globalThis.matchMedia?.(query);
const canMount = () => typeof ResizeObserver === 'function' && typeof MutationObserver === 'function'
  && typeof globalThis.requestAnimationFrame === 'function';
const fullOptics = () => glassEnabled() && glassQuality() === 'full' && canMount()
  && !media('(forced-colors: active)')?.matches;

export function wantsGlassPane(el) {
  return fullOptics() && !calmMotion() && !!el?.offsetHeight
    && (canSvgBackdrop() || !!el.closest('.conversation.has-chat-wallpaper, body.has-wallpaper .conversation'))
    && el.matches('.conversation-header,.conversation-title,.composer-field');
}

function nameSource(el, id) {
  if (!el) return null;
  if (!el.id) el.id = id;
  return el;
}

// The Safari copy lives inside the glass, so a bare class selector can hit the copy first.
function live(selector) {
  return [...document.querySelectorAll(selector)].find(el => !el.closest('lg-layer')) || null;
}

function shown(el) {
  if (!el?.isConnected) return false;
  const box = el.getBoundingClientRect();
  return box.width > 8 && box.height > 8;
}

function sourceFor(el) {
  if (!canSvgBackdrop() || !el) {
    delete document.body.dataset.glassSource;
    return null;
  }
  const conversation = el.closest?.('.conversation');
  const messages = conversation?.querySelector('.messages') || live('.shell.show-chat .messages');
  const page = live('.workspace .settings-page, .workspace .panel-page, .workspace');
  const list = live('.side .chat-list') || live('.side');
  const shell = document.querySelector('.shell');
  const phone = !!media('(max-width: 700px)')?.matches;
  const source = conversation || (phone && shell?.classList.contains('show-chat') && shown(messages))
    ? nameSource(messages, 'ci-glass-messages') || conversation
    : (el.closest?.('.rail') || el.classList?.contains('nav'))
      ? (phone && shell?.classList.contains('show-page') ? nameSource(page, 'ci-glass-page') : null)
        || nameSource(list, 'ci-glass-list')
        || nameSource(page, 'ci-glass-page')
      : nameSource(page, 'ci-glass-page')
        || nameSource(list, 'ci-glass-list')
        || document.body;
  // Chromium bends the live page. Safari frosts it and must not be given a copy.
  if (document.body) {
    if (source?.id) document.body.dataset.glassSource = '#' + source.id;
    else delete document.body.dataset.glassSource;
  }
  return source;
}

const TAB_LOOK = {
  type: 'tabs',
  // The demo's bowl profile keeps the centre still. Only the rim bends.
  wallpaper: true, profile: 'bowl',
  blur: 1.8, bezel: 15, depth: 16, gap: 0,
  shine: 0.55, rainbow: 0.09, saturate: 1.24,
  fixedLabels: true,
  drop: {
    kind: 'loupe', persistent: true, stretch: 1.16, frost: 0.08, veil: 0.16,
    zoom: 1.135, rainbow: 0.2, rush: 1.35, grow: 0.196, shine: 0.54
  }
};

// Paint a crop of the original CSS background with the same cover sizing.
// Only geometry crosses into this layer. No reading or copying message rows.
export function alignWallpaper(host, background = document.querySelector('.ambient')) {
  if (!background || canSvgBackdrop()) return;
  const place = () => {
    const bg = background.getBoundingClientRect(), box = host.getBoundingClientRect();
    for (const [key, value] of Object.entries({
      left: bg.left - box.left, top: bg.top - box.top, width: bg.width, height: bg.height
    })) {
      const prop = '--ci-bg-' + key;
      if (host.style.getPropertyValue(prop) !== value + 'px') host.style.setProperty(prop, value + 'px');
    }
  };
  // Chat islands already have layout observers in clear-glass.js.
  const rail = host.closest('.rail');
  const observer = rail && new ResizeObserver(place);
  observer?.observe(host);
  observer?.observe(background);
  // A chat moves the entire rail offscreen. Reset its origin upon return.
  const settled = e => { if (e.target === rail && e.propertyName === 'transform') place(); };
  rail?.addEventListener('transitionend', settled);
  place();
  return {
    place,
    release() {
      observer?.disconnect();
      rail?.removeEventListener('transitionend', settled);
      for (const key of ['left', 'top', 'width', 'height']) host.style.removeProperty('--ci-bg-' + key);
    }
  };
}

let watchingNav = false;
export function installGlassNav(app) {
  if (watchingNav || !canMount()) return;
  watchingNav = true;
  let mounted = null, queued = false, loading = false;
  const unmount = () => {
    if (!mounted) return;
    mounted.release?.();
    mounted.lib?.glass.remove(mounted.nav);
    delete mounted.nav.dataset.glass;
    mounted.nav.classList.remove('ci-glass-nav');
    mounted = null;
  };
  const shouldMount = nav => nav?.isConnected && fullOptics()
    && !document.body.classList.contains('nav-filled')
    && !calmMotion();
  const sync = async () => {
    queued = false;
    const nav = app.querySelector('.rail > .nav');
    if (!shouldMount(nav)) { unmount(); return; }
    const source = sourceFor(nav);
    if (mounted?.nav === nav && nav.classList.contains('lg-tabs')) {
      // A new page must not remeasure the bar mid-flight: that keeps the drop
      // lifted and lets it drift off the tab. The library follows the selection.
      mounted.source = source;
      return;
    }
    if (loading) return;
    unmount();
    loading = true;
    const lib = await loadGlass();
    loading = false;
    if (!lib || !shouldMount(nav) || mounted) return;
    if (!nav.offsetWidth || !nav.offsetHeight) return;
    nav.dataset.glass = 'tabs';
    nav.classList.add('ci-glass-nav');
    try {
      lib.glass(nav, canSvgBackdrop() ? {...TAB_LOOK, source} : {...TAB_LOOK, rainbow: 0});
      mounted = {nav, lib, source, release: alignWallpaper(nav)?.release};
    } catch {
      lib.glass.remove(nav);
      delete nav.dataset.glass;
      nav.classList.remove('ci-glass-nav');
    }
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sync);
  };
  new MutationObserver(schedule).observe(app, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
  new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['class']});
  window.addEventListener('resize', schedule);
  media('(prefers-reduced-motion: reduce)')?.addEventListener?.('change', schedule);
  media('(forced-colors: active)')?.addEventListener?.('change', schedule);
  schedule();
}

const CONTROL_SEL = [
  '#open-search', '#new-chat', '#chat-find', '#audio-call', '#video-call', '#chat-menu', '#chat-back',
  '#composer-ai', '.composer .send', '.composer #record', '.composer #attach',
  '.call-btn', '#accept-call', '#reject-call', '.scroll-down',
  '[data-profile-action="call"]', '[data-profile-action="video"]', '[data-profile-action="search"]'
].join(',');
// A scrolling dialog owns its background. An absolute lens scrolls out of view
// and modal() replaces its children whenever the user opens a nested screen.
const SURFACE_SEL = '.ctx-menu, .composer-ai-panel, .incoming';

let chromeWatching = false;
const mountedChrome = new Map();

function lookFor(el) {
  if (el.matches(SURFACE_SEL)) return {type: 'panel', blur: 0.45, bezel: 12, depth: 18, shine: 0.55, rainbow: 0.12};
  return {type: 'button', blur: 0.12, bezel: 8, depth: 16, shine: 0.68, rainbow: 0.14};
}

async function paintChrome(lib) {
  if (!lib || !fullOptics() || calmMotion()) return;
  sourceFor(live('.conversation .composer-field') || live('.nav'));
  const nodes = [
    ...document.querySelectorAll(CONTROL_SEL),
    ...document.querySelectorAll(SURFACE_SEL)
  ].filter(el => !el.closest('lg-layer'));
  for (const el of nodes) {
    if (!el.offsetHeight || mountedChrome.has(el) || lib.glass.get(el)) continue;
    try {
      lib.glass(el, canSvgBackdrop() ? {...lookFor(el), source: sourceFor(el)} : {...lookFor(el)});
      mountedChrome.set(el, lib);
      el.classList.add('ci-millkivey');
    } catch { /* decoration must never break the control */ }
  }
}

function clearChrome(all) {
  for (const [el, lib] of mountedChrome) {
    if (!all && el.isConnected) continue;
    lib.glass.remove(el);
    mountedChrome.delete(el);
    el.classList.remove('ci-millkivey');
  }
}

export function installGlassChrome() {
  if (chromeWatching || !document.body) return;
  chromeWatching = true;
  syncGlassQuality();
  let queued = false;
  const scan = () => {
    queued = false;
    const disabled = !fullOptics() || calmMotion();
    clearChrome(disabled);
    if (disabled) return;
    loadGlass().then(paintChrome).catch(() => {});
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    (globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16)))(scan);
  };
  new MutationObserver(records => {
    if (records.some(r => !r.target.closest?.('lg-layer,svg'))) schedule();
  }).observe(document.body, {childList: true, subtree: true});
  new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['class']});
  window.addEventListener('resize', schedule);
  media('(prefers-reduced-motion: reduce)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
  media('(prefers-reduced-transparency: reduce)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
  media('(forced-colors: active)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
  schedule();
}

export {canSvgBackdrop};
