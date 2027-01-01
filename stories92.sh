#!/usr/bin/env bash
# Deploy only production files from Cipherion PR #92, exact commit; no schema change.
set -Eeuo pipefail
umask 077
rev=480602afdbcc18c20b2dec228e36d6e32b4de2b3
base=https://raw.githubusercontent.com/OLIGARH111/Cipherion/$rev
fail(){ printf 'STOP: %s\n' "$*" >&2; exit 1; }
[[ $EUID = 0 ]] || fail 'Run as root'
cd -P /opt/cipherion/current
app=$PWD
exec 8<.
flock -n 8 || fail 'Another update is running'
for d in public server; do [[ -d $d && ! -L $d ]] || fail "$d is not a normal directory"; done
systemctl is-active --quiet cipherion || fail 'Cipherion service is not active'
pid=$(systemctl show cipherion -p MainPID --value)
[[ $pid =~ ^[1-9][0-9]*$ && $(readlink -f /proc/$pid/cwd) == "$app" ]] || fail 'Unexpected service path'
nodebin=$(readlink -f /proc/$pid/exe)
[[ ${nodebin##*/} == node ]] || fail 'Unexpected executable'
get(){ curl -fsS --compressed --max-time 20 -H 'Cache-Control: no-cache' "https://cipherion.ru$1"; }
healthy(){ get /health | python3 -c 'import json,sys; v=json.load(sys.stdin); sys.exit(0 if v.get("ok") is True and v.get("database")=="up" else 1)'; }
healthy || fail 'Site unhealthy before deployment'
backup=$(mktemp -d /var/backups/cipherion/stories92.XXXXXXXX)
work=$(mktemp -d "$app/.stories92.XXXXXXXX")
mkdir "$backup/code" "$work/update"
manifest="$work/manifest"
cat > "$manifest" <<'MANIFEST'
public/app.js 325ce115ce063bc71c39eb60d48aaaa73de9a742f3384a1220db859318696987 2773e9e584356eefffbf19aac1a308c99fbfefcf4e23f2de64fb630a61c0e3ca
public/i18n-en.js d57b120e37faaf42792cd188399c10b168f5e7ba976ca6bad47f057f8265c2d6 2d3b7d3659b03a8dc44201721e405d9201dc4891a70c3029428af8e27f887abd
public/refresh.css a6b6797688f53c59fd4dd9c032b346d7f5cb80ec576da44d8f731e114505c6bb 2e523ee932de1c070748ba126f213bcba31a781907ff4ca445150b90b614f6ed
public/stories.js c216c8d1c74d483ca81b1a897a0cdad5f01ed36472416bdbc558d89be154a8c1 2bb30b93c2a7f625d47736e33aa7443fb9d2c0ebb65d2699c52c4c45eee120b2
public/story-reactions.js absent 602e2be1faa99884ef18ba3bffe7d55fba6d3cba0636784025c3d295f76c2ae5
server/stories.js 849c692a3888a48ffa1422002120581f72a79959d7e19e3bb84f209c8966a880 151bbd3ce66bf891c964b20b40636c9e1d8d5595a00cb1e9c28fe09597ce0347
MANIFEST
hash(){ sha256sum -- "$1" | cut -d' ' -f1; }
while read -r f old new; do
  if [[ -e $f || -L $f ]]; then
    [[ -f $f && ! -L $f && $(stat -c %h "$f") = 1 ]] || fail "Unexpected file $f"
    h=$(hash "$f")
    [[ $h = "$old" || $h = "$new" ]] || fail "Different version: $f ($h); no files changed"
    cp -a --parents "$f" "$backup/code/"
  else [[ $old = absent ]] || fail "Missing $f"; fi
  mkdir -p "$work/update/$(dirname "$f")"
  curl -fsSL --retry 2 --connect-timeout 10 --max-time 120 "$base/$f" -o "$work/update/$f"
  [[ $(hash "$work/update/$f") = "$new" ]] || fail "Checksum mismatch: $f"
  [[ $f != *.js ]] || "$nodebin" --input-type=module --check < "$work/update/$f"
  if [[ -e $f ]]; then chmod --reference="$f" "$work/update/$f"; chown --reference="$f" "$work/update/$f"
  else chmod --reference=public/stories.js "$work/update/$f"; chown --reference=public/stories.js "$work/update/$f"; fi
done < "$manifest"
# Online backup; do not read user messages or print secrets. Only local SQLite is supported by this shortcut.
python3 - "$pid" "$backup" <<'PY'
import os,sys,sqlite3,pathlib,shutil
pid,backup=sys.argv[1:]; root=pathlib.Path(backup)
vars=dict(s.split(b'=',1) for s in pathlib.Path('/proc/'+pid+'/environ').read_bytes().split(b'\0') if b'=' in s)
if vars.get(b'TURSO_DATABASE_URL'): raise SystemExit('STOP: database is remote; no changes')
path=pathlib.Path(os.fsdecode(vars.get(b'DATA_DIR',b'data'))).resolve()/'cipherion.sqlite'
if not path.is_file(): raise SystemExit('STOP: expected local DB not found')
if shutil.disk_usage(root).free < path.stat().st_size+128*1024*1024: raise SystemExit('STOP: insufficient backup space')
with sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=10) as src, sqlite3.connect(root/'cipherion.sqlite') as dst:
    if not src.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='stories'").fetchone(): raise SystemExit('STOP: wrong database')
    src.backup(dst)
    if dst.execute('PRAGMA quick_check').fetchall()!=[('ok',)]: raise SystemExit('STOP: backup integrity check failed')
PY
sha256sum "$backup/cipherion.sqlite" > "$backup/SHA256SUMS"
[[ $(readlink -f /opt/cipherion/current) = "$app" && $(systemctl show cipherion -p MainPID --value) = "$pid" ]] || fail 'Deployment changed during staging'
while read -r f old new; do
  if [[ -e $backup/code/$f ]]; then [[ -f $f && $(hash "$f") = $(hash "$backup/code/$f") ]] || fail "Changed during staging: $f";
  else [[ ! -e $f && ! -L $f ]] || fail "Changed during staging: $f"; fi
done < "$manifest"
echo "Backup: $backup"
restore(){
  local rc=$?; trap - EXIT INT TERM HUP; set +e
  echo 'ROLLBACK: restoring old code; database backup kept.' >&2
  while read -r f old new; do
    if [[ -f $backup/code/$f ]]; then cp -a -- "$backup/code/$f" "$work/restore-file" && mv -fT -- "$work/restore-file" "$f" || echo "Restore failed: $f" >&2
    else rm -f -- "$f"; fi
  done < "$manifest"
  systemctl restart cipherion || echo 'Restart failed; check service' >&2
  exit "${rc:-1}"
}
trap restore EXIT; trap 'exit 1' INT TERM HUP
while read -r f old new; do mv -fT -- "$work/update/$f" "$f"; [[ $(hash "$f") = "$new" ]]; done < "$manifest"
# Compute the exact shell version from actual local assets (preserves unrelated hotfixes).
version=$(python3 - <<'PY'
from pathlib import Path
import hashlib,base64
p=Path('public'); names=sorted(x.name for x in p.iterdir() if x.is_file() and x.suffix in ('.js','.css') and x.name!='sw.js')
def etag(b): return '"'+base64.urlsafe_b64encode(hashlib.sha256(b).digest()).decode().rstrip('=')[:22]+'"'
print(hashlib.sha256(''.join(etag((p/n).read_bytes()) for n in ['index.html']+names).encode()).hexdigest()[:12])
PY
)
systemctl restart cipherion
for attempt in {1..10}; do
  sleep 2
  if systemctl is-active --quiet cipherion && healthy && get "/?check=stories92-$RANDOM" | grep -Fq "/v/$version/boot.js"; then
    trap - EXIT INT TERM HUP
    rm -f -- "$manifest"; rmdir "$work/update/public" "$work/update/server" "$work/update" "$work"
    echo "OK: $version (PR #92, 480602a)"
    exit 0
  fi
done
fail 'New shell/health not verified'
