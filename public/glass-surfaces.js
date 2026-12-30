// Unified Liquid Glass surfaces: navigation lens, control chrome, refraction.
// Upstream millkivey optics stay lazy and optional. The app owns tab state.
import {
  glassEnabled, calmMotion, glassQuality, syncGlassQuality, canSvgBackdrop,
  refractionAllowed, applyRefraction, releaseRefraction, Spring, clamp, isSafari
} from './liquid-glass-core.js';

let modulePromise;
export const loadGlass = () => {
  if (glassQuality() !== 'full') return Promise.resolve(null);
  return modulePromise ??= import(new URL('./liquid-glass-vendor.js', import.meta.url).href).catch(() => null);
};
export {glassEnabled, syncGlassQuality, glassQuality};

const media = query => globalThis.matchMedia?.(query);
const glowAllowed = () => !calmMotion() && !media('(forced-colors: active)')?.matches;
const canMount = () => typeof ResizeObserver === 'function' && typeof MutationObserver === 'function'
  && typeof globalThis.requestAnimationFrame === 'function';
const available = () => glassEnabled() && glowAllowed() && canMount() && glassQuality() !== 'off';

const calmLens = () => calmMotion();

function mountAppleLens(nav) {
  const lens = document.createElement('div');
  lens.className = 'lg-lens';
  lens.setAttribute('aria-hidden', 'true');
  lens.innerHTML = '<div class="lg-lens-clone"></div><div class="lg-shine"></div><div class="lg-rim"></div>';
  nav.prepend(lens);
  nav.classList.add('ci-apple-lens', 'lg-bar');
  const clone = lens.querySelector('.lg-lens-clone'), shine = lens.querySelector('.lg-shine');
  const x = new Spring(0, 420, 26), y = new Spring(0, 420, 26);
  const press = new Spring(1, 460, 16), flash = new Spring(0, 70, 12);
  let frameId = null, last = 0, stretch = 0, ready = false, disposed = false;
  const paint = () => {
    const horizontal = Math.abs(x.v) >= Math.abs(y.v), mag = Math.abs(stretch);
    const sx = press.x * (horizontal ? 1 + mag : 1 - mag * .45);
    const sy = press.x * (horizontal ? 1 - mag * .45 : 1 + mag);
    lens.style.transform = `translate3d(${x.x}px,${y.x}px,0) scale(${sx},${sy})`;
    clone.style.transform = `translate3d(${-x.x}px,${-y.x}px,0)`;
    shine.style.opacity = String(clamp(flash.x, 0, 1));
  };
  const settle = () => {
    x.jump(); y.jump(); press.target = 1; press.jump(); flash.target = 0; flash.jump();
    stretch = 0; paint();
  };
  const tick = now => {
    frameId = null;
    if (disposed || lens.hidden || !nav.isConnected) return;
    if (calmLens()) { settle(); return; }
    const dt = Math.min(.034, Math.max(.001, (now - last) / 1000));
    last = now;
    [x, y, press, flash].forEach(spring => spring.step(dt));
    const velocity = Math.abs(x.v) >= Math.abs(y.v) ? x.v : y.v;
    stretch += (clamp(velocity * .0036, -.42, .42) - stretch) * Math.min(1, dt * 16);
    paint();
    if (![x, y, press, flash].every(spring => spring.settled()) || Math.abs(stretch) > .01)
      frameId = requestAnimationFrame(tick);
    else { x.jump(); y.jump(); stretch = 0; paint(); }
  };
  const kick = () => {
    if (frameId !== null || disposed) return;
    if (calmLens()) { settle(); return; }
    last = performance.now();
    frameId = requestAnimationFrame(tick);
  };
  const rebuild = () => {
    if (disposed) return;
    const buttons = [...nav.querySelectorAll(':scope > button[data-tab]')];
    const active = buttons.find(b => b.getAttribute('aria-current') === 'page')
      || buttons.find(b => b.classList.contains('active'));
    const nr = nav.getBoundingClientRect(), br = active?.getBoundingClientRect();
    if (!br || !br.width || !br.height || !nr.width) { lens.hidden = true; ready = false; return; }
    lens.hidden = false;
    const pad = 3, left = nr.left + nav.clientLeft, top = nr.top + nav.clientTop;
    x.target = br.left - left + pad; y.target = br.top - top + pad;
    if (!ready || calmLens()) { x.jump(); y.jump(); }
    ready = true;
    lens.style.width = Math.max(8, br.width - 2 * pad) + 'px';
    lens.style.height = Math.max(8, br.height - 2 * pad) + 'px';
    clone.style.width = nr.width + 'px'; clone.style.height = nr.height + 'px';
    clone.replaceChildren(...buttons.map(b => {
      const r = b.getBoundingClientRect(), copy = document.createElement('div');
      copy.className = 'lg-clone-tab' + (b === active ? ' active' : '');
      Object.assign(copy.style, {left: r.left - left + 'px', top: r.top - top + 'px', width: r.width + 'px', height: r.height + 'px'});
      for (const child of b.children) {
        if (!child.matches('svg,.nav-label')) continue;
        const piece = child.cloneNode(true);
        piece.removeAttribute('id');
        piece.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
        copy.append(piece);
      }
      return copy;
    }));
    paint(); kick();
    if (refractionAllowed()) applyRefraction(nav, {strength: 14});
    else if (nav.classList.contains('lg-refract')) releaseRefraction(nav);
  };
  const down = e => {
    if (!e.target.closest?.('button[data-tab]') || calmLens()) return;
    press.target = 1.08; flash.x = 1; flash.v = 0; flash.target = 0; kick();
  };
  const up = () => { press.target = 1; kick(); };
  nav.addEventListener('pointerdown', down);
  nav.addEventListener('pointerup', up);
  nav.addEventListener('pointercancel', up);
  const observer = new MutationObserver(records => {
    if (records.some(r => {
      if (r.target === lens || lens.contains(r.target)) return false;
      // Decorative class writes on the bar itself must not rebuild the lens.
      if (r.target === nav && r.type === 'attributes' && r.attributeName === 'class') return false;
      return true;
    })) rebuild();
  });
  observer.observe(nav, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-current']});
  const resize = new ResizeObserver(rebuild);
  resize.observe(nav);
  rebuild();
  return {refresh: rebuild, remove() {
    disposed = true;
    if (frameId !== null) cancelAnimationFrame(frameId);
    observer.disconnect(); resize.disconnect();
    nav.removeEventListener('pointerdown', down);
    nav.removeEventListener('pointerup', up);
    nav.removeEventListener('pointercancel', up);
    nav.classList.remove('ci-apple-lens', 'lg-bar');
    releaseRefraction(nav);
    lens.remove();
  }};
}

let watching = false;
export function installGlassNav(app) {
  if (watching || !canMount()) return;
  watching = true;
  let mounted, queued = false;
  const sync = () => {
    queued = false;
    const nav = app.querySelector('.rail > .nav');
    const enabled = nav?.isConnected && glassEnabled()
      && !media('(forced-colors: active)')?.matches
      && !document.body.classList.contains('nav-filled');
    if (mounted && (!enabled || mounted.nav !== nav)) {
      mounted.lens.remove();
      mounted = null;
    }
    if (!enabled) return;
    if (mounted) mounted.lens.refresh();
    else mounted = {nav, lens: mountAppleLens(nav)};
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sync);
  };
  new MutationObserver(schedule).observe(app, {childList: true});
  new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['class']});
  media('(prefers-reduced-motion: reduce)')?.addEventListener?.('change', schedule);
  media('(forced-colors: active)')?.addEventListener?.('change', schedule);
  schedule();
}

export function wantsGlassPane(el) {
  return available() && glassQuality() === 'full' && !!el.offsetHeight
    && el.matches('.conversation-header,.conversation-title,.composer-field')
    && /Chrom(e|ium)\//.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
    && canSvgBackdrop();
}

const CONTROL_SEL = [
  '#open-search', '#new-chat', '#chat-find', '#audio-call', '#video-call', '#chat-menu', '#chat-back',
  '#composer-ai', '.composer .send', '.composer #record', '.composer #attach', '.composer #emoji',
  '.call-btn', '#accept-call', '#reject-call', '.scroll-down', '.header-actions .icon-button',
  '[data-profile-action="call"]', '[data-profile-action="video"]', '[data-profile-action="search"]'
].join(',');

const SURFACE_SEL = '.ctx-menu, dialog#modal, dialog.sheet, .composer-ai-panel, .incoming, .call-overlay';

let chromeWatching = false;
const pressed = new WeakMap();

function markChrome(root = document) {
  if (!glassEnabled() || glassQuality() === 'off') {
    root.querySelectorAll?.('.lg-control,.lg-surface')?.forEach?.(el => {
      el.classList.remove('lg-control', 'lg-surface', 'lg-press');
      releaseRefraction(el);
    });
    return;
  }
  root.querySelectorAll?.(CONTROL_SEL).forEach(el => { if (!el.classList.contains('lg-control')) el.classList.add('lg-control'); });
  root.querySelectorAll?.(SURFACE_SEL).forEach(el => { if (!el.classList.contains('lg-surface')) el.classList.add('lg-surface'); });
  if (root.matches?.(CONTROL_SEL) && !root.classList.contains('lg-control')) root.classList.add('lg-control');
  if (root.matches?.(SURFACE_SEL) && !root.classList.contains('lg-surface')) root.classList.add('lg-surface');
  if (refractionAllowed()) {
    root.querySelectorAll?.('.lg-surface, .nav.ci-apple-lens, .composer-field, .conversation-header, .conversation-title')
      .forEach(el => { if (el.offsetHeight) applyRefraction(el); });
  }
}

function setHighlight(el, clientX, clientY) {
  if (!el || glassQuality() !== 'full') return;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  el.style.setProperty('--lg-hx', clamp(((clientX - r.left) / r.width) * 100, 0, 100).toFixed(1) + '%');
  el.style.setProperty('--lg-hy', clamp(((clientY - r.top) / r.height) * 100, 0, 100).toFixed(1) + '%');
}

function pressControl(el, on) {
  if (!el?.classList.contains('lg-control') || calmMotion()) return;
  el.classList.toggle('lg-press', on);
  const state = pressed.get(el) || {scale: new Spring(1, 520, 18), frame: null, last: 0};
  pressed.set(el, state);
  state.scale.target = on ? 1.08 : 1;
  const tick = now => {
    state.frame = null;
    if (!el.isConnected) return;
    const dt = Math.min(.034, Math.max(.001, (now - state.last) / 1000));
    state.last = now;
    state.scale.step(dt);
    el.style.setProperty('--lg-press', state.scale.x.toFixed(3));
    if (!state.scale.settled()) state.frame = requestAnimationFrame(tick);
    else {
      state.scale.jump();
      if (!on) el.style.removeProperty('--lg-press');
      else el.style.setProperty('--lg-press', '1.08');
    }
  };
  if (state.frame == null) {
    state.last = performance.now();
    state.frame = requestAnimationFrame(tick);
  }
}

export function installGlassChrome() {
  if (chromeWatching || !document.body) return;
  chromeWatching = true;
  syncGlassQuality();
  document.body.dataset.glassSafari = isSafari() ? '1' : '0';
  let queued = false;
  const scan = () => {
    queued = false;
    try { markChrome(document); } catch { /* decoration must never break the app */ }
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    (globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16)))(scan);
  };
  new MutationObserver(schedule).observe(document.body, {childList: true, subtree: true});
  new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['class']});
  media('(prefers-reduced-motion: reduce)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
  media('(prefers-reduced-transparency: reduce)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
  media('(forced-colors: active)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
  document.addEventListener('pointermove', e => {
    const host = e.target.closest?.('.lg-control,.lg-surface,.lg-bar,.composer-field,.conversation-header,.conversation-title');
    if (host) setHighlight(host, e.clientX, e.clientY);
  }, {passive: true});
  document.addEventListener('pointerdown', e => {
    const btn = e.target.closest?.('.lg-control');
    if (btn) pressControl(btn, true);
  }, {passive: true});
  const release = e => {
    const btn = e.target.closest?.('.lg-control');
    if (btn) pressControl(btn, false);
  };
  document.addEventListener('pointerup', release, {passive: true});
  document.addEventListener('pointercancel', release, {passive: true});
  schedule();
}
