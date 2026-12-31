// Shared Liquid Glass runtime: quality tiers, springs, refraction maps.
// Decoration only. Navigation state, chat data and auth stay in the app.

const media = query => globalThis.matchMedia?.(query);

export const glassEnabled = () => !!document.body?.classList.contains('glass-ui');

export const calmMotion = () => !!document.body?.classList.contains('no-motion')
  || !!media('(prefers-reduced-motion: reduce)')?.matches;

export const reducedTransparency = () => !!media('(prefers-reduced-transparency: reduce)')?.matches;

export const forcedColors = () => !!media('(forced-colors: active)')?.matches;

export function canBackdrop() {
  return !!(globalThis.CSS?.supports?.('backdrop-filter', 'blur(2px)')
    || globalThis.CSS?.supports?.('-webkit-backdrop-filter', 'blur(2px)'));
}

// Chromium can put an SVG filter in backdrop-filter. Safari cannot.
export function canSvgBackdrop() {
  try { return /Chrom(e|ium)\//.test(navigator.userAgent) && !!globalThis.CSS?.supports?.('backdrop-filter', 'url(#lg-refract)'); }
  catch { return false; }
}

export function isSafari() {
  const ua = navigator.userAgent || '';
  return /Safari/i.test(ua) && !/Chrom(e|ium)|CriOS|FxiOS|EdgiOS|OPiOS|Android/i.test(ua);
}

export function isChromium() {
  const ua = navigator.userAgent || '';
  return /Chrom(e|ium)\//.test(ua) && !/Edg\//.test(ua);
}

export function weakDevice() {
  const nav = navigator;
  if (nav.connection?.saveData) return true;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 2) return true;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2) return true;
  return false;
}

export function readGlassPrefs(settings = {}) {
  return {
    glass: settings.glass !== false,
    glassLite: settings.glassLite === true,
    noMotion: settings.animations === false
  };
}

/** @returns {'off'|'solid'|'lite'|'full'} */
export function glassQuality(settings) {
  const prefs = settings ? readGlassPrefs(settings) : {
    glass: glassEnabled(),
    glassLite: !!document.body?.classList.contains('glass-lite-user'),
    noMotion: !!document.body?.classList.contains('no-motion')
  };
  if (!prefs.glass) return 'off';
  if (forcedColors() || reducedTransparency() || !canBackdrop()) return 'solid';
  if (prefs.glassLite || weakDevice()) return 'lite';
  return 'full';
}

export function syncGlassQuality(settings = {}) {
  const body = document.body;
  if (!body) return 'off';
  const prefs = readGlassPrefs(settings);
  body.classList.toggle('glass-ui', prefs.glass);
  body.classList.toggle('glass-lite-user', prefs.glassLite);
  const quality = glassQuality(settings);
  body.classList.toggle('glass-full', quality === 'full');
  body.classList.toggle('glass-lite', quality === 'lite');
  body.classList.toggle('glass-solid', quality === 'solid' || quality === 'off');
  body.dataset.glassQuality = quality;
  body.dataset.glassEngine = quality === 'full' && canSvgBackdrop() ? 'svg' : quality === 'full' ? 'safari' : quality;
  return quality;
}

export const opticsAllowed = () => glassQuality() === 'full' && !calmMotion();
export const refractionAllowed = () => glassQuality() === 'full' && canSvgBackdrop();

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export class Spring {
  constructor(x, k, d) { Object.assign(this, {x, v: 0, target: x, k, d}); }
  step(dt) {
    this.v += ((this.target - this.x) * this.k - this.v * this.d) * dt;
    this.x += this.v * dt;
  }
  settled() { return Math.abs(this.x - this.target) < .015 && Math.abs(this.v) < .04; }
  jump() { this.x = this.target; this.v = 0; }
}

const maps = new Map();

// Displacement map for a rounded rectangle: red/green store sideways look-up.
// Flat in the middle, bending over the bezel like a thick lens.
export function displacementMap(w, h, r, bezel) {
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
        const len = Math.hypot(qx, qy) || 1e-6;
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
      const k = 1 - Math.sqrt(Math.max(0, 1 - t * t));
      const i = (y * w + x) * 4;
      img.data[i] = Math.round(127.5 * (1 - gx * k));
      img.data[i + 1] = Math.round(127.5 * (1 - gy * k));
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  if (maps.size > 48) maps.clear();
  maps.set(key, url);
  return url;
}

const NS = 'http://www.w3.org/2000/svg';
let defs = null;
let serial = 0;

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

const channel = row => {
  const m = ['0 0 0 0 0', '0 0 0 0 0', '0 0 0 0 0', '0 0 0 1 0'];
  m[row] = ['1 0 0 0 0', '0 1 0 0 0', '0 0 1 0 0'][row];
  return m.join(' ');
};

export function applyRefraction(el, {strength} = {}) {
  if (!el || !refractionAllowed()) {
    releaseRefraction(el);
    return false;
  }
  const rect = el.getBoundingClientRect();
  const w = Math.round(rect.width), h = Math.round(rect.height);
  if (w < 8 || h < 8) return false;
  const half = Math.min(w, h) / 2;
  const raw = getComputedStyle(el).borderTopLeftRadius || '0';
  const r = Math.min(half, raw.includes('%') ? half : parseFloat(raw) || 0);
  const bezel = Math.max(6, Math.min(22, half * 0.85));
  const scale = (strength ?? Math.min(16, bezel * 0.7)) * 2;
  const sig = `${w}x${h}r${Math.round(r)}s${scale.toFixed(1)}`;
  if (el._lgSig === sig) return true;
  const url = displacementMap(w, h, Math.round(r), bezel);
  if (!url) return false;
  el._lgSig = sig;
  const id = el._lgId || (el._lgId = `lg-refract-${++serial}`);
  let filter = ensureDefs().querySelector(`#${id}`);
  if (!filter) {
    filter = document.createElementNS(NS, 'filter');
    filter.id = id;
    defs.append(filter);
  }
  for (const [k, v] of Object.entries({
    x: 0, y: 0, width: w, height: h,
    filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB'
  })) filter.setAttribute(k, v);
  filter.innerHTML =
    `<feImage href="${url}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
    [[1.08, 0, 'r'], [1, 1, 'g'], [0.92, 2, 'b']].map(([f, row, name]) =>
      `<feDisplacementMap in="SourceGraphic" in2="map" scale="${(scale * f).toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="d${name}"/>` +
      `<feColorMatrix in="d${name}" type="matrix" values="${channel(row)}" result="${name}"/>`).join('') +
    '<feComposite in="r" in2="g" operator="arithmetic" k2="1" k3="1" result="rg"/>' +
    '<feComposite in="rg" in2="b" operator="arithmetic" k2="1" k3="1"/>';
  el.style.setProperty('--lg-filter', `url(#${id}) saturate(1.55) brightness(1.05)`);
  el.classList.add('lg-refract');
  return true;
}

export function releaseRefraction(el) {
  if (!el) return;
  el.style.removeProperty('--lg-filter');
  if (el.classList.contains('lg-refract')) el.classList.remove('lg-refract');
  if (el._lgId) defs?.querySelector(`#${el._lgId}`)?.remove();
  el._lgId = el._lgSig = undefined;
}

export {clamp};
