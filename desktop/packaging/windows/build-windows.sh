#!/usr/bin/env bash
# Собирает Cipherion-Setup-<версия>.exe для Windows x64. Работает и на Linux (нужны mingw-w64, nsis, imagemagick),
# и в Git Bash на Windows. JDK для Windows (папка с jmods) — в WIN_JDK; jlink берётся из JDK 21, на котором идёт сборка.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DESKTOP="$(cd "$HERE/../.." && pwd)"
VERSION="${VERSION:-$(grep '^cipherionVersion=' "$DESKTOP/gradle.properties" | cut -d= -f2)}"
ORIGIN="${CIPHERION_ORIGIN:-$(grep '^cipherionOrigin=' "$DESKTOP/gradle.properties" | cut -d= -f2)}"
WIN_JDK="${WIN_JDK:?укажите WIN_JDK — JDK 21 для Windows x64 (с папкой jmods)}"
OUT_DIR="${OUT_DIR:-$DESKTOP/build/windows}"
GRADLE="${GRADLE:-gradle}"
JLINK="${JLINK:-jlink}"
STAGE="$OUT_DIR/stage"
rm -rf "$STAGE"; mkdir -p "$STAGE"

echo "== jar-файлы для Windows (версия $VERSION)"
(cd "$DESKTOP" && $GRADLE --no-daemon -q -Ptarget=windows -PappVersion="$VERSION" -PcipherionOrigin="$ORIGIN" appJars)
mkdir -p "$STAGE/app"; cp "$DESKTOP"/build/app-jars/*.jar "$STAGE/app/"
# Нативные библиотеки других систем в установщике не нужны.
rm -f "$STAGE"/app/*-linux-*.jar "$STAGE"/app/*-macos-*.jar
python3 "$HERE/strip-icons.py" "$STAGE/app" || python "$HERE/strip-icons.py" "$STAGE/app"

echo "== урезанная Java для Windows"
"$JLINK" --module-path "$WIN_JDK/jmods" \
  --add-modules java.base,java.desktop,java.logging,java.naming,java.net.http,java.prefs,java.sql,java.xml,java.management,jdk.crypto.ec,jdk.crypto.cryptoki,jdk.unsupported,jdk.accessibility,jdk.zipfs,jdk.charsets,jdk.localedata \
  --include-locales=en,ru --strip-debug --no-header-files --no-man-pages --compress=zip-6 --output "$STAGE/runtime"

echo "== Cipherion.exe"
convert "$DESKTOP/src/main/resources/icon.png" -define icon:auto-resize=256,64,48,32,24,16 "$OUT_DIR/cipherion.ico"
cp "$OUT_DIR/cipherion.ico" "$HERE/cipherion.ico"
IFS=. read -r MA MI PA <<< "${VERSION%%-*}"
x86_64-w64-mingw32-windres -DVER_MAJOR="$MA" -DVER_MINOR="$MI" -DVER_PATCH="${PA:-0}" -DVER_STRING="\\\"$VERSION\\\"" -I "$OUT_DIR" "$HERE/launcher.rc" -O coff -o "$OUT_DIR/launcher.res"
x86_64-w64-mingw32-gcc -O2 -municode -mwindows -s -I "$WIN_JDK/include" -I "$WIN_JDK/include/win32" -o "$STAGE/Cipherion.exe" "$HERE/launcher.c" "$OUT_DIR/launcher.res" -lshell32

echo "== установщик"
makensis -V2 -DVERSION="$VERSION" -DSRC="$STAGE" -DOUT="$OUT_DIR/Cipherion-Setup-$VERSION.exe" "$HERE/installer.nsi"
rm -f "$HERE/cipherion.ico"
ls -la "$OUT_DIR/Cipherion-Setup-$VERSION.exe"
sha256sum "$OUT_DIR/Cipherion-Setup-$VERSION.exe" 2>/dev/null || true
