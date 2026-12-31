#!/usr/bin/env bash
# Cipherion PR 88, commit 3e12989f7b3fe07a800f67836410e645db512642
# Run with bash from the Cipherion checkout. Pass rollback to reverse PR 88.
set -euo pipefail
umask 077
release=$PWD
cd -P .
app=$PWD
command -v flock >/dev/null
exec 8<.
flock -n 8 || { echo "Another update is running"; exit 1; }
[[ -d public && ! -L public ]] || { echo "Unexpected public directory"; exit 1; }
for tool in sha256sum curl cp mv mktemp; do command -v "$tool" >/dev/null; done
files=(public/app.js public/chat-ui.js public/clear-glass.js public/glass-surfaces.css public/glass-surfaces.js public/liquid-glass-core.js public/liquid-glass-vendor.js public/liquid-glass.css)
for f in "${files[@]}"; do
  [[ -f $f && ! -L $f && $(stat -c %h "$f") = 1 ]] || { echo "Unexpected file: $f"; exit 1; }
done
before=bfca29d592bd
after=287f23df6cdd
reverse=()
case ${1:-apply} in
  apply) ;;
  rollback) reverse=(-R); before=287f23df6cdd; after=bfca29d592bd ;;
  *) echo "Use apply or rollback"; exit 2 ;;
esac
check_files() {
 if [[ $1 == bfca29d592bd ]]; then
   sha256sum --quiet -c - <<'OLD'
10a5cc30bd7f8cd5cd0d1ba6fa1d3f094e36d4108ca74f7655440f844f65ed2f  public/app.js
0d1938253ef178f35d0d5fff8dd09d4811ea9903bbdb4103ea15f4ffcc5898a0  public/chat-ui.js
94f70925aecbfdef5b6a195e15e2a9b353ba8c8735a9182b8bac09a9eb1ecf04  public/clear-glass.js
07a87090d50ea5cf1294206f6abf525bb5977663095f6f6ebb401362baea6f46  public/glass-surfaces.css
c5751498655cde8b546df9faafe54992e33d9a56da5bfb37d0f46d8b6cad5896  public/glass-surfaces.js
46fbbda124dede39777e9d1117f3e42c6f423a3e32c02222bba617911ead2a81  public/liquid-glass-core.js
8313a63741a6c86f222658f34ca2955af5412ae923d695c91b5e83f8405e5ec4  public/liquid-glass-vendor.js
6834b0b17779022a519bf2ac86e7caf7d7d0b80f0111ba18a48530ca73d5d747  public/liquid-glass.css
OLD
 else
   sha256sum --quiet -c - <<'NEW'
325ce115ce063bc71c39eb60d48aaaa73de9a742f3384a1220db859318696987  public/app.js
5b9cc0748bc1a309f883fd602baa352a8b959ff72efb0d1d929fea242c023a1d  public/chat-ui.js
13d2e562145ea69449067191ac01996c9b171ac105ea39f0d2fa0ec5e9d133f8  public/clear-glass.js
d0bf029680b864c4308b1b79aebd6c21aebeea275c2aeb67415838be60b394e2  public/glass-surfaces.css
e0391a3046a9c06e6fa9e8d476ec23e647fda1aed8241e70a738f98fcb51fee8  public/glass-surfaces.js
2783c47fd850ee0db400ac91a9041bd56b4c7b9ee1fe4a5ff40d0929088decd0  public/liquid-glass-core.js
826933b7b3a12791e595f1dc0b37f22b2b20f600018413428f03283d4d296cba  public/liquid-glass-vendor.js
38790d4e25fc5763e45b69092a0aefe490add8254616c3a21c6ae75a89abb3bd  public/liquid-glass.css
NEW
 fi
}
check_site() {
 local page health
 page=$(curl -fsS --max-time 12 -H 'Cache-Control: no-cache' https://cipherion.ru/) || return 1
 [[ $page == *"/v/$1/boot.js"* ]] || return 1
 health=$(curl -fsS --max-time 10 https://cipherion.ru/health) || return 1
 [[ $health == *'"ok":true'* && $health == *'"database":"up"'* ]]
}
if check_files "$after" >/dev/null 2>&1 && check_site "$after"; then
 echo "Already installed: $after"
 exit 0
fi
check_files "$before"
if [[ ${1:-apply} == apply ]]; then
 check_site "$before" || { echo 'Unexpected site version or health. No changes.'; exit 1; }
fi
backup=$(mktemp -d "$(dirname "$release")/backup-glass88.XXXXXXXX")
echo "Backup: $backup/original"
mkdir "$backup/original" "$backup/stage"
cp -a --parents "${files[@]}" "$backup/original/"
cp -a "$backup/original/public" "$backup/stage/"
cat >"$backup/frontend.diff" <<'END_CIPHERION_PATCH'
diff --git a/public/app.js b/public/app.js
index 9931a20..67ba351 100644
--- a/public/app.js
+++ b/public/app.js
@@ -139,7 +139,7 @@ function shell(){const me=avatar(state.user.name,state.user.avatar);app.innerHTM
   bindNav();
   syncGlassQuality(state.settings);installGlassNav(app);mountMiniPlayer();
   // Hold any menu item (right-click on a computer) to choose and reorder the sections.
-  {const nav=$('.nav'),open=()=>{if(!$('#modal').open)guard(()=>navSettingsDialog(state,saveSettings))();};longPress(nav,'[data-tab]',open,500);nav.addEventListener('contextmenu',e=>{if(e.target.closest('[data-tab]')){e.preventDefault();open();}});}
+  {const nav=$('.nav'),open=()=>{if(!$('#modal').open)guard(()=>navSettingsDialog(state,saveSettings))();};longPress(nav,'[data-tab]',open,500,5);nav.addEventListener('contextmenu',e=>{if(e.target.closest('[data-tab]')){e.preventDefault();open();}});}
   document.querySelectorAll('.account').forEach(el=>el.onclick=()=>mainMenu(el));$('#new-chat').onclick=()=>newChat();$('#chat-search').oninput=searchInput;
   $('#open-search').onclick=()=>openSearch();$('#close-search').onclick=()=>closeSearch();
   $('#chat-search').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(e.target.value){e.target.value='';searchInput();}else closeSearch();}else if(e.key==='Enter'){e.preventDefault();$('.chat-list [data-chat]')?.click();}};
diff --git a/public/chat-ui.js b/public/chat-ui.js
index 075ae90..8209c69 100644
--- a/public/chat-ui.js
+++ b/public/chat-ui.js
@@ -112,7 +112,7 @@ if (typeof document !== 'undefined') {
 
 // ---------- Long press (touch) ----------
 // Calls handler(event, target) after holding a finger still; suppresses the following click.
-export function longPress(root, selector, handler, delay = 450) {
+export function longPress(root, selector, handler, delay = 450, tolerance = 10) {
   let timer, start, target, fired = false;
   const cancel = () => { clearTimeout(timer); timer = null; };
   root.addEventListener('pointerdown', e => {
@@ -122,7 +122,7 @@ export function longPress(root, selector, handler, delay = 450) {
     cancel();
     timer = setTimeout(() => { fired = true; navigator.vibrate?.(12); handler({clientX: start.x, clientY: start.y}, target); }, delay);
   });
-  root.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel(); });
+  root.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > tolerance) cancel(); });
   root.addEventListener('pointerup', cancel);
   root.addEventListener('pointercancel', cancel);
   root.addEventListener('click', e => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
diff --git a/public/clear-glass.js b/public/clear-glass.js
index 792650a..c7bae4d 100644
--- a/public/clear-glass.js
+++ b/public/clear-glass.js
@@ -30,7 +30,7 @@ function renderIsland(el) {
     try {
       const source = [...(el.closest('.conversation')?.querySelectorAll('.messages') || [])].find(node => !node.closest('lg-layer'));
       lib.glass(el, {
-        type: 'panel', blur: 0.12, depth: 18, bezel: 8, shine: 0.62, rainbow: 0.35,
+        type: 'panel', blur: 0.12, depth: 18, bezel: 8, shine: 0.62, rainbow: 0.15,
         ...(source ? {source} : {}),
         tint: 'color-mix(in srgb, var(--bg) 28%, transparent)'
       });
diff --git a/public/glass-surfaces.css b/public/glass-surfaces.css
index e65189c..1e18882 100644
--- a/public/glass-surfaces.css
+++ b/public/glass-surfaces.css
@@ -3,15 +3,6 @@
 
 body.glass-ui .nav {
   --glass-accent: var(--accent);
-  --glass-blur: 0.2;
-  --glass-bezel: 10;
-  --glass-depth: 22;
-  --glass-shine: .7;
-  --glass-rainbow: .45;
-  --glass-drop-stretch: 1;
-  --glass-drop-frost: .08;
-  --glass-drop-veil: .18;
-  --glass-drop-zoom: 1.12;
 }
 body.glass-ui:not(.nav-filled) .nav:not(.lg-tabs) > button.active {
   background: color-mix(in srgb, var(--accent) 15%, transparent);
@@ -23,20 +14,52 @@ body.glass-ui .nav.lg-tabs {
   background: transparent !important;
   border-color: transparent;
   border-radius: 999px;
-  --glass-tint: color-mix(in srgb, var(--bg) 46%, transparent);
-  --glass-pill: color-mix(in srgb, var(--accent) 34%, transparent);
+  --glass-tint: color-mix(in srgb, var(--bg) 60%, transparent);
+  --glass-pill: color-mix(in srgb, var(--accent) 18%, transparent);
   -webkit-backdrop-filter: none !important;
   backdrop-filter: none !important;
   box-shadow: 0 8px 22px rgba(0, 0, 0, .16);
 }
 body.glass-ui .nav.lg-tabs::before { content: none; }
+body.glass-ui .nav.lg-tabs > .lg-pane > .lg-tint {
+  background: var(--glass-tint) !important;
+  -webkit-backdrop-filter: blur(5px) saturate(135%);
+  backdrop-filter: blur(5px) saturate(135%);
+}
 body.glass-ui .lg-bent {
   overflow: hidden;
   border-radius: inherit;
 }
-/* Safari cannot bend the live page. Frost the pane, keep the rim, and never
-   show a cloned page inside the glass. */
-body.glass-ui[data-glass-engine="safari"] .lg-bent,
+/* Filter the wallpaper and reflected accent in local coordinates on WebKit.
+   The live page remains visible through the translucent pane. */
+.nav.lg-tabs .ci-optical-source {
+  background-image: var(--wallpaper, none),
+    repeating-linear-gradient(117deg, transparent 0 34px, #fff5 38px, transparent 45px 82px),
+    radial-gradient(ellipse at 42% 100%, var(--accent), transparent 68%);
+  background-size: 100vw 100vh, 100vw 100%, 100vw 100%;
+  background-position: var(--ci-x) bottom;
+  opacity: .30;
+}
+body.glass-ui[data-glass-engine="safari"] .nav.lg-tabs .lg-view {
+  -webkit-backdrop-filter: none !important;
+  backdrop-filter: none !important;
+}
+.nav.lg-tabs .lg-drop::before,
+body.glass-ui:not(.nav-filled):not(.glass-solid) .nav:not(.lg-tabs) > button.active::before {
+  content: "";
+  position: absolute;
+  inset: 0;
+  border-radius: inherit;
+  pointer-events: none;
+  background: linear-gradient(var(--ci-light,125deg), #fff5, transparent 34% 72%, #fff3),
+    color-mix(in srgb, var(--accent) 12%, transparent);
+  box-shadow: inset 0 1px 1px #fffd, inset 0 -1px 2px #fff8,
+    inset 2px -3px 6px #001c2230, 0 3px 7px #001b2526;
+}
+body.glass-ui.glass-full :is(.ci-millkivey,.ci-glass-pane) .lg-view {
+  box-shadow: inset 0 1px 1px #ffffff57, inset 0 -1px 1px #ffffff21;
+}
+body.glass-ui[data-glass-engine="safari"] .lg-bent:not(.ci-optical-source),
 body.glass-ui[data-glass-engine="safari"] .lg-ghost {
   display: none !important;
 }
@@ -58,8 +81,8 @@ body.glass-ui[data-glass-engine="safari"] .nav .lg-drop {
 }
 body.glass-ui.light .nav.ci-glass-nav,
 body.glass-ui.light .nav.lg-tabs {
-  --glass-tint: rgb(255 255 255 / .55);
-  --glass-pill: color-mix(in srgb, var(--accent) 28%, rgb(255 255 255 / .2));
+  --glass-tint: rgb(255 255 255 / .70);
+  --glass-pill: color-mix(in srgb, var(--accent) 16%, rgb(255 255 255 / .2));
   box-shadow: 0 8px 20px rgba(16, 50, 36, .10);
 }
 body:not(.light) .nav.lg-tabs {
@@ -87,18 +110,6 @@ body.glass-ui.light .nav.lg-tabs > button .nav-label {
 body.glass-ui.light .nav.lg-tabs > button svg {
   filter: drop-shadow(0 0 4px #fff) drop-shadow(0 1px 1px rgb(255 255 255 / .7));
 }
-/* The Safari copy sits inside the tab bar. Keep the copied rows on their own layout. */
-.nav .lg-bent .chat-item,
-.nav .lg-pane .chat-item {
-  flex: none;
-  width: 100%;
-  height: auto;
-  min-height: 72px;
-  flex-direction: row;
-  justify-content: flex-start;
-  border-radius: 16px;
-}
-
 body.glass-ui .cg-flow .conversation-header.lg-host,
 body.glass-ui .cg-flow .conversation-title.lg-host,
 body.glass-ui .cg-flow .composer-field.lg-host,
diff --git a/public/glass-surfaces.js b/public/glass-surfaces.js
index 8dd4d94..8f41e96 100644
--- a/public/glass-surfaces.js
+++ b/public/glass-surfaces.js
@@ -9,7 +9,8 @@ export const loadGlass = () => {
   if (glassQuality() !== 'full') return Promise.resolve(null);
   // The app bundle starts from a blob URL, which cannot resolve a root-relative import.
   // document.baseURI stays the page, so the vendor loads from this origin.
-  const href = new URL('liquid-glass-vendor.js', document.baseURI).href;
+  const boot = document.querySelector('script[src^="/v/"][src$="/boot.js"]');
+  const href = new URL('liquid-glass-vendor.js', boot?.src || document.baseURI).href;
   return modulePromise ??= import(href).catch(() => null);
 };
 export {glassEnabled, syncGlassQuality, glassQuality};
@@ -45,6 +46,10 @@ function shown(el) {
 }
 
 function sourceFor(el) {
+  if (!canSvgBackdrop() || !el) {
+    delete document.body.dataset.glassSource;
+    return null;
+  }
   const conversation = el.closest?.('.conversation');
   const messages = conversation?.querySelector('.messages') || live('.shell.show-chat .messages');
   const page = live('.workspace .settings-page, .workspace .panel-page, .workspace');
@@ -62,10 +67,10 @@ function sourceFor(el) {
         || document.body;
   // Chromium bends the live page. Safari frosts it and must not be given a copy.
   if (document.body) {
-    if (canSvgBackdrop() && source?.id) document.body.dataset.glassSource = '#' + source.id;
+    if (source?.id) document.body.dataset.glassSource = '#' + source.id;
     else delete document.body.dataset.glassSource;
   }
-  return canSvgBackdrop() ? source : null;
+  return source;
 }
 
 const TAB_LOOK = {
@@ -75,10 +80,13 @@ const TAB_LOOK = {
   depth: 22,
   gap: 8,
   shine: 0.7,
-  rainbow: 0.45,
+  rainbow: 0.16,
   saturate: 1.25,
   fixedLabels: true,
-  drop: {stretch: 1, frost: 0.08, veil: 0.18, zoom: 1.12, rainbow: 0.7, grow: 0.18}
+  drop: {
+    kind: 'loupe', persistent: true, stretch: 1.08, frost: 0.08, veil: 0.16,
+    zoom: 1.09, rainbow: 0.21, rush: 1.35, grow: 0.14, shine: 0.85
+  }
 };
 
 let watchingNav = false;
@@ -89,6 +97,7 @@ export function installGlassNav(app) {
   const unmount = () => {
     if (!mounted) return;
     mounted.lib?.glass.remove(mounted.nav);
+    delete mounted.nav.dataset.glass;
     mounted.nav.classList.remove('ci-glass-nav');
     mounted = null;
   };
@@ -112,13 +121,15 @@ export function installGlassNav(app) {
     const lib = await loadGlass();
     loading = false;
     if (!lib || !shouldMount(nav) || mounted) return;
-    if (!nav.offsetWidth || !nav.offsetHeight) { schedule(); return; }
+    if (!nav.offsetWidth || !nav.offsetHeight) return;
+    nav.dataset.glass = 'tabs';
     nav.classList.add('ci-glass-nav');
     try {
       lib.glass(nav, canSvgBackdrop() ? {...TAB_LOOK, source} : {...TAB_LOOK});
       mounted = {nav, lib, source};
     } catch {
       lib.glass.remove(nav);
+      delete nav.dataset.glass;
       nav.classList.remove('ci-glass-nav');
     }
   };
@@ -129,6 +140,7 @@ export function installGlassNav(app) {
   };
   new MutationObserver(schedule).observe(app, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
   new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['class']});
+  window.addEventListener('resize', schedule);
   media('(prefers-reduced-motion: reduce)')?.addEventListener?.('change', schedule);
   media('(forced-colors: active)')?.addEventListener?.('change', schedule);
   schedule();
@@ -143,11 +155,11 @@ const CONTROL_SEL = [
 const SURFACE_SEL = '.ctx-menu, dialog#modal, .composer-ai-panel, .incoming';
 
 let chromeWatching = false;
-const mountedChrome = new WeakMap();
+const mountedChrome = new Map();
 
 function lookFor(el) {
-  if (el.matches(SURFACE_SEL)) return {type: 'panel', blur: 0.45, bezel: 12, depth: 18, shine: 0.55, rainbow: 0.25};
-  return {type: 'button', blur: 0.12, bezel: 8, depth: 16, shine: 0.68, rainbow: 0.28};
+  if (el.matches(SURFACE_SEL)) return {type: 'panel', blur: 0.45, bezel: 12, depth: 18, shine: 0.55, rainbow: 0.12};
+  return {type: 'button', blur: 0.12, bezel: 8, depth: 16, shine: 0.68, rainbow: 0.14};
 }
 
 async function paintChrome(lib) {
@@ -167,12 +179,13 @@ async function paintChrome(lib) {
   }
 }
 
-function clearChrome() {
-  document.querySelectorAll('.ci-millkivey').forEach(el => {
-    mountedChrome.get(el)?.glass.remove(el);
+function clearChrome(all) {
+  for (const [el, lib] of mountedChrome) {
+    if (!all && el.isConnected) continue;
+    lib.glass.remove(el);
     mountedChrome.delete(el);
     el.classList.remove('ci-millkivey');
-  });
+  }
 }
 
 export function installGlassChrome() {
@@ -182,7 +195,9 @@ export function installGlassChrome() {
   let queued = false;
   const scan = () => {
     queued = false;
-    if (!fullOptics() || calmMotion()) { clearChrome(); return; }
+    const disabled = !fullOptics() || calmMotion();
+    clearChrome(disabled);
+    if (disabled) return;
     loadGlass().then(paintChrome).catch(() => {});
   };
   const schedule = () => {
@@ -190,8 +205,11 @@ export function installGlassChrome() {
     queued = true;
     (globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16)))(scan);
   };
-  new MutationObserver(schedule).observe(document.body, {childList: true, subtree: true});
+  new MutationObserver(records => {
+    if (records.some(r => !r.target.closest?.('lg-layer,svg'))) schedule();
+  }).observe(document.body, {childList: true, subtree: true});
   new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['class']});
+  window.addEventListener('resize', schedule);
   media('(prefers-reduced-motion: reduce)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
   media('(prefers-reduced-transparency: reduce)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
   media('(forced-colors: active)')?.addEventListener?.('change', () => { syncGlassQuality(); schedule(); });
diff --git a/public/liquid-glass-core.js b/public/liquid-glass-core.js
index 41943e9..d0e2e3a 100644
--- a/public/liquid-glass-core.js
+++ b/public/liquid-glass-core.js
@@ -19,7 +19,7 @@ export function canBackdrop() {
 
 // Chromium can put an SVG filter in backdrop-filter. Safari cannot.
 export function canSvgBackdrop() {
-  try { return !!globalThis.CSS?.supports?.('backdrop-filter', 'url(#lg-refract)'); }
+  try { return /Chrom(e|ium)\//.test(navigator.userAgent) && !!globalThis.CSS?.supports?.('backdrop-filter', 'url(#lg-refract)'); }
   catch { return false; }
 }
 
diff --git a/public/liquid-glass-vendor.js b/public/liquid-glass-vendor.js
index de3f62d..cd96a7b 100644
--- a/public/liquid-glass-vendor.js
+++ b/public/liquid-glass-vendor.js
@@ -464,7 +464,7 @@ function sourceOf(el, own) {
   var _a;
   // Cipherion: only Chromium can bend the live backdrop. Elsewhere a cloned
   // page stays put while the real page scrolls and shows up as ghost text.
-  if (typeof CSS !== "undefined" && !CSS.supports("backdrop-filter", "url(#a)")) return null;
+  if (config.engine !== "live") return null;
   const s = own || (((_a = el.closest("[data-glass-source]")) == null ? void 0 : _a.dataset.glassSource) ?? config.source);
   if (typeof s !== "string") return s || null;
   for (let p = s && el.parentElement; p; p = p.parentElement) {
@@ -4156,7 +4156,7 @@ var BAND = 0.46;
 var RING = 0.38;
 var Eye = class {
   /** maps: see boxLoupe. melt: a last blur that hides the single pixels. */
-  constructor({ W, H }, maps, melt) {
+  constructor({ W, H }, maps, melt, singlePass = false) {
     const id = nextId(), kids = document.createDocumentFragment(), all3 = { x: 0, y: 0, width: W + BLEED * 2, height: H + BLEED * 2 };
     const set = (tag, a) => node(tag, a, kids), matrix = (from, values, result) => set("feColorMatrix", { in: from, values, result }), alpha = (blue) => `0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${blue}`;
     const mix4 = (a, operator, b, result) => set("feComposite", { in: a, in2: b, operator, result, ...operator === "arithmetic" && { k1: 0, k2: 1, k3: 1, k4: 0 } });
@@ -4164,9 +4164,15 @@ var Eye = class {
     this.url = `url(#${id})`;
     this.scale = maps.bend.scale;
     this.el = node("filter", { id, ...all3, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" }, shelf2());
-    for (const name of ["bend", "turn"]) for (const [, , el] of pictures(maps[name], name, kids)) for (const n2 in all3) el.setAttribute(n2, all3[n2]);
+    for (const name of singlePass ? ["bend"] : ["bend", "turn"]) for (const [, , el] of pictures(maps[name], name, kids)) for (const n2 in all3) el.setAttribute(n2, all3[n2]);
     this.bent = push("SourceGraphic", "bend", "bent");
     this.taps = [];
+    // Cipherion: the local source is clipped by the view. A single Snell
+    // displacement avoids per-channel passes on software SVG renderers.
+    if (singlePass) {
+      this.el.replaceChildren(kids);
+      return;
+    }
     READINGS2.forEach(([at, ...rgb], i) => {
       if (at) this.taps.push([at, push("bent", "turn", "b" + i)]);
       matrix(at ? "b" + i : "bent", rgb.map((v, c) => [0, 1, 2, 3, 4].map((n2) => n2 === c ? +v.toFixed(4) : 0).join(" ")).join(" ") + " 0 0 0 1 0", "c" + i);
@@ -4220,7 +4226,7 @@ var Loupe = class extends Drop {
   };
   constructor(...a) {
     super(...a);
-    if (this.way === "copy") {
+    if (this.way === "copy" && !this.o.persistent) {
       this.bent.style.display = "none";
       this.piece = new Eyepiece(this);
     }
@@ -4296,7 +4302,7 @@ var Loupe = class extends Drop {
     if (!s) {
       const a = this.o, o = { ...a, bezel: Math.min(a.bezel * z, W / 2, H / 2), depth: a.depth * z, gap: a.gap * z, rainbow: a.rainbow * z }, band = o.bezel * BAND, ring = o.bezel * RING;
       const k = a.fine || Math.max(0.75, Math.min(2, dpr()) / 2);
-      s = { W, H, R, o, z: 1, key, pad: BLEED, band, ring, out: -bendTable(o).at(ring), lens: this.way === "live" ? new Eye({ W, H }, boxLoupe(W, H, R, o, band, k, BLEED), Math.max(0.4, a.melt / dpr())) : null, light: boxLight(W, H, R, a, dpr(), true) };
+      s = { W, H, R, o, z: 1, key, pad: BLEED, band, ring, out: -bendTable(o).at(ring), lens: this.way === "live" || this.o.persistent ? new Eye({ W, H }, boxLoupe(W, H, R, o, band, k, BLEED), Math.max(0.4, a.melt / dpr()), this.way !== "live") : null, light: boxLight(W, H, R, a, dpr(), true) };
       this.shapes.set(key, s);
       if (this.shapes.size > 40) {
         const [old] = this.shapes.keys();
@@ -4321,13 +4327,26 @@ var Loupe = class extends Drop {
     if (s.lens) {
       this.bent.style.inset = -BLEED + "px";
       this.view.classList.add("lg-shaped");
-      setBackdrop(this.bent, s.lens.url);
+      if (this.way === "live") setBackdrop(this.bent, s.lens.url);
+      else {
+        // Cipherion: filter only the local material, never a DOM copy.
+        this.view.classList.remove("lg-shaped");
+        this.bent.classList.add("ci-optical-source");
+        this.bent.style.filter = s.lens.url;
+      }
     }
   }
   draw() {
     var _a, _b, _c, _d, _e;
     if (!this.placed) return;
-    const { box, k, s } = this.put(), { piece, inks } = this, up = k > 4e-3, hue = s.o.rainbow * k * (1 + (this.o.rush - 1) * this.rush);
+    const { box, k: lift, s } = this.put();
+    // Keep optical strength separate from spring lift and its rest callback.
+    const k = this.o.persistent ? 0.72 + 0.28 * lift : lift;
+    if (this.o.persistent) {
+      this.el.style.setProperty("--ci-x", (-box.x).toFixed(1) + "px");
+      this.el.style.setProperty("--ci-light", (box.x * 0.31 + 112).toFixed(1) + "deg");
+    }
+    const { piece, inks } = this, up = k > 4e-3, hue = s.o.rainbow * k * (1 + (this.o.rush - 1) * this.rush);
     const drawn = !!piece && (up || !!this.inked) && (((_a = this.pane) == null ? void 0 : _a.bed) ? this.pane.bed.sees : piece.ready), seen = up || drawn;
     if (seen !== this.seen || drawn !== this.lit) {
       if (seen && !this.seen) this.paints = null;
diff --git a/public/liquid-glass.css b/public/liquid-glass.css
index d093787..978307e 100644
--- a/public/liquid-glass.css
+++ b/public/liquid-glass.css
@@ -15,7 +15,7 @@ input.lg-hot{transition:none!important}
   transform:translateX(var(--kx)) scale(var(--ks),var(--ky));
   background:
     radial-gradient(circle at 32% 28%,rgba(255,255,255,var(--flash)),transparent 60%),
-    linear-gradient(180deg,#fff,rgba(255,255,255,.62));
+    linear-gradient(138deg,#fff 5%,rgba(255,255,255,.68) 52%,rgba(255,255,255,.92));
   -webkit-backdrop-filter:blur(8px) saturate(1.6);
   backdrop-filter:blur(8px) saturate(1.6);
   box-shadow:inset 0 1px 0 #fff,inset 0 -5px 8px rgba(255,255,255,.35),0 2px 6px rgba(0,0,0,.22);
END_CIPHERION_PATCH
(
 cd "$backup/stage"
 if command -v git >/dev/null; then
   GIT_CEILING_DIRECTORIES="$backup" git apply "${reverse[@]}" "$backup/frontend.diff"
 else
   patch -f -F 0 -p1 "${reverse[@]}" <"$backup/frontend.diff"
 fi
 check_files "$after"
)
work=$(mktemp -d "$app/.ci-glass88.XXXXXXXX")
mkdir "$work/restore" "$work/update"
cp -a "$backup/original/public" "$work/restore/"
cp -a "$backup/original/public" "$work/update/"
for f in "${files[@]}"; do cat "$backup/stage/$f" >"$work/update/$f"; done
(cd "$work/update"; check_files "$after")
check_files "$before"
[[ $(readlink -f "$release") == "$app" ]]
cleanup() {
 for f in "${files[@]}"; do
   rm -f -- "$work/restore/$f" "$work/update/$f"
 done
 rmdir "$work/"{restore,update}/public "$work/"{restore,update} "$work"
}
restore() {
 trap - EXIT HUP INT TERM
 echo "Update failed. Restoring from $backup/original"
 for f in "${files[@]}"; do mv -fT "$work/restore/$f" "$f"; done
 check_files "$before"
 cleanup
 exit 1
}
trap restore EXIT
trap 'exit 1' HUP INT TERM
for f in "${files[@]}"; do mv -fT "$work/update/$f" "$f"; done
check_files "$after"
if [[ ${1:-apply} == apply ]]; then
 ok=0
 for n in 1 2 3 4; do
   sleep 3
   if check_site "$after"; then ok=1; break; fi
 done
 [[ $ok == 1 ]] || { echo 'New version not visible or unhealthy'; exit 1; }
fi
trap - EXIT HUP INT TERM
cleanup
echo "OK: $after"
