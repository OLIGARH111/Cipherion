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

let watching = false;
export function installGlassNav(app, load = loadGlass) {
  if (watching || !canMount()) return;
  watching = true;
  let mounted, previous, queued = false;
  const unmount = () => {
    if (!mounted) return;
    const {nav, lib, backdrop} = mounted;
    lib.glass.remove(nav);
    nav.classList.remove('ci-glass-nav');
    backdrop?.remove();
    mounted = null;
  };
  const shouldMount = nav => nav?.isConnected && available()
    && !document.body.classList.contains('nav-filled');
  const sync = async () => {
    queued = false;
    const nav = app.querySelector('.rail > .nav');
    if (nav !== mounted?.nav || !shouldMount(nav)) unmount();
    if (mounted || !shouldMount(nav) || previous === nav) return;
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
      backdrop.src = new URL('./glass-nav-backdrop.svg', import.meta.url).href;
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
