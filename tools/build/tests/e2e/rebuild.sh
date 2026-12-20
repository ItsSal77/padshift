#!/bin/bash
# reset the test: installed 1.0.2 (with the old Arabic file) and a 1.0.3 update zip, both from the current code
E=$(cd "$(dirname "$0")" && pwd); KIT=$(cd "$E/../.." && pwd); REPO=$(cd "$KIT/../.." && pwd); S=$(mktemp -d)
pkill -f "Padshift.exe" 2>/dev/null; sleep 1
for pair in "1.0.2|$E/inst/My Games [PC] - Player's Stuff/Padshift" "1.0.3|$E/new/Padshift"; do
  v="${pair%%|*}"; d="${pair#*|}"
  rm -rf $S/st && mkdir -p $S/st && cp -r "$REPO/app/package.json" "$REPO/app/src" "$REPO/app/assets" $S/st/
  sed -i "s/\"version\": \"[0-9.]*\"/\"version\": \"$v\"/" $S/st/package.json
  (cd "$KIT/resedit" && npx --no-install @electron/asar pack $S/st "$d/resources/app.asar")
  printf '{"app":"Padshift","version":"%s","platform":"linux-x64"}' "$v" > "$d/version-info.json"
done
echo "old arabic" > "$E/inst/My Games [PC] - Player's Stuff/Padshift/START HERE (Arabic).txt"
rm -rf "$E/Docs/Padshift Updates" "$E/cfg"; mkdir -p "$E/Docs/Padshift Updates"
(cd "$E/new" && zip -qr "$E/Docs/Padshift Updates/Padshift-1.0.3-Linux-x64.zip" Padshift)
rm -rf /tmp/padshift-update-* $S
