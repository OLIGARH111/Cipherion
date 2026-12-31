#!/usr/bin/env bash
# Cipherion PR 89, commit fa5e2dec00fb4d3258132680eb88fe8474134e5c
# Run with bash from the Cipherion checkout. Pass rollback to reverse PR 89.
set -euo pipefail
umask 077
release=$PWD
cd -P .
app=$PWD
command -v flock >/dev/null
exec 8<.
flock -n 8 || { echo "Another update is running"; exit 1; }
[[ -d public && ! -L public ]] || { echo "Unexpected public directory"; exit 1; }
for tool in sha256sum curl cp mv mktemp stat readlink; do command -v "$tool" >/dev/null; done
files=(public/clear-glass.js public/glass-surfaces.css public/glass-surfaces.js public/liquid-glass-vendor.js)
for f in "${files[@]}"; do
  [[ -f $f && ! -L $f && $(stat -c %h "$f") = 1 ]] || { echo "Unexpected file: $f"; exit 1; }
done
before=287f23df6cdd
after=5f5f35d062e2
reverse=()
case ${1:-apply} in
  apply) ;;
  rollback) reverse=(-R); before=5f5f35d062e2; after=287f23df6cdd ;;
  *) echo "Use apply or rollback"; exit 2 ;;
esac
check_files() {
 if [[ $1 == 287f23df6cdd ]]; then
   sha256sum --quiet -c - <<'OLD'
13d2e562145ea69449067191ac01996c9b171ac105ea39f0d2fa0ec5e9d133f8  public/clear-glass.js
d0bf029680b864c4308b1b79aebd6c21aebeea275c2aeb67415838be60b394e2  public/glass-surfaces.css
e0391a3046a9c06e6fa9e8d476ec23e647fda1aed8241e70a738f98fcb51fee8  public/glass-surfaces.js
826933b7b3a12791e595f1dc0b37f22b2b20f600018413428f03283d4d296cba  public/liquid-glass-vendor.js
OLD
 else
   sha256sum --quiet -c - <<'NEW'
04676590045e056f45e5ac67e9d7d29401f7a167b4ca5427920f8d68fb9f53ab  public/clear-glass.js
fa9fd92961e8336ea6f0273f8eaece20325a1917f62b17e52251fcad4d524d59  public/glass-surfaces.css
59c224dca7e66dfc1f3b92d278d3602c3729db8c0fada13e27a16f78196c2d4b  public/glass-surfaces.js
7403e01a5eb4fe90c42f613152e34732b29757c11765bcb0a76a433b60f3a07f  public/liquid-glass-vendor.js
NEW
 fi
}
check_site() {
 local page health vendor expected
 if [[ $1 == 5f5f35d062e2 ]]; then expected=7403e01a5eb4fe90c42f613152e34732b29757c11765bcb0a76a433b60f3a07f; else expected=826933b7b3a12791e595f1dc0b37f22b2b20f600018413428f03283d4d296cba; fi
 page=$(curl -fsS --max-time 12 -H 'Cache-Control: no-cache' https://cipherion.ru/) || return 1
 [[ $page == *"/v/$1/boot.js"* ]] || return 1
 vendor=$(curl -fsS --max-time 15 "https://cipherion.ru/v/$1/liquid-glass-vendor.js" | sha256sum) || return 1
 [[ $vendor == "$expected  -" ]] || return 1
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
backup=$(mktemp -d "$(dirname "$release")/backup-glass89.XXXXXXXX")
echo "Backup: $backup/original"
mkdir "$backup/original" "$backup/stage"
cp -a --parents "${files[@]}" "$backup/original/"
cp -a "$backup/original/public" "$backup/stage/"
cat >"$backup/frontend.diff" <<'END_CIPHERION_PATCH'
diff --git a/public/clear-glass.js b/public/clear-glass.js
index c7bae4d..9a0099c 100644
--- a/public/clear-glass.js
+++ b/public/clear-glass.js
@@ -4,8 +4,8 @@
 // under it, like a thick lens, with a faint rainbow and a light rim on top.
 //
 // The main panes use upstream optics where the browser can refract the live page.
-// Smaller islands keep their light-weight filters; Safari keeps the clear tint.
-import {loadGlass, wantsGlassPane} from './glass-surfaces.js';
+// WebKit bends local wallpaper only, leaving messages in the original list.
+import {loadGlass, wantsGlassPane, alignWallpaper} from './glass-surfaces.js';
 import {glassQuality, refractionAllowed, applyRefraction, releaseRefraction} from './liquid-glass-core.js';
 
 const enabled = () => document.body.classList.contains('glass-ui');
@@ -20,7 +20,7 @@ function renderIsland(el) {
     if (refracts()) buildFilter(el);
     return;
   }
-  if (has) return;
+  if (has) { has.wallpaper?.place(); return; }
   const entry = {};
   panes.set(el, entry);
   loadGlass().then(lib => {
@@ -28,11 +28,14 @@ function renderIsland(el) {
     if (!lib) { if (refracts()) buildFilter(el); return; }
     entry.lib = lib;
     try {
-      const source = [...(el.closest('.conversation')?.querySelectorAll('.messages') || [])].find(node => !node.closest('lg-layer'));
+      const chat = el.closest('.conversation');
+      entry.wallpaper = alignWallpaper(el, chat);
+      const source = !entry.wallpaper && chat?.querySelector('.messages');
       lib.glass(el, {
-        type: 'panel', blur: 0.12, depth: 18, bezel: 8, shine: 0.62, rainbow: 0.15,
+        type: 'panel', profile: 'bowl', depth: 15, bezel: 10, shine: 0.58,
+        ...(entry.wallpaper ? {wallpaper: true, rainbow: 0, blur: 1.6} : {rainbow: 0.12, blur: 0.5}),
         ...(source ? {source} : {}),
-        tint: 'color-mix(in srgb, var(--bg) 28%, transparent)'
+        tint: 'color-mix(in srgb, var(--bg) 40%, transparent)'
       });
       el.classList.add('ci-glass-pane');
     } catch {
@@ -43,6 +46,7 @@ function renderIsland(el) {
 }
 
 function removePane(el) {
+  panes.get(el)?.wallpaper?.release();
   panes.get(el)?.lib?.glass.remove(el);
   panes.delete(el);
   el.classList.remove('ci-glass-pane');
@@ -115,6 +119,7 @@ export function mountClearGlass(conversation) {
   for (const el of conversation.querySelectorAll(':scope>.conversation-header,:scope>#chat-find-bar,:scope>#pinned-bar,:scope>.composer-wrap')) ro?.observe(el);
   ro?.observe(conversation);
   const glassToggle = new MutationObserver(queue);
+  glassToggle.observe(conversation, {attributes: true, attributeFilter: ['class']});
   glassToggle.observe(document.body, {attributes: true, attributeFilter: ['class']});
   const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
   const contrast = globalThis.matchMedia?.('(forced-colors: active)');
diff --git a/public/glass-surfaces.css b/public/glass-surfaces.css
index 1e18882..221a498 100644
--- a/public/glass-surfaces.css
+++ b/public/glass-surfaces.css
@@ -3,6 +3,8 @@
 
 body.glass-ui .nav {
   --glass-accent: var(--accent);
+  /* The vendor caches the initial colour. Follow theme switches immediately. */
+  --lg-accent: var(--accent) !important;
 }
 body.glass-ui:not(.nav-filled) .nav:not(.lg-tabs) > button.active {
   background: color-mix(in srgb, var(--accent) 15%, transparent);
@@ -14,33 +16,54 @@ body.glass-ui .nav.lg-tabs {
   background: transparent !important;
   border-color: transparent;
   border-radius: 999px;
-  --glass-tint: color-mix(in srgb, var(--bg) 60%, transparent);
-  --glass-pill: color-mix(in srgb, var(--accent) 18%, transparent);
+  --glass-tint: color-mix(in srgb, var(--bg) 42%, transparent);
+  --glass-pill: rgb(255 255 255 / .15);
+  --ci-shadow: rgb(0 10 15 / .24);
+  --ci-ink-halo: rgb(0 12 20 / .64);
   -webkit-backdrop-filter: none !important;
   backdrop-filter: none !important;
-  box-shadow: 0 8px 22px rgba(0, 0, 0, .16);
+  box-shadow: 0 6px 21px var(--ci-shadow), 0 1px 3px #0001;
 }
 body.glass-ui .nav.lg-tabs::before { content: none; }
 body.glass-ui .nav.lg-tabs > .lg-pane > .lg-tint {
   background: var(--glass-tint) !important;
-  -webkit-backdrop-filter: blur(5px) saturate(135%);
-  backdrop-filter: blur(5px) saturate(135%);
 }
 body.glass-ui .lg-bent {
   overflow: hidden;
   border-radius: inherit;
 }
-/* Filter the wallpaper and reflected accent in local coordinates on WebKit.
-   The live page remains visible through the translucent pane. */
-.nav.lg-tabs .ci-optical-source {
-  background-image: var(--wallpaper, none),
-    repeating-linear-gradient(117deg, transparent 0 34px, #fff5 38px, transparent 45px 82px),
-    radial-gradient(ellipse at 42% 100%, var(--accent), transparent 68%);
-  background-size: 100vw 100vh, 100vw 100%, 100vw 100%;
-  background-position: var(--ci-x) bottom;
-  opacity: .30;
-}
-body.glass-ui[data-glass-engine="safari"] .nav.lg-tabs .lg-view {
+/* Use the same cover sizing and origin as .ambient. Only the small area
+   inside each displacement filter is painted. No message DOM or live text. */
+body.glass-ui .ci-optical-source { display: none; }
+body.glass-ui .ci-glass-pane .ci-optical-source,
+body.has-wallpaper .nav.lg-tabs .ci-optical-source {
+  display: block;
+  opacity: .84;
+  border-radius: 0;
+}
+body.glass-ui .ci-optical-source::before {
+  content: "";
+  position: absolute;
+  top: 0;
+  left: 0;
+  width: var(--ci-bg-width);
+  height: var(--ci-bg-height);
+  background-image: var(--wallpaper);
+  background-size: cover;
+  transform-origin: 0 0;
+  transform: var(--ci-sample, translate(var(--ci-pad,0px),var(--ci-pad,0px)))
+    translate(var(--ci-bg-left),var(--ci-bg-top));
+}
+body.glass-ui .ci-glass-pane .ci-optical-source::before {
+  background-image: var(--chat-wallpaper, var(--wallpaper));
+  background-position: center;
+}
+body.has-wallpaper .nav.lg-tabs .lg-drop .ci-optical-source { opacity: .68; }
+body.glass-ui[data-glass-engine="safari"] .nav.lg-tabs .lg-pane .lg-view {
+  -webkit-backdrop-filter: blur(6px) saturate(135%) !important;
+  backdrop-filter: blur(6px) saturate(135%) !important;
+}
+body.glass-ui[data-glass-engine="safari"] .nav.lg-tabs .lg-drop .lg-view {
   -webkit-backdrop-filter: none !important;
   backdrop-filter: none !important;
 }
@@ -51,10 +74,10 @@ body.glass-ui:not(.nav-filled):not(.glass-solid) .nav:not(.lg-tabs) > button.act
   inset: 0;
   border-radius: inherit;
   pointer-events: none;
-  background: linear-gradient(var(--ci-light,125deg), #fff5, transparent 34% 72%, #fff3),
-    color-mix(in srgb, var(--accent) 12%, transparent);
-  box-shadow: inset 0 1px 1px #fffd, inset 0 -1px 2px #fff8,
-    inset 2px -3px 6px #001c2230, 0 3px 7px #001b2526;
+  opacity: var(--lg-up, .65);
+  background: linear-gradient(var(--ci-light,125deg), #fff6, transparent 26% 74%, #fff4);
+  box-shadow: inset 0 1px 1px #fffd, inset 0 -1px 1px #fff9,
+    inset 2px -3px 7px #001c222b, 0 4px 11px var(--ci-shadow);
 }
 body.glass-ui.glass-full :is(.ci-millkivey,.ci-glass-pane) .lg-view {
   box-shadow: inset 0 1px 1px #ffffff57, inset 0 -1px 1px #ffffff21;
@@ -67,27 +90,11 @@ body.glass-ui[data-glass-engine="safari"] .lg-view {
   -webkit-backdrop-filter: blur(18px) saturate(170%) !important;
   backdrop-filter: blur(18px) saturate(170%) !important;
 }
-body.glass-ui[data-glass-engine="safari"] .nav.lg-tabs {
-  overflow: visible;
-}
-body.glass-ui[data-glass-engine="safari"] .nav .lg-pane,
-body.glass-ui[data-glass-engine="safari"] .nav .lg-view {
-  overflow: hidden;
-  border-radius: inherit;
-}
-body.glass-ui[data-glass-engine="safari"] .nav .lg-rest,
-body.glass-ui[data-glass-engine="safari"] .nav .lg-drop {
-  max-width: calc(100% - 8px);
-}
-body.glass-ui.light .nav.ci-glass-nav,
 body.glass-ui.light .nav.lg-tabs {
-  --glass-tint: rgb(255 255 255 / .70);
-  --glass-pill: color-mix(in srgb, var(--accent) 16%, rgb(255 255 255 / .2));
-  box-shadow: 0 8px 20px rgba(16, 50, 36, .10);
-}
-body:not(.light) .nav.lg-tabs {
-  --glass-shine: .92;
-  --glass-rim: 1.25;
+  --glass-tint: rgb(255 255 255 / .38);
+  --glass-pill: rgb(0 12 18 / .115);
+  --ci-shadow: rgb(0 12 20 / .12);
+  --ci-ink-halo: rgb(255 255 255 / .85);
 }
 .nav.lg-tabs > button::after { content: none; }
 .nav.lg-tabs > button.active svg { animation: none; }
@@ -99,16 +106,14 @@ body.glass-ui .lg-host.icon-button:not(:disabled):active {
   transform: none;
 }
 .nav.lg-tabs > button .nav-label {
-  text-shadow: 0 0 8px var(--bg), 0 1px 2px rgb(0 0 0 / .75);
+  text-shadow: 0 0 4px var(--ci-ink-halo);
+  transform-origin: 50% 0;
+  scale: var(--ci-zoom, 1);
 }
 .nav.lg-tabs > button svg {
-  filter: drop-shadow(0 0 4px var(--bg)) drop-shadow(0 1px 1px rgb(0 0 0 / .4));
-}
-body.glass-ui.light .nav.lg-tabs > button .nav-label {
-  text-shadow: 0 0 8px #fff, 0 1px 1px rgb(255 255 255 / .9);
-}
-body.glass-ui.light .nav.lg-tabs > button svg {
-  filter: drop-shadow(0 0 4px #fff) drop-shadow(0 1px 1px rgb(255 255 255 / .7));
+  filter: drop-shadow(0 0 2px var(--ci-ink-halo));
+  transform-origin: 50% 85%;
+  scale: var(--ci-zoom, 1);
 }
 body.glass-ui .cg-flow .conversation-header.lg-host,
 body.glass-ui .cg-flow .conversation-title.lg-host,
@@ -121,6 +126,7 @@ body.glass-ui .lg-host.ci-glass-pane {
   -webkit-backdrop-filter: none !important;
   backdrop-filter: none !important;
 }
+body.glass-ui .composer .send.lg-host .lg-tint { background: var(--ci-grad) !important; }
 /* Menus and sheets carry text. The wash lives on the glass tint so the rim
    can still refract; a host blur would cover that refraction. */
 body.glass-ui .ctx-menu,
@@ -186,21 +192,21 @@ body.glass-ui.light dialog#modal.tgp-modal {
 
 /* iPhone: the composer stays one capsule. The field, placeholder and buttons
    share that capsule; nothing is cloned into it. */
-body.glass-ui[data-glass-engine="safari"] .cg-flow .composer-field,
-body.glass-ui[data-glass-engine="safari"] .cg-flow .pill-head .conversation-title,
-body.glass-ui[data-glass-engine="safari"] .cg-flow > .conversation-header {
-  background: color-mix(in srgb, var(--bg) 62%, transparent) !important;
-  -webkit-backdrop-filter: blur(20px) saturate(170%) !important;
-  backdrop-filter: blur(20px) saturate(170%) !important;
+body.glass-ui[data-glass-engine="safari"] .cg-flow .composer-field:not(.lg-host),
+body.glass-ui[data-glass-engine="safari"] .cg-flow .pill-head .conversation-title:not(.lg-host),
+body.glass-ui[data-glass-engine="safari"] .cg-flow > .conversation-header:not(.pill-head):not(.lg-host) {
+  background: color-mix(in srgb, var(--bg) 46%, transparent) !important;
+  -webkit-backdrop-filter: blur(8px) saturate(145%) !important;
+  backdrop-filter: blur(8px) saturate(145%) !important;
   box-shadow:
     0 8px 22px rgba(0, 0, 0, .16),
     inset 1px 1px 0 rgba(255, 255, 255, .55),
     inset -1px -1px 0 rgba(255, 255, 255, .18) !important;
 }
-body.glass-ui.light[data-glass-engine="safari"] .cg-flow .composer-field,
-body.glass-ui.light[data-glass-engine="safari"] .cg-flow .pill-head .conversation-title,
-body.glass-ui.light[data-glass-engine="safari"] .cg-flow > .conversation-header {
-  background: rgb(255 255 255 / .62) !important;
+body.glass-ui.light[data-glass-engine="safari"] .cg-flow .composer-field:not(.lg-host),
+body.glass-ui.light[data-glass-engine="safari"] .cg-flow .pill-head .conversation-title:not(.lg-host),
+body.glass-ui.light[data-glass-engine="safari"] .cg-flow > .conversation-header:not(.pill-head):not(.lg-host) {
+  background: rgb(255 255 255 / .42) !important;
   box-shadow:
     0 8px 20px rgba(16, 50, 36, .10),
     inset 1px 1px 0 #fff,
@@ -218,13 +224,26 @@ body.glass-ui[data-glass-engine="safari"] .composer-field textarea {
 }
 
 @media (max-width: 700px) {
+  body.glass-ui:not(.nav-filled) .side .growth-list-cta {
+    margin-bottom: calc(86px + env(safe-area-inset-bottom, 0px));
+  }
   body.glass-ui:not(.nav-filled) .rail {
     left: calc(18px + env(safe-area-inset-left, 0px));
     right: calc(18px + env(safe-area-inset-right, 0px));
     bottom: calc(10px + env(safe-area-inset-bottom, 0px));
-    height: 64px;
+    height: clamp(56px, 15.6vw, 66px);
     border-radius: 999px;
   }
+  body.glass-ui .nav.lg-tabs {
+    gap: 0;
+    padding: 3px;
+  }
+  body.glass-ui .nav.lg-tabs > button {
+    gap: 2px;
+    transition: color .16s ease;
+  }
+  body.glass-ui .nav.lg-tabs > button svg { width: 23px; height: 23px; }
+  body.glass-ui .nav.lg-tabs .nav-label { font-size: 11.5px; font-weight: 600; }
   body.glass-ui:not(.nav-filled) .nav {
     border: 0;
     border-radius: 999px;
diff --git a/public/glass-surfaces.js b/public/glass-surfaces.js
index 8f41e96..5ee65e6 100644
--- a/public/glass-surfaces.js
+++ b/public/glass-surfaces.js
@@ -22,9 +22,8 @@ const fullOptics = () => glassEnabled() && glassQuality() === 'full' && canMount
   && !media('(forced-colors: active)')?.matches;
 
 export function wantsGlassPane(el) {
-  // The millkivey pane bends a live backdrop only in Chromium. On Safari the
-  // same pane clones the messages into the composer, so the field stays CSS glass.
-  return fullOptics() && canSvgBackdrop() && !!el?.offsetHeight
+  return fullOptics() && !calmMotion() && !!el?.offsetHeight
+    && (canSvgBackdrop() || !!el.closest('.conversation.has-chat-wallpaper, body.has-wallpaper .conversation'))
     && el.matches('.conversation-header,.conversation-title,.composer-field');
 }
 
@@ -75,20 +74,49 @@ function sourceFor(el) {
 
 const TAB_LOOK = {
   type: 'tabs',
-  blur: 0.2,
-  bezel: 10,
-  depth: 22,
-  gap: 8,
-  shine: 0.7,
-  rainbow: 0.16,
-  saturate: 1.25,
+  // The demo's bowl profile keeps the centre still. Only the rim bends.
+  wallpaper: true, profile: 'bowl',
+  blur: 1.8, bezel: 15, depth: 16, gap: 0,
+  shine: 0.55, rainbow: 0.09, saturate: 1.24,
   fixedLabels: true,
   drop: {
-    kind: 'loupe', persistent: true, stretch: 1.08, frost: 0.08, veil: 0.16,
-    zoom: 1.09, rainbow: 0.21, rush: 1.35, grow: 0.14, shine: 0.85
+    kind: 'loupe', persistent: true, stretch: 1.16, frost: 0.08, veil: 0.16,
+    zoom: 1.135, rainbow: 0.2, rush: 1.35, grow: 0.196, shine: 0.54
   }
 };
 
+// Paint a crop of the original CSS background with the same cover sizing.
+// Only geometry crosses into this layer. No reading or copying message rows.
+export function alignWallpaper(host, background = document.querySelector('.ambient')) {
+  if (!background || canSvgBackdrop()) return;
+  const place = () => {
+    const bg = background.getBoundingClientRect(), box = host.getBoundingClientRect();
+    for (const [key, value] of Object.entries({
+      left: bg.left - box.left, top: bg.top - box.top, width: bg.width, height: bg.height
+    })) {
+      const prop = '--ci-bg-' + key;
+      if (host.style.getPropertyValue(prop) !== value + 'px') host.style.setProperty(prop, value + 'px');
+    }
+  };
+  // Chat islands already have layout observers in clear-glass.js.
+  const rail = host.closest('.rail');
+  const observer = rail && new ResizeObserver(place);
+  observer?.observe(host);
+  observer?.observe(background);
+  // A chat moves the entire rail offscreen. Reset its origin upon return.
+  const settled = e => { if (e.target === rail && e.propertyName === 'transform') place(); };
+  rail?.addEventListener('transitionend', settled);
+  place();
+  return {
+    place,
+    release() {
+      observer?.disconnect();
+      rail?.removeEventListener('transitionend', settled);
+      for (const key of ['left', 'top', 'width', 'height']) host.style.removeProperty('--ci-bg-' + key);
+    }
+  };
+}
+
 let watchingNav = false;
 export function installGlassNav(app) {
   if (watchingNav || !canMount()) return;
@@ -96,6 +124,7 @@ export function installGlassNav(app) {
   let mounted = null, queued = false, loading = false;
   const unmount = () => {
     if (!mounted) return;
+    mounted.release?.();
     mounted.lib?.glass.remove(mounted.nav);
     delete mounted.nav.dataset.glass;
     mounted.nav.classList.remove('ci-glass-nav');
@@ -125,8 +154,8 @@ export function installGlassNav(app) {
     nav.dataset.glass = 'tabs';
     nav.classList.add('ci-glass-nav');
     try {
-      lib.glass(nav, canSvgBackdrop() ? {...TAB_LOOK, source} : {...TAB_LOOK});
-      mounted = {nav, lib, source};
+      lib.glass(nav, canSvgBackdrop() ? {...TAB_LOOK, source} : {...TAB_LOOK, rainbow: 0});
+      mounted = {nav, lib, source, release: alignWallpaper(nav)?.release};
     } catch {
       lib.glass.remove(nav);
       delete nav.dataset.glass;
diff --git a/public/liquid-glass-vendor.js b/public/liquid-glass-vendor.js
index cd96a7b..5c3fe21 100644
--- a/public/liquid-glass-vendor.js
+++ b/public/liquid-glass-vendor.js
@@ -1471,12 +1471,16 @@ var asked = /* @__PURE__ */ new Set();
 var frame = 0;
 var last = 0;
 function tick(now) {
-  const dt = (last ? Math.max(1e-3, Math.min(0.05, (now - last) / 1e3)) : 1 / 60) * config.speed;
+  const elapsed = last ? Math.max(1e-3, (now - last) / 1e3) : 1 / 60;
+  const dt = Math.min(0.05, elapsed) * config.speed;
+  // Cipherion: the loupe uses analytic springs. Let it catch up after a
+  // missed paint, while still bounding the first step after a long pause.
+  const loupeDt = Math.min(0.18, elapsed) * config.speed;
   last = now;
   frame = 0;
   running.forEach((task) => {
     asked.delete(task);
-    if (!task.tick(dt) && !asked.has(task)) running.delete(task);
+    if (!task.tick(task.o?.persistent ? loupeDt : dt) && !asked.has(task)) running.delete(task);
   });
   if (!running.size) last = 0;
   else if (!frame) frame = requestAnimationFrame(tick);
@@ -3015,6 +3019,16 @@ var Pane = class {
       this.mirror = this.bent = null;
       return setBackdrop(this.view, "none");
     }
+    // Cipherion: use the same local displacement map for the whole bar in
+    // WebKit. Only a clipped CSS wallpaper is sampled, never a DOM mirror.
+    if (this.way === "copy" && o.wallpaper && this.lens) {
+      this.bent ||= make("lg-bent ci-optical-source", this.view);
+      this.bent.style.inset = -this.pad + "px";
+      this.bent.style.setProperty("--ci-pad", this.pad + "px");
+      this.lens.frost(f2.blur);
+      this.bent.style.filter = filterCss({ ...f2, blur: 0 }, this.lens.url);
+      return;
+    }
     const source = this.way === "copy" && sourceOf(this.el, o.source);
     if (source) return this.reflect(source, f2);
     setBackdrop(this.view, k === 0 ? "none" : filterCss(this.frost(f2), this.way === "live" && this.lens ? this.lens.url : ""));
@@ -4170,6 +4184,10 @@ var Eye = class {
     // Cipherion: the local source is clipped by the view. A single Snell
     // displacement avoids per-channel passes on software SVG renderers.
     if (singlePass) {
+      // WebKit measures the filter against the clipped wallpaper surface.
+      this.el.setAttribute("filterUnits", "objectBoundingBox");
+      this.el.setAttribute("width", "1");
+      this.el.setAttribute("height", "1");
       this.el.replaceChildren(kids);
       return;
     }
@@ -4339,11 +4357,18 @@ var Loupe = class extends Drop {
   draw() {
     var _a, _b, _c, _d, _e;
     if (!this.placed) return;
-    const { box, k: lift, s } = this.put();
+    const { box, k: lift, s, sx, sy } = this.put();
     // Keep optical strength separate from spring lift and its rest callback.
-    const k = this.o.persistent ? 0.72 + 0.28 * lift : lift;
+    const k = this.o.persistent ? 0.35 + 0.65 * lift : lift;
     if (this.o.persistent) {
-      this.el.style.setProperty("--ci-x", (-box.x).toFixed(1) + "px");
+      if (this.way === "copy" && sx > 0 && sy > 0) {
+        // Undo the spring's non-uniform stretch before sampling the wallpaper.
+        // The small remaining magnification is centred on the moving lens.
+        const z = 1 + (this.o.zoom - 1) * lift;
+        const x = BLEED + s.W / 2 - (box.x + box.w / 2) * z / sx;
+        const y = BLEED + s.H / 2 - (box.y + box.h / 2) * z / sy;
+        this.bent.style.setProperty("--ci-sample", `translate(${x}px,${y}px) scale(${z / sx},${z / sy})`);
+      }
       this.el.style.setProperty("--ci-light", (box.x * 0.31 + 112).toFixed(1) + "deg");
     }
     const { piece, inks } = this, up = k > 4e-3, hue = s.o.rainbow * k * (1 + (this.o.rush - 1) * this.rush);
@@ -4389,7 +4414,7 @@ var Loupe = class extends Drop {
       ink2.style.clipPath = still ? `path(evenodd,"${all3}${within(box, s, s.ring - s.out * k + 1)}")` : `path("${all3}")`;
       if (still) still.style.clipPath = `path("${within(box, s, s.ring)}")`;
     }
-    (_e = this.onframe) == null ? void 0 : _e.call(this, box, k, s.pad);
+    (_e = this.onframe) == null ? void 0 : _e.call(this, box, lift, s.pad);
   }
   /** What a shader has to know, see eyepiece.js. In px of the bar. */
   sight(box, k) {
@@ -4793,6 +4818,18 @@ var Tabs = class {
   }
   frame(rect, k) {
     var _a;
+    // Magnify only the original label under the lens. Cached tab centres
+    // avoid a layout read and keep hit targets stationary during the drag.
+    if (this.fixedLabels && this.drop.o.persistent) {
+      for (const t of this.items) {
+        const dx = (t.x + t.w / 2 - rect.x - rect.w / 2) / Math.max(1, t.w);
+        const dy = (t.y + t.h / 2 - rect.y - rect.h / 2) / Math.max(1, t.h);
+        const weight = Math.max(0, 1 - Math.hypot(dx, dy) * 1.55);
+        const zoom = 1 + weight * k * (this.drop.o.zoom - 1);
+        if (zoom > 1.001) t.el.style.setProperty("--ci-zoom", zoom.toFixed(3));
+        else if (t.el.style.getPropertyValue("--ci-zoom")) t.el.style.removeProperty("--ci-zoom");
+      }
+    }
     if (this.el.dataset.lgLive === "") {
       for (const e of this.drop.inks) e.style.setProperty("--lg-big", (1 + (this.drop.o.zoom - 1) * k).toFixed(3));
       for (const t of this.items) {
@@ -5065,6 +5102,7 @@ var Tabs = class {
     clearTimeout(this.lost);
     this.items.forEach((t) => {
       cut(t.el, null);
+      t.el.style.removeProperty("--ci-zoom");
       if (!t.el.getAttribute("style")) t.el.removeAttribute("style");
       delete t.el.dataset.lgItem;
       delete t.el.dataset.lgOn;
END_CIPHERION_PATCH
(
 cd "$backup/stage"
 if command -v git >/dev/null; then
   GIT_CEILING_DIRECTORIES="$backup" git apply --whitespace=nowarn "${reverse[@]}" "$backup/frontend.diff"
 else
   patch -f -F 0 -p1 "${reverse[@]}" <"$backup/frontend.diff"
 fi
 check_files "$after"
)
work=$(mktemp -d "$app/.ci-glass89.XXXXXXXX")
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
