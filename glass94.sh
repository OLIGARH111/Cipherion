#!/usr/bin/env bash
# Cipherion PR 94, f3ec842755c2360613503e8754370aa2f62ac36c
set -Eeuo pipefail
umask 077
die(){ echo "STOP: $*" >&2; exit 1; }
release=/opt/cipherion/current
cd -P "$release"
app=$PWD
exec 8<.
flock -n 8 || die "Обновление уже выполняется"
files=(public/auth-flow.css public/clear-glass.css public/glass-surfaces.css public/glass-surfaces.js public/profile-hero.css public/themes.css)
old=60b1fda7b91bce7bc9bb7bff3469b08134112a48b9825001e675f31212ee2492
new=a9edeba551ed0a386caef966dac42b74bbce7a20a1b97c71ac2b1e320237b70d
digest(){ cat "${files[@]}" | sha256sum | cut -d' ' -f1; }
[[ -d public && ! -L public ]] || die "Проверьте public"
for f in "${files[@]}"; do
  [[ -f $f && ! -L $f && $(stat -c %h "$f") == 1 ]] || die "Проверьте $f"
done
get(){ curl -fsS --compressed --max-time 6 -H 'Cache-Control: no-cache' "https://cipherion.ru$1"; }
healthy(){
  local h
  h=$(get /health) || return 1
  [[ $h == *'"ok":true'* && $h == *'"database":"up"'* ]]
}
site(){
  local html v
  healthy || return 1
  html=$(get "/?check=glass94-$RANDOM") || return 1
  [[ $html =~ /v/([a-f0-9]{12})/boot\.js ]] || return 1
  v=${BASH_REMATCH[1]}
  get "/v/$v/bundle.css" | grep -F -- '--chat-rim:' >/dev/null || return 1
  echo "OK: Cipherion #94 ($v)"
}
current=$(digest)
if [[ $current == "$new" ]]; then site || die "Файлы уже обновлены, проверьте сайт"; exit 0; fi
[[ $current == "$old" ]] || die "Другая версия файлов ($current). Ничего не изменено."
if systemctl is-active --quiet cipherion 2>/dev/null; then
  pid=$(systemctl show cipherion -p MainPID --value)
  restart(){ systemctl restart cipherion; }
elif command -v pm2 >/dev/null; then
  pid=$(pm2 pid cipherion)
  restart(){ pm2 restart cipherion >/dev/null; }
else die "Служба cipherion не найдена"; fi
[[ $pid =~ ^[1-9][0-9]*$ && $(readlink -f "/proc/$pid/cwd") == "$app" ]] || die "Путь службы не совпадает"
healthy || die "Сайт недоступен до обновления"
backup=$(mktemp -d "/opt/cipherion/backup-glass94.XXXXXXXX")
echo "Резервная копия: $backup"
cp -a --parents "${files[@]}" "$backup/"
work=$(mktemp -d "$app/.glass94.XXXXXXXX")
rollback=0
finish(){
  local rc=$?
  trap - EXIT
  trap '' HUP INT TERM
  if (( rollback )); then
    echo "Восстанавливаю файлы из $backup" >&2
    for f in "${files[@]}"; do
      mv -f "$work/restore/$f" "$f" || { echo "Проверьте $backup/$f" >&2; rc=1; }
    done
    restart || echo "Проверьте службу cipherion" >&2
    rc=1
  fi
  rm -rf -- "$work"
  exit "$rc"
}
trap finish EXIT
trap 'exit 1' HUP TERM INT
for d in restore update; do
  mkdir "$work/$d"
  cp -a --parents "${files[@]}" "$work/$d/"
done
(
  cd "$work/update"
  if command -v patch >/dev/null; then
    apply_diff(){ patch -s -f -F0 -p1; }
  else
    apply_diff(){ GIT_CEILING_DIRECTORIES="$work" git apply --whitespace=nowarn -; }
  fi
  apply_diff <<'PATCH94'
diff --git a/public/auth-flow.css b/public/auth-flow.css
index a67c457..d76bcb0 100644
--- a/public/auth-flow.css
+++ b/public/auth-flow.css
@@ -106,3 +106,17 @@ dialog.auth-splash::backdrop{background:#070c13;backdrop-filter:none}
 .block-flag{color:#ff8a8a;font-weight:600}
 .verify-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
 .verify-tabs .chip.active{background:var(--accent,#3b9cf6);color:#fff}
+
+/* Account moderation also opens in a narrow settings sheet on desktop. */
+#block-search + .table-scroll{container-type:inline-size;min-width:0}
+#block-search + .table-scroll td{overflow-wrap:anywhere}
+body.light #block-search + .table-scroll .block-flag{color:#ac2036}
+@container (max-width:520px){
+  #block-search + .table-scroll thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
+  #block-search + .table-scroll :is(table,tbody){display:block}
+  #block-search + .table-scroll tr{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 8px;padding:12px 0;border-bottom:1px solid var(--line)}
+  #block-search + .table-scroll td{padding:0;border:0}
+  #block-search + .table-scroll td:nth-child(2){grid-column:1;font-size:13px}
+  #block-search + .table-scroll td:last-child:not([colspan]){grid-column:2;grid-row:1/3}
+  #block-search + .table-scroll .chip{margin:0;padding:8px;min-height:44px;font-size:12px}
+}
diff --git a/public/clear-glass.css b/public/clear-glass.css
index 4d88767..88c8794 100644
--- a/public/clear-glass.css
+++ b/public/clear-glass.css
@@ -1,6 +1,6 @@
 /* Clear liquid glass, as in Cipherion for Windows (clear-glass.js).
    The message list runs under the chat header and the composer, and the
-   islands are see-through: a faint tint, no blur, a light rim. In Chromium
+   controls retain a translucent tint and a light rim. In Chromium
    clear-glass.js adds --cg-filter, which bends the list at the islands' edges. */
 
 /* The list flows under the floating islands. */
@@ -12,7 +12,19 @@ body.glass-ui .conversation.cg-flow .messages::after{content:"";flex:none;pointe
 body.glass-ui .conversation.cg-flow .messages::before{height:var(--cg-top,0px)}
 body.glass-ui .conversation.cg-flow .messages::after{height:var(--cg-bottom,0px)}
 body.glass-ui .conversation.cg-flow .messages{scroll-padding-top:var(--cg-top,0px);scroll-padding-bottom:var(--cg-bottom,0px)}
-body.glass-ui .conversation.cg-flow .date-divider{top:calc(var(--cg-top,0px) + 4px)}
+@media (max-width:700px){
+  /* Fade the scroll layer behind the floating header. Keep the wallpaper
+     visible to the lenses without showing a second line of text in them. */
+  body.glass-ui .conversation.cg-flow .messages{
+    --chat-fade:linear-gradient(transparent max(0px,var(--cg-top,0px) - 14px),#000 var(--cg-top,0px));
+    -webkit-mask-image:var(--chat-fade);
+    mask-image:var(--chat-fade);
+  }
+  body.glass-ui .conversation.cg-flow .date-divider{position:static}
+}
+@media (min-width:701px){
+  body.glass-ui .conversation.cg-flow .date-divider{top:calc(var(--cg-top,0px) + 4px)}
+}
 body.glass-ui .conversation.cg-flow .scroll-down{bottom:calc(14px + var(--cg-bottom,0px))}
 
 /* Which elements are islands (clear-glass.js reads --cg-island). */
@@ -48,7 +60,6 @@ body.glass-ui.light{
     inset 0 0 14px rgba(255,255,255,.35);
   --cg-backdrop:saturate(1.5) brightness(1.08);
 }
-body.glass-ui .cg-flow .composer-field,
 body.glass-ui .cg-flow .find-bar,
 body.glass-ui .cg-flow .pinned-bar{
   background:var(--cg-wash)!important;
@@ -67,25 +78,13 @@ body.glass-ui .cg-flow .pinned-bar{
   }
 }
 @media (max-width:700px){
-  body.glass-ui .cg-flow .pill-head .conversation-title{
-    background:var(--cg-wash)!important;
-    -webkit-backdrop-filter:var(--cg-backdrop)!important;
-    backdrop-filter:var(--cg-filter,var(--cg-backdrop))!important;
-    border:1px solid var(--cg-edge)!important;
-    box-shadow:var(--cg-shadow)!important;
+  body.glass-ui:not(.glass-solid) .cg-flow .pill-head .conversation-title:not(.lg-host){
+    background:var(--chat-glass)!important;
+    -webkit-backdrop-filter:blur(16px) saturate(155%)!important;
+    backdrop-filter:blur(16px) saturate(155%)!important;
+    box-shadow:var(--chat-rim),0 3px 12px #001c3026!important;
   }
+  body.glass-ui .cg-flow .pill-head .conversation-title h3{color:var(--chat-ink);text-shadow:none}
+  body.glass-ui .cg-flow .pill-head #chat-status{color:var(--chat-hint);text-shadow:none}
   body.glass-ui .cg-flow .pill-head .avatar{box-shadow:0 0 0 3px var(--cg-wash),0 0 0 4px var(--cg-edge),0 8px 24px rgba(0,0,0,.18)}
 }
-
-
-/* Words on clear glass keep a soft halo so they read over any message. */
-body.glass-ui .cg-flow .conversation-title h3,
-body.glass-ui .cg-flow #chat-status,
-body.glass-ui .cg-flow .conversation-header h3,
-body.glass-ui .cg-flow #draft,
-body.glass-ui .cg-flow #draft::placeholder{text-shadow:0 0 3px var(--bg),0 1px 10px var(--bg)}
-body.glass-ui.light .cg-flow .conversation-title h3,
-body.glass-ui.light .cg-flow #chat-status,
-body.glass-ui.light .cg-flow .conversation-header h3,
-body.glass-ui.light .cg-flow #draft,
-body.glass-ui.light .cg-flow #draft::placeholder{text-shadow:0 0 3px #fff,0 1px 10px rgba(255,255,255,.9)}
diff --git a/public/glass-surfaces.css b/public/glass-surfaces.css
index 221a498..4e79c3b 100644
--- a/public/glass-surfaces.css
+++ b/public/glass-surfaces.css
@@ -126,7 +126,15 @@ body.glass-ui .lg-host.ci-glass-pane {
   -webkit-backdrop-filter: none !important;
   backdrop-filter: none !important;
 }
-body.glass-ui .composer .send.lg-host .lg-tint { background: var(--ci-grad) !important; }
+body.glass-ui .cg-flow .composer > .send svg {
+  color: var(--on-accent);
+  stroke-width: 2;
+}
+body.glass-ui .composer .send.lg-host .lg-tint {
+  background: var(--ci-grad) !important;
+  opacity: .9;
+  box-shadow: var(--chat-rim);
+}
 /* Menus and sheets carry text. The wash lives on the glass tint so the rim
    can still refract; a host blur would cover that refraction. */
 body.glass-ui .ctx-menu,
@@ -137,15 +145,7 @@ body.glass-ui .incoming.lg-host {
   --glass-tint: color-mix(in srgb, var(--bg) 95%, transparent);
   color: var(--text);
 }
-/* Sheets carry long text. The library reads the wash when the glass mounts,
-   so the stronger tint lives on the dialog itself. */
-body.glass-ui dialog#modal.lg-host,
-body.glass-ui dialog#modal {
-  --glass-tint: color-mix(in srgb, var(--bg) 96%, transparent);
-  color: var(--text);
-}
 body.glass-ui:not(.glass-lite):not(.glass-solid) .ctx-menu.lg-host,
-body.glass-ui:not(.glass-lite):not(.glass-solid) dialog#modal.lg-host,
 body.glass-ui:not(.glass-lite):not(.glass-solid) .composer-ai-panel.lg-host,
 body.glass-ui:not(.glass-lite):not(.glass-solid) .incoming.lg-host {
   background: transparent !important;
@@ -159,18 +159,21 @@ body.glass-ui.light .composer-ai-panel.lg-host {
   --glass-tint: rgb(255 255 255 / .94);
   color: #163028;
 }
-body.glass-ui.light dialog#modal.lg-host,
-body.glass-ui.light dialog#modal {
-  --glass-tint: rgb(255 255 255 / .96);
-  color: #163028;
+/* Keep the sheet opaque through scrolling and keyboard resizes. */
+dialog#modal.sheet:not(.tgp-modal) > header {
+  background: var(--bg);
+}
+body.glass-ui dialog#modal:not(.tgp-modal) {
+  -webkit-backdrop-filter: none;
+  backdrop-filter: none;
+  background: var(--bg) !important;
 }
 
 /* Lite and reduced transparency: readable frost, no refraction maps. */
 body.glass-lite .nav,
 body.glass-solid .nav,
 body.glass-lite .composer-field,
-body.glass-lite .ctx-menu,
-body.glass-lite dialog#modal {
+body.glass-lite .ctx-menu {
   -webkit-backdrop-filter: blur(14px) saturate(140%);
   backdrop-filter: blur(14px) saturate(140%);
 }
@@ -184,33 +187,48 @@ body.glass-solid .conversation-header {
   backdrop-filter: none !important;
 }
 
-body.glass-ui.light dialog#modal.tgp-modal {
-  background: rgba(16, 28, 24, .84) !important;
-  background-color: rgba(16, 28, 24, .84) !important;
-  color: #fff !important;
+/* Give the lens and the CSS fallback the same material. The tint sits
+   above the refracted wallpaper, so it remains visible on WebKit too. */
+body.glass-ui .cg-flow {
+  --chat-ink: #f8fbff;
+  --chat-hint: #e2eaf2;
+  --chat-glass: linear-gradient(155deg, #ffffff24, transparent 46%, #ffffff0a),
+    rgb(9 20 34 / .69);
+  --chat-rim: inset 0 1px 1px #ffffff9e, inset 0 -1px 1px #ffffff52,
+    inset 2px 0 5px #ffffff1a, inset -2px 0 5px #ffffff14;
+}
+body.glass-ui.light .cg-flow {
+  --chat-ink: #10232c;
+  --chat-hint: #283f49;
+  --chat-glass: linear-gradient(155deg, #ffffff70, transparent 48%, #ffffff24),
+    rgb(245 251 255 / .66);
+}
+body.glass-ui .cg-flow :is(#attach, #record, #chat-back, .composer-field, .conversation-title).lg-host > .lg-pane > .lg-tint {
+  background: var(--chat-glass) !important;
+  box-shadow: var(--chat-rim);
+}
+body.glass-ui .cg-flow :is(#attach, #record, #chat-back, .composer-field, .conversation-title).lg-host {
+  box-shadow: 0 3px 12px #001c3026 !important;
+}
+body.glass-ui:not(.glass-solid) .cg-flow :is(#attach, #record, #chat-back, .composer-field):not(.lg-host) {
+  background: var(--chat-glass) !important;
+  box-shadow: var(--chat-rim), 0 3px 12px #001c3026 !important;
+  -webkit-backdrop-filter: blur(16px) saturate(155%) !important;
+  backdrop-filter: blur(16px) saturate(155%) !important;
+}
+body.glass-solid .cg-flow :is(#attach, #record, #chat-back, .composer-field, .pill-head .conversation-title) {
+  background: var(--bg) !important;
+  -webkit-backdrop-filter: none !important;
+  backdrop-filter: none !important;
 }
-
-/* iPhone: the composer stays one capsule. The field, placeholder and buttons
-   share that capsule; nothing is cloned into it. */
-body.glass-ui[data-glass-engine="safari"] .cg-flow .composer-field:not(.lg-host),
-body.glass-ui[data-glass-engine="safari"] .cg-flow .pill-head .conversation-title:not(.lg-host),
-body.glass-ui[data-glass-engine="safari"] .cg-flow > .conversation-header:not(.pill-head):not(.lg-host) {
-  background: color-mix(in srgb, var(--bg) 46%, transparent) !important;
-  -webkit-backdrop-filter: blur(8px) saturate(145%) !important;
-  backdrop-filter: blur(8px) saturate(145%) !important;
-  box-shadow:
-    0 8px 22px rgba(0, 0, 0, .16),
-    inset 1px 1px 0 rgba(255, 255, 255, .55),
-    inset -1px -1px 0 rgba(255, 255, 255, .18) !important;
-}
-body.glass-ui.light[data-glass-engine="safari"] .cg-flow .composer-field:not(.lg-host),
-body.glass-ui.light[data-glass-engine="safari"] .cg-flow .pill-head .conversation-title:not(.lg-host),
-body.glass-ui.light[data-glass-engine="safari"] .cg-flow > .conversation-header:not(.pill-head):not(.lg-host) {
-  background: rgb(255 255 255 / .42) !important;
-  box-shadow:
-    0 8px 20px rgba(16, 50, 36, .10),
-    inset 1px 1px 0 #fff,
-    inset -1px -1px 0 rgba(255, 255, 255, .7) !important;
+body.glass-ui .cg-flow :is(#attach, #record, #chat-back, #draft, #emoji) {
+  color: var(--chat-ink);
+  text-shadow: none;
+}
+body.glass-ui .cg-flow #draft::placeholder {
+  color: var(--chat-hint);
+  opacity: 1;
+  text-shadow: none;
 }
 body.glass-ui[data-glass-engine="safari"] .composer-field {
   display: flex;
@@ -274,9 +292,7 @@ body.glass-ui .settings-row {
    gray slabs. Full optics need the live page behind each control. */
 body.glass-ui.glass-full .side,
 body.glass-ui.glass-full .cg-flow > .conversation-header,
-body.glass-ui.glass-full .composer,
-body.glass-ui.glass-full .pill-head > .mobile-back,
-body.glass-ui.glass-full .pill-head .conversation-title {
+body.glass-ui.glass-full .composer {
   -webkit-backdrop-filter: none !important;
   backdrop-filter: none !important;
 }
diff --git a/public/glass-surfaces.js b/public/glass-surfaces.js
index 5ee65e6..beaf83f 100644
--- a/public/glass-surfaces.js
+++ b/public/glass-surfaces.js
@@ -181,7 +181,9 @@ const CONTROL_SEL = [
   '.call-btn', '#accept-call', '#reject-call', '.scroll-down',
   '[data-profile-action="call"]', '[data-profile-action="video"]', '[data-profile-action="search"]'
 ].join(',');
-const SURFACE_SEL = '.ctx-menu, dialog#modal, .composer-ai-panel, .incoming';
+// A scrolling dialog owns its background. An absolute lens scrolls out of view
+// and modal() replaces its children whenever the user opens a nested screen.
+const SURFACE_SEL = '.ctx-menu, .composer-ai-panel, .incoming';
 
 let chromeWatching = false;
 const mountedChrome = new Map();
diff --git a/public/profile-hero.css b/public/profile-hero.css
index a764639..c47aefc 100644
--- a/public/profile-hero.css
+++ b/public/profile-hero.css
@@ -12,8 +12,18 @@ dialog.tgp-modal header{border-bottom:0}
 .tgp-avatar.has-stories .avatar{outline:3px solid rgba(0,0,0,.25)}
 .tgp-hero.has-cover .tgp-avatar .avatar{width:84px!important;height:84px!important}
 .tgp-name{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px;margin:12px 0 0;font-size:28px;font-weight:700;line-height:1.15;letter-spacing:-.01em;text-shadow:0 1px 8px rgba(0,0,0,.18)}
-.tgp-name .gradient-name{background:linear-gradient(90deg,var(--name-color,#fff),var(--profile-accent));-webkit-background-clip:text;background-clip:text;color:transparent}
-.tgp-name>span[style*="--name-color"]:not(.gradient-name){color:var(--name-color)}
+.tgp-name>span{
+  --profile-name:var(--name-color,#fff);
+  --profile-end:var(--profile-accent,#fff);
+}
+@supports (color:oklch(from red l c h)){
+  .tgp-name>span{
+    --profile-name:oklch(from var(--name-color,#fff) max(l,.84) c h);
+    --profile-end:oklch(from var(--profile-accent,#fff) max(l,.84) c h);
+  }
+}
+.tgp-name .gradient-name{background:linear-gradient(90deg,var(--profile-name),var(--profile-end));-webkit-background-clip:text;background-clip:text;color:transparent}
+.tgp-name>span[style*="--name-color"]:not(.gradient-name){color:var(--profile-name)}
 .tgp-sub{margin:4px 0 0;font-size:16px;opacity:.78}
 .tgp-sub.online{color:color-mix(in srgb,var(--profile-accent,#83d9b5) 70%,#fff);opacity:1}
 .tgp-status-text{margin:6px 0 0;padding:3px 12px;border-radius:999px;background:rgba(255,255,255,.14);font-size:14px}
@@ -176,10 +186,27 @@ dialog .tgp header.tgp-hero{position:relative;top:auto;z-index:auto;margin:0;fle
 
 /* Profile 2.0: the colours fill the whole screen (VIP appearance, or the photo's colours), and pulling the
    profile down opens the photo across the full width with its colours spreading over the page. */
-dialog#modal.tgp-modal.tgp-modal{background:var(--tgp-bg,var(--bg))!important;background-color:var(--bg)!important;color:#fff}
+/* Profile and channel artwork can be nearly white even in dark mode. */
+dialog#modal.tgp-modal[open]{
+  background:linear-gradient(#07132270,#07132296 28%,#0713229e),var(--tgp-bg,#162735)!important;
+  color:#fff;
+}
+#modal.tgp-modal .tgp{
+  --text:#fff;
+  --muted:#e1e9f1;
+  --ci-island:rgba(0,0,0,.2);
+  --ci-line:rgba(255,255,255,.16);
+  --ci-hairline:rgba(255,255,255,.19);
+}
+#modal.tgp-modal .tgp-field small,#modal.tgp-modal .tgp-action small,
+#modal.tgp-modal .tgp-row small,#modal.tgp-modal .tgp-sub{color:#fff;opacity:.9}
+#modal.tgp-modal .tgp-tabs button.active{background:#ffffff30;color:#fff}
+#modal.tgp-modal .chat-sheet-actions{background:var(--bg);color:var(--text)}
+#modal.tgp-modal .cp-edit{background-color:rgba(10,20,36,.46)}
+#modal.tgp-modal .cp-row>em{opacity:.85}
 dialog#modal.tgp-modal>header{position:sticky;top:0;z-index:8;display:block;height:0;min-height:0;margin:0;padding:0;border:0;background:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:none}
 dialog#modal.tgp-modal>header>div{display:none}
-dialog#modal.tgp-modal>header #modal-close{position:absolute;left:0;top:0;width:44px;height:44px;min-height:0;padding:0;border-radius:50%;display:grid;place-items:center;color:#fff;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);box-shadow:0 4px 16px rgba(0,0,0,.18)}
+dialog#modal.tgp-modal>header #modal-close{position:absolute;left:0;top:0;width:44px;height:44px;min-height:0;padding:0;border-radius:50%;display:grid;place-items:center;color:#fff;background:rgba(10,20,36,.46);border:1px solid rgba(255,255,255,.22);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);box-shadow:0 4px 16px rgba(0,0,0,.18)}
 .tgp.painted{container-type:inline-size;color:#fff;--photo-h:min(112cqw,72dvh)}
 dialog .tgp.painted header.tgp-hero{margin:calc(-1 * var(--pt,0px)) calc(-1 * var(--px,0px)) 0;padding:calc(var(--pt,0px) + 40px) calc(var(--px,0px) + 14px) 10px;border-radius:0;box-shadow:none;overflow:visible;background:none;transition:padding .45s cubic-bezier(.2,.8,.2,1),transform .25s}
 .tgp.painted .tgp-pattern{inset:0 0 -20px}
diff --git a/public/themes.css b/public/themes.css
index 3418669..adcc421 100644
--- a/public/themes.css
+++ b/public/themes.css
@@ -29,9 +29,15 @@ body.vivid .preview-bubble.own{background:var(--theme-bubble);color:var(--theme-
 .event-emoji{display:grid;place-items:center;flex:none;width:56px;height:56px;border-radius:50%;font-size:32px;background:#ffffff1a}
 .event-card>span:nth-child(2){display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
 .event-card b{font-size:17px}
-.event-card small{font-size:13px;opacity:.75;line-height:1.3}
+.event-card small{color:#f4eaff;font-size:13px;opacity:1;line-height:1.3}
 .event-go{flex:none;padding:7px 12px;border-radius:999px;background:#ff8a2b;color:#2a1200;font-weight:700;font-size:13px}
 
+@media (max-width:360px){
+  .event-card{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 12px}
+  .event-emoji{width:42px;height:42px;font-size:24px}
+  .event-go{grid-column:2;justify-self:start}
+}
+
 /* Light mode: every theme has a light variant (settings.js → lightVariant). Buttons on the dark accent get white text,
    and the picker shows the light cards with dark captions. */
 body.light.vivid{--on-accent:#fff}
PATCH94
  [[ $(digest) == "$new" ]] || die "Ошибка проверки патча"
)
for f in "${files[@]}"; do
  chown --reference="$f" "$work/update/$f"
  chmod --reference="$f" "$work/update/$f"
done
[[ $(readlink -f "$release") == "$app" && $(digest) == "$old" ]] || die "Файлы изменились во время проверки"
rollback=1
for f in "${files[@]}"; do mv -f "$work/update/$f" "$f"; done
[[ $(digest) == "$new" ]] || die "Ошибка установки"
restart
for i in {1..12}; do
  sleep 2
  if site 2>/dev/null; then rollback=0; exit 0; fi
done
die "Проверка сайта после обновления не прошла"
