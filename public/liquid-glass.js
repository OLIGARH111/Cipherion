// Liquid glass on the controls Cipherion already has.
import {glassButtonsEnabled, loadGlass} from './glass-surfaces.js';

const reduceQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const calm = () => !!reduceQuery?.matches || document.body.classList.contains('no-motion');
const enabled = () => document.body.classList.contains('glass-ui');
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const frame = fn => (globalThis.requestAnimationFrame || (cb => setTimeout(() => cb(performance.now()), 16)))(fn);

class Spring {
  constructor(x, k, d) {
    this.x = x;
    this.v = 0;
    this.target = x;
    this.k = k;
    this.d = d;
  }
  step(dt) {
    const a = -this.k * (this.x - this.target) - this.d * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }
  settled() {
    return Math.abs(this.x - this.target) < 0.0015 && Math.abs(this.v) < 0.02;
  }
}

const systems = [];
let running = false;

function kick() {
  if (running) return;
  running = true;
  let last = performance.now();
  const loop = now => {
    const dt = Math.min(0.034, (now - last) / 1000);
    last = now;
    let alive = false;
    for (let i = systems.length - 1; i >= 0; i--) {
      const sys = systems[i];
      if (sys.el && !sys.el.isConnected) {
        systems.splice(i, 1);
        continue;
      }
      try {
        if (sys(dt)) alive = true;
      } catch {
        systems.splice(i, 1);
      }
    }
    if (alive) frame(loop);
    else running = false;
  };
  frame(loop);
}

const PRESS = '#attach,#record,#emoji,#composer-ai,.composer>.send,.composer>.icon-button,.header-actions>.icon-button,.pill-head>.mobile-back,.side-actions>.icon-button,.scroll-down,dialog#modal.tgp-modal>header #modal-close,.cp-edit';
const SWITCH = '.setting-row input[type=checkbox],.tg-switch input[type=checkbox],.nav-editor-row input[type=checkbox]';


function trackPress(el) {
  if (el.dataset.lgPress === '1') return;
  el.dataset.lgPress = '1';
  if (!el.querySelector(':scope>.lg-fx')) el.insertAdjacentHTML('beforeend', '<i class="lg-fx" aria-hidden="true"></i><i class="ci-press-glint" aria-hidden="true"></i><i class="lg-flash" aria-hidden="true"></i>');
  const scale = new Spring(1, 440, 15);
  const stretch = new Spring(0, 280, 16);
  const flash = new Spring(0, 80, 14);
  let down = false;
  let originX = 0;
  let originY = 0;
  let pointer = -1;
  const paint = () => {
    const sx = scale.x * (1 + Math.abs(stretch.x));
    const sy = scale.x * (1 - Math.abs(stretch.x) * 0.42);
    el.style.transform = `scale(${sx}, ${sy})`;
    const glass = clamp(Math.max(flash.x, down ? 0.85 : 0, (scale.x - 1) / 0.16), 0, 1);
    el.style.setProperty('--lg', glass.toFixed(3));
    el.style.setProperty('--sx', stretch.x.toFixed(3));
  };
  const end = e => {
    if (!down || (e && e.pointerId !== pointer)) return;
    down = false;
    scale.target = 1;
    stretch.target = 0;
    kick();
  };
  el.addEventListener('pointerdown', e => {
    if (!enabled() || el.classList.contains('lg-button') || e.button > 0) return;
    down = true;
    pointer = e.pointerId;
    originX = e.clientX;
    originY = e.clientY;
    scale.target = el.id === 'record' ? 1.22 : 1.16;
    flash.x = 1;
    flash.v = 0;
    flash.target = 0;
    el.classList.add('lg-hot');
    paint();
    kick();
  });
  el.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== pointer) return;
    const dx = e.clientX - originX;
    const dy = e.clientY - originY;
    stretch.target = clamp((Math.abs(dx) > Math.abs(dy) ? dx : dy) / 90, -0.48, 0.48);
    kick();
  });
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  const sys = dt => {
    if (!down && scale.settled() && stretch.settled() && flash.x <= 0.01) {
      el.style.transform = '';
      el.style.removeProperty('--lg');
      el.style.removeProperty('--sx');
      el.classList.remove('lg-hot');
      return false;
    }
    if (calm()) {
      scale.x = down ? scale.target : 1;
      stretch.x = 0;
      flash.x = 0;
      paint();
      return down;
    }
    scale.step(dt);
    stretch.step(dt);
    flash.step(dt);
    paint();
    return true;
  };
  sys.el = el;
  systems.push(sys);
}

function knobTravel(input) {
  const w = input.getBoundingClientRect().width;
  return w > 8 ? Math.max(10, w - 28) : 18;
}

function bindSwitch(input) {
  if (input.dataset.lgSwitch === '1') return;
  input.dataset.lgSwitch = '1';
  const pos = new Spring(input.checked ? 1 : 0, 520, 22);
  const press = new Spring(1, 480, 16);
  const stretch = new Spring(0, 260, 15);
  const flash = new Spring(0, 80, 14);
  let down = false;
  let moved = false;
  let origin = 0;
  let grabbed = 0;
  const paint = () => {
    const sx = press.x * (1 + Math.abs(stretch.x));
    const sy = press.x * (1 - Math.abs(stretch.x) * 0.55);
    input.style.setProperty('--kx', (pos.x * knobTravel(input)).toFixed(2) + 'px');
    input.style.setProperty('--ks', sx.toFixed(3));
    input.style.setProperty('--ky', sy.toFixed(3));
    input.style.setProperty('--flash', clamp(flash.x, 0, 1).toFixed(3));
  };
  const settle = () => {
    input.style.removeProperty('--kx');
    input.style.removeProperty('--ks');
    input.style.removeProperty('--ky');
    input.style.removeProperty('--flash');
    input.classList.remove('lg-hot');
  };
  input.addEventListener('pointerdown', e => {
    if (!enabled()) return;
    down = true;
    moved = false;
    origin = e.clientX;
    grabbed = pos.x;
    press.target = 1.2;
    flash.x = 1;
    flash.target = 0;
    input.classList.add('lg-hot');
    paint();
    kick();
  });
  input.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - origin;
    if (Math.abs(dx) > 4) moved = true;
    pos.target = clamp(grabbed + dx / knobTravel(input), 0, 1);
    pos.x = pos.target;
    stretch.target = clamp(dx / 80, -0.35, 0.35);
    paint();
    kick();
  });
  const release = () => {
    if (!down) return;
    down = false;
    press.target = 1;
    stretch.target = 0;
    if (moved) {
      const next = pos.x > 0.5;
      pos.target = next ? 1 : 0;
      input.dataset.lgDrag = '1';
      if (input.checked !== next) {
        input.checked = next;
        input.dispatchEvent(new Event('change', {bubbles: true}));
      }
    }
    kick();
  };
  input.addEventListener('pointerup', release);
  input.addEventListener('pointercancel', release);
  input.addEventListener('click', e => {
    if (input.dataset.lgDrag !== '1') return;
    e.preventDefault();
    e.stopPropagation();
    input.dataset.lgDrag = '0';
  }, true);
  input.addEventListener('change', () => {
    if (input.dataset.lgDrag === '1') return;
    pos.target = input.checked ? 1 : 0;
    if (!down) {
      flash.x = Math.max(flash.x, 0.8);
      flash.target = 0;
      input.classList.add('lg-hot');
      kick();
    }
  });
  const sys = dt => {
    const resting = !down && pos.settled() && press.settled() && stretch.settled() && flash.x <= 0.01;
    if (resting) {
      settle();
      return false;
    }
    if (calm()) {
      pos.x = pos.target;
      press.x = 1;
      stretch.x = 0;
      flash.x = 0;
      settle();
      return false;
    }
    if (!down) pos.step(dt);
    press.step(dt);
    stretch.step(dt);
    flash.step(dt);
    if (!down) stretch.target = clamp(pos.v * 0.01, -0.32, 0.32);
    paint();
    return true;
  };
  sys.el = input;
  systems.push(sys);
}

function bindRange(input) {
  if (input.dataset.lgRange === '1') return;
  input.dataset.lgRange = '1';
  const press = new Spring(1, 460, 16);
  const stretch = new Spring(0, 240, 14);
  const flash = new Spring(0, 80, 14);
  let down = false;
  let lastX = 0;
  const sync = () => {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const value = Number(input.value);
    const pct = max === min ? 0 : ((value - min) / (max - min)) * 100;
    input.style.setProperty('--pct', pct.toFixed(2) + '%');
  };
  const paint = () => {
    input.style.setProperty('--ks', (press.x * (1 + Math.abs(stretch.x))).toFixed(3));
    input.style.setProperty('--ky', (press.x * (1 - Math.abs(stretch.x) * 0.5)).toFixed(3));
    input.style.setProperty('--flash', clamp(flash.x, 0, 1).toFixed(3));
    sync();
  };
  sync();
  input.addEventListener('input', sync);
  input.addEventListener('pointerdown', e => {
    if (!enabled()) return;
    down = true;
    lastX = e.clientX;
    press.target = 1.2;
    flash.x = 1;
    flash.target = 0;
    input.classList.add('lg-hot');
    paint();
    kick();
  });
  input.addEventListener('pointermove', e => {
    if (!down) return;
    stretch.target = clamp((e.clientX - lastX) * 0.05, -0.4, 0.4);
    lastX = e.clientX;
    kick();
  });
  const release = () => {
    if (!down) return;
    down = false;
    press.target = 1;
    stretch.target = 0;
    kick();
  };
  input.addEventListener('pointerup', release);
  input.addEventListener('pointercancel', release);
  const sys = dt => {
    if (!down && press.settled() && stretch.settled() && flash.x <= 0.01) {
      input.style.removeProperty('--ks');
      input.style.removeProperty('--ky');
      input.style.removeProperty('--flash');
      input.classList.remove('lg-hot');
      return false;
    }
    if (calm()) {
      press.x = 1;
      stretch.x = 0;
      flash.x = 0;
      paint();
      return down;
    }
    press.step(dt);
    stretch.step(dt);
    flash.step(dt);
    if (!down) stretch.target *= 0.02;
    paint();
    return true;
  };
  sys.el = input;
  systems.push(sys);
}

// Navigation has one shared lens. Never attach a second lens to its
// buttons or to copies drawn by the library.
// List entries use buttons for keyboard navigation. Their text, unread
// markers and thumbnails need the original theme, including in dialogs.
const LIST_ENTRY = [
  '.chat-item', '.story-bubble', '.search-thumb', '.forward-item', '.topic-row',
  '.settings-row', '.setting-row', '.device-row', '.cp-row', '.tgp-row',
  '[role="listitem"]'
].join(',');
const CONTROL = `button:not(${LIST_ENTRY}), a.btn, a.primary, a.secondary, a.icon-button, input[type="button"], input[type="submit"], input[type="reset"]`;
const SAMPLE = '.studio-swatch,.studio-color,.sc-dot,.theme-card,.wp-tile,.pattern-item,.pe-look,.story-tile,.tgp-tile,.msg-avatar,.tgp-avatar,.account';
const buttons = new Map();
const observed = new Set();
const visible = new Set();
let optics, viewport;

function syncButtons() {
  const useGlass = glassButtonsEnabled();
  if (useGlass && !viewport && typeof IntersectionObserver === 'function') {
    viewport = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting && observed.has(target)) visible.add(target);
        else visible.delete(target);
      }
      paintButtons();
    });
  }
  const targets = new Set();
  if (enabled()) {
    for (const el of document.querySelectorAll(CONTROL)) {
      if (el.closest('.nav, lg-layer, .lg-ink, .lg-bent')) continue;
      targets.add(el);
      el.classList.add('ci-glass-control');
      const sample = el.matches(SAMPLE);
      el.classList.toggle('ci-glass-sample', sample);
      // Inputs cannot contain layers, and editable regions own their DOM.
      if (!useGlass || sample || el instanceof HTMLInputElement || el.isContentEditable) {
        if (el.matches(PRESS)) trackPress(el);
        continue;
      }
      if (!observed.has(el)) {
        observed.add(el);
        if (viewport) viewport.observe(el);
        else visible.add(el);
      }
    }
  }
  for (const el of observed) {
    if (useGlass && targets.has(el) && !el.matches(SAMPLE)) continue;
    viewport?.unobserve(el);
    observed.delete(el);
    visible.delete(el);
  }
  for (const el of document.querySelectorAll('.ci-glass-control')) {
    if (!targets.has(el)) el.classList.remove('ci-glass-control', 'ci-glass-sample');
  }
  paintButtons();
}

function paintButtons() {
  for (const [el, lib] of buttons) {
    if (visible.has(el) && el.isConnected) continue;
    lib.glass.remove(el);
    buttons.delete(el);
  }
  if (!visible.size || !glassButtonsEnabled()) return;
  if (optics === undefined) {
    optics = null;
    loadGlass().then(lib => { optics = lib; if (lib) paintButtons(); });
    return;
  }
  if (!optics) return;
  for (const el of visible) {
    if (buttons.has(el) || !el.isConnected) continue;
    try {
      optics.glass(el, {type: 'button', bezel: 9, depth: 16, blur: 1.5, tint: 'var(--ci-button-tint)'});
      buttons.set(el, optics);
    } catch { optics.glass.remove(el); }
  }
}

let scanQueued = false;
function scan() {
  scanQueued = false;
  if (!document.body) return;
  syncButtons();
  if (!enabled()) return;
  document.querySelectorAll(SWITCH).forEach(node => { if (node instanceof HTMLInputElement) bindSwitch(node); });
  document.querySelectorAll('input[type=range]').forEach(node => { if (node instanceof HTMLInputElement) bindRange(node); });
}

function scheduleScan() {
  if (scanQueued) return;
  scanQueued = true;
  frame(scan);
}

let started = false;
export function installLiquidGlass() {
  if (started || !document.body) return;
  started = true;
  reduceQuery?.addEventListener?.('change', scheduleScan);
  globalThis.matchMedia?.('(forced-colors: active)')?.addEventListener?.('change', scheduleScan);
  const rootObs = new MutationObserver(records => {
    const useful = records.some(r => {
      if (r.target.closest?.('lg-layer')) return false;
      const selector = CONTROL + ',' + SWITCH + ',input[type=range],.ci-glass-control';
      return [...r.addedNodes, ...r.removedNodes].some(node =>
        node.nodeType === 1 && node.localName !== 'lg-layer' &&
        (node.matches(selector) || node.querySelector(selector)));
    });
    if (useful) scheduleScan();
  });
  rootObs.observe(document.body, {childList: true, subtree: true});
  new MutationObserver(scheduleScan).observe(document.body, {attributes: true, attributeFilter: ['class']});
  scan();
}
