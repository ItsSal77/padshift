#!/bin/bash
# Builds Padshift-X.Y.Z-Windows-x64.zip (+ .sha256) from the repo, using the previous release's
# Windows zip for everything that is not app code (Electron, the C core, VIIPER, drivers).
# usage: ./build.sh <repo dir> <previous release zip> <new version x.y.z> <output dir>
set -euo pipefail
REPO=$(realpath "$1"); PREV=$(realpath "$2"); V="$3"; OUT=$(realpath "$4")
KIT=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d)
grep -q "\"version\": \"$V\"" "$REPO/app/package.json" || { echo "app/package.json is not at version $V"; exit 1; }
(cd "$KIT/resedit" && [ -d node_modules ] || npm install --silent)
(cd "$W" && unzip -q "$PREV")
rm -f "$W/Padshift/START HERE (Arabic).txt"
mkdir -p "$W/stage" && cp -r "$REPO/app/package.json" "$REPO/app/src" "$REPO/app/assets" "$W/stage/"
(cd "$KIT/resedit" && npx --no-install @electron/asar pack "$W/stage" "$W/Padshift/resources/app.asar")
for f in "WHAT'S NEW.txt" "START HERE.txt" THIRD-PARTY-NOTICES.txt; do cp "$REPO/packaging/win/$f" "$W/Padshift/$f"; done
printf '{\n "app": "Padshift",\n "version": "%s",\n "platform": "win32-x64",\n "built": "%s"\n}' "$V" "$(date -u +%F)" > "$W/Padshift/version-info.json"
(cd "$KIT/resedit" && node ver.mjs "$W/Padshift/Padshift.exe" "$V")
# the exe refuses to start unless this hash matches app.asar's header
H=$(cd "$KIT/resedit" && node hash.cjs "$W/Padshift/resources/app.asar" | awk '{print $2}')
(cd "$KIT/resedit" && node setinteg.mjs "$W/Padshift/Padshift.exe" "$H")
Z="Padshift-$V-Windows-x64.zip"
mkdir -p "$OUT" && rm -f "$OUT/$Z"
(cd "$W" && zip -qr -9 -X -D "$OUT/$Z" Padshift)
(cd "$OUT" && sha256sum "$Z" | awk '{print $1"  "$2}' > "$Z.sha256" && cat "$Z.sha256")
unzip -tq "$OUT/$Z"
echo "files that differ from the previous zip:"; diff <(unzip -Z1 "$PREV" | sort) <(unzip -Z1 "$OUT/$Z" | sort) || true
cp "$W/Padshift/resources/app.asar" "$OUT/app-$V.asar"
rm -rf "$W"
echo "done: $OUT/$Z (app-$V.asar is the packed app, for the tests)"
