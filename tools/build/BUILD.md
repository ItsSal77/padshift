# Padshift build kit

The C core (`padshift-core.exe`) and `viiper.exe` source is lost. Every release reuses them, together
with Electron 45.2.3 and the drivers, from the previous release's Windows zip. Only the app code
(`app/`) and the text files in `packaging/win/` change.

## Make a release X.Y.Z

1. In the repo: set `"version"` in `app/package.json`, add the version on top of
   `app/src/renderer/whatsnew.js` (all 10 languages) and on top of `packaging/win/WHAT'S NEW.txt`
   (the part above the `-----` line is what the update bar's "What's new" shows).
2. Download the previous release's `Padshift-<prev>-Windows-x64.zip` from GitHub.
3. `./build.sh <repo> <previous zip> X.Y.Z <output dir>`
   It packs `app/` into `resources/app.asar`, copies the text files, writes `version-info.json`,
   sets the exe version, stamps the asar integrity hash into `Padshift.exe` (without it the exe
   won't start), zips with `zip -qr -9 -X -D`, and writes the `.sha256` file.
4. Run the tests (below), send the zip to the maintainer to try on a Windows PC, and only then publish.
5. The maintainer publishes the release on GitHub: tag `vX.Y.Z`, both files attached. The updater needs
   exactly `Padshift-X.Y.Z-Windows-x64.zip` and `Padshift-X.Y.Z-Windows-x64.zip.sha256`.

## Tests (Linux, Electron 45.2.3 + Playwright, under xvfb-run)

The tests find the repo by themselves (they live in `tools/build/tests/`). Tell them where the
outside programs are: `ELECTRON=<path to the Electron 45.2.3 binary>` for the app tests, and
`PADSHIFT_PWSH=<path to pwsh>` for the e2e tests. Run `npm install` in `resedit/` once (build.sh
does it for you). Screenshots and temp folders the tests make stay next to them and are git-ignored.
Electron needs the swiftshader flags (`--use-angle=swiftshader --enable-unsafe-swiftshader`) and,
as root, `--no-sandbox`. `PADSHIFT_DEMO=1` + `PADSHIFT_DEMO_DIR` give 7 fake controllers.

- `tests/lang/check.js`: every language has every key and the same {placeholders}.
- `tests/app-t/run.js`: welcome, all 7 pads in 3D, clicks, 2D. `APPDIR=<packed asar>`; the asar must
  sit next to a `core` folder with the test core, or use the source `app/` folder.
- `tests/app-t/bug3d.js`: the 3D button stays through picture changes.
- `tests/app-t/kofi2.js`: the Support button in every theme and language opens Ko-fi.
- `tests/lt/news103.js`: the "What's new" card once after an update, and the update bar preview.
- `tests/e2e/`: the real update on Linux. `rebuild.sh` makes an "installed" copy (a renamed Electron
  binary + packed asar, in a folder with an odd name, with an old file to delete) and a newer zip;
  `drive2.js` lets it install by itself at start; `drive3.js` serves a fake GitHub release on
  127.0.0.1 (`PADSHIFT_UPDATE_FEED`) and clicks Check now -> download -> Restart and update.
  `PADSHIFT_PWSH` points at a PowerShell 7 for unzipping on Linux; `PADSHIFT_TEST_ARGS` passes
  `--no-sandbox` on to the installer and the reopened app (test machines only).

## How updates install (since 1.0.2)

`app/src/main/installer.js`: the old Padshift unzips the update to the temp folder and starts the NEW
Padshift.exe from there with `--padshift-install=<job.json>`, then quits. That one shows a small
"Updating" window, waits for the old Padshift to close, makes sure no file is in use (ending
Padshift's own helpers in that folder if needed), copies the files with `original-fs` (Electron's
normal fs treats app.asar as a folder), deletes the files in `OBSOLETE`, writes
`%APPDATA%\Padshift\update-result.json` + `update-log.txt`, and opens Padshift again.
If you remove a file from the release, add its name to `OBSOLETE` in installer.js.
