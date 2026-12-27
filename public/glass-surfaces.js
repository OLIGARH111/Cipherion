// Upstream optics are decoration, not a second source of navigation state.
let modulePromise;
export const loadGlass = () => modulePromise ??= import(new URL('./liquid-glass-vendor.js', import.meta.url).href).catch(() => null);
export const glassEnabled = () => document.body.classList.contains('glass-ui');
const media = query => globalThis.matchMedia?.(query);
const glowAllowed = () => !document.body.classList.contains('no-motion')
  && !media('(prefers-reduced-motion: reduce)')?.matches
  && !media('(forced-colors: active)')?.matches;
const canMount = () => typeof ResizeObserver === 'function' && typeof MutationObserver === 'function'
  && typeof globalThis.requestAnimationFrame === 'function';
const available = () => glassEnabled() && glowAllowed() && canMount();

// iOS WebKit's copy engine only uses the loupe while it is moving. Restore the
// original persistent, spring-driven Cipherion lens on Apple touch devices.
export function appleTouch(nav = globalThis.navigator) {
  return /iPhone|iPad|iPod/.test(nav?.userAgent || '')
    || (/Mac/.test(nav?.platform || '') && nav?.maxTouchPoints > 1);
}
const calmLens = () => document.body.classList.contains('no-motion')
  || !!media('(prefers-reduced-motion: reduce)')?.matches;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
class LensSpring {
  constructor(x, k, d) { Object.assign(this, {x, v: 0, target: x, k, d}); }
  step(dt) {
    this.v += ((this.target - this.x) * this.k - this.v * this.d) * dt;
    this.x += this.v * dt;
  }
  settled() { return Math.abs(this.x - this.target) < .015 && Math.abs(this.v) < .04; }
  jump() { this.x = this.target; this.v = 0; }
}
function mountAppleLens(nav) {
  const lens = document.createElement('div');
  lens.className = 'lg-lens';
  lens.setAttribute('aria-hidden', 'true');
  lens.innerHTML = '<div class="lg-lens-clone"></div><div class="lg-shine"></div><div class="lg-rim"></div>';
  nav.prepend(lens);
  nav.classList.add('ci-apple-lens');
  const clone = lens.querySelector('.lg-lens-clone'), shine = lens.querySelector('.lg-shine');
  const x = new LensSpring(0, 420, 26), y = new LensSpring(0, 420, 26);
  const press = new LensSpring(1, 460, 16), flash = new LensSpring(0, 70, 12);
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
    [x,y,press,flash].forEach(spring => spring.step(dt));
    const velocity = Math.abs(x.v) >= Math.abs(y.v) ? x.v : y.v;
    stretch += (clamp(velocity * .0036, -.42, .42) - stretch) * Math.min(1, dt * 16);
    paint();
    if (![x,y,press,flash].every(spring => spring.settled()) || Math.abs(stretch) > .01)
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
    // Only the bar's icons and labels are replicated, never chat content.
    clone.replaceChildren(...buttons.map(b => {
      const r = b.getBoundingClientRect(), copy = document.createElement('div');
      copy.className = 'lg-clone-tab' + (b === active ? ' active' : '');
      Object.assign(copy.style, {left: r.left-left+'px', top: r.top-top+'px', width:r.width+'px', height:r.height+'px'});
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
    if (records.some(r => r.target !== lens && !lens.contains(r.target))) rebuild();
  });
  observer.observe(nav, {childList:true, subtree:true, attributes:true, attributeFilter:['class','aria-current']});
  const resize = new ResizeObserver(rebuild);
  resize.observe(nav);
  rebuild();
  return {refresh:rebuild, remove() {
    disposed = true;
    if (frameId !== null) cancelAnimationFrame(frameId);
    observer.disconnect(); resize.disconnect();
    nav.removeEventListener('pointerdown',down);
    nav.removeEventListener('pointerup',up);
    nav.removeEventListener('pointercancel',up);
    nav.classList.remove('ci-apple-lens');
    lens.remove();
  }};
}

let watching = false;
export function installGlassNav(app, load = loadGlass) {
  if (watching || !canMount()) return;
  watching = true;
  let mounted, previous, queued = false;
  const unmount = () => {
    if (!mounted) return;
    const {nav, lib, backdrop, legacy} = mounted;
    if (legacy) legacy.remove();
    else lib.glass.remove(nav);
    nav.classList.remove('ci-glass-nav');
    backdrop?.remove();
    mounted = null;
  };
  const shouldMount = nav => nav?.isConnected && glassEnabled() && canMount()
    && (appleTouch() ? !media('(forced-colors: active)')?.matches : glowAllowed())
    && !document.body.classList.contains('nav-filled');
  const sync = async () => {
    queued = false;
    const nav = app.querySelector('.rail > .nav');
    if (nav !== mounted?.nav || !shouldMount(nav)) unmount();
    if (mounted) { mounted.legacy?.refresh(); return; }
    if (!shouldMount(nav) || previous === nav) return;
    if (appleTouch()) { mounted = {nav, legacy: mountAppleLens(nav)}; return; }
    previous = nav;
    const lib = await load();
    if (previous === nav) previous = null;
    if (!lib || mounted || !shouldMount(nav) || app.querySelector('.rail > .nav') !== nav) return;
    // Safari, Firefox and Android with WebGL get a small decorative image to refract,
    // never a DOM clone of the workspace or of the user's messages.
    const picture = lib.config.engine !== 'live' || /Android/.test(navigator.userAgent);
    let backdrop;
    if (picture) {
      backdrop = document.createElement('img');
      backdrop.className = 'ci-glass-backdrop';
      backdrop.alt = '';
      backdrop.setAttribute('aria-hidden', 'true');
      backdrop.decoding = 'async';
      backdrop.src = '/glass-nav-backdrop.svg';
      nav.before(backdrop);
    }
    nav.classList.add('ci-glass-nav');
    try {
      lib.glass(nav, {type: 'tabs', source: backdrop, drop: {kind: 'loupe'}});
      mounted = {nav, lib, backdrop};
    } catch {
      lib.glass.remove(nav);
      nav.classList.remove('ci-glass-nav');
      backdrop?.remove();
    }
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
  return available() && !!el.offsetHeight && el.matches('.conversation-header,.conversation-title,.composer-field')
    // Without live refraction the existing clear glass stays on chat surfaces.
    && /Chrom(e|ium)\//.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
    && globalThis.CSS?.supports('backdrop-filter', 'url(#a)');
}
