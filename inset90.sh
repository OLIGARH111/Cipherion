#!/usr/bin/env bash
# Cipherion PR 90, commit 2abedb05ef6143578e582d88b5c606caa21e43a3
# Run with bash from the Cipherion checkout. Pass rollback to reverse PR 90.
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
files=(public/viewport.css)
for f in "${files[@]}"; do
  [[ -f $f && ! -L $f && $(stat -c %h "$f") = 1 ]] || { echo "Unexpected file: $f"; exit 1; }
done
before=5f5f35d062e2
after=ca4c76bacb7f
reverse=()
case ${1:-apply} in
  apply) ;;
  rollback) reverse=(-R); before=ca4c76bacb7f; after=5f5f35d062e2 ;;
  *) echo "Use apply or rollback"; exit 2 ;;
esac
check_files() {
 if [[ $1 == 5f5f35d062e2 ]]; then
   sha256sum --quiet -c - <<'OLD'
b71c230277e2c8e3e731a6cec7a4450ff2de3ea8797e2960825221b28f383104  public/viewport.css
OLD
 else
   sha256sum --quiet -c - <<'NEW'
f88f4a3e419ad954adb9342d6c71342c2ea367c15ae985f460ff672f7449a965  public/viewport.css
NEW
 fi
}
check_site() {
 local page health stylefile expected
 if [[ $1 == ca4c76bacb7f ]]; then expected=f88f4a3e419ad954adb9342d6c71342c2ea367c15ae985f460ff672f7449a965; else expected=b71c230277e2c8e3e731a6cec7a4450ff2de3ea8797e2960825221b28f383104; fi
 page=$(curl -fsS --max-time 12 -H 'Cache-Control: no-cache' https://cipherion.ru/) || return 1
 [[ $page == *"/v/$1/boot.js"* ]] || return 1
 stylefile=$(curl -fsS --max-time 15 "https://cipherion.ru/v/$1/viewport.css" | sha256sum) || return 1
 [[ $stylefile == "$expected  -" ]] || return 1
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
backup=$(mktemp -d "$(dirname "$release")/backup-inset90.XXXXXXXX")
echo "Backup: $backup/original"
mkdir "$backup/original" "$backup/stage"
cp -a --parents "${files[@]}" "$backup/original/"
cp -a "$backup/original/public" "$backup/stage/"
cat >"$backup/frontend.diff" <<'END_CIPHERION_PATCH'
diff --git a/public/viewport.css b/public/viewport.css
index cedaf30..4cb009f 100644
--- a/public/viewport.css
+++ b/public/viewport.css
@@ -45,4 +45,16 @@ html {
 }
 @media (max-width: 700px) {
   .keyboard-open .composer-wrap { padding-bottom: 8px; }
+  /* The glass host's relative positioning makes a top-layer dialog absolute
+     in WebKit. Keep the new conversation sheet anchored when iOS pans. */
+  dialog#modal:has(#create-chat-form) {
+    position: fixed;
+    inset: auto 0 0;
+    margin: 0 auto;
+  }
+  .keyboard-open dialog#modal:has(#create-chat-form) {
+    bottom: calc(100% - var(--viewport-top, 0px) - var(--viewport-height, 100dvh));
+    max-height: calc(var(--viewport-height, 100dvh) - env(safe-area-inset-top, 0px) - 12px);
+    padding-bottom: 12px;
+  }
 }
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
work=$(mktemp -d "$app/.ci-inset90.XXXXXXXX")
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
