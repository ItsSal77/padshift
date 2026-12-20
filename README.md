<p align="center">
  <img src="app/assets/icon.png" alt="Padshift logo" width="120">
</p>

<h1 align="center">Padshift</h1>
<p align="center"><b>Every controller, one app.</b><br>
Use any controller in any PC game. Free, no ads, no account.</p>

<p align="center">
  <a href="../../releases/latest"><b>⬇ Download for Windows</b></a> · Linux coming soon
</p>
<p align="center">
  <a href="https://ko-fi.com/saleh77"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi"></a>
</p>

<p align="center">
  <img src="docs/img/main-3d.png" alt="Padshift showing a DualSense in 3D, played as an Xbox controller" width="860">
</p>

---

Padshift makes your controller look like the one a game expects. Plug in a PS5, PS4, PS3, Xbox, Switch Pro or an unusual USB pad, and games see an Xbox controller, a PS5 controller or whatever you pick. Buttons, on-screen icons and vibration just work.

It replaces DS4Windows, DSX and the old Xbox 360 tools with one app.

## See it in action

https://github.com/user-attachments/assets/6be4128f-b3dc-47f3-9c60-a7133bf2832d

## Features

- **Any controller:** DualSense, DualShock 4, DualShock 3, Xbox One / Series, Xbox 360, Switch Pro, and unknown pads, with the layout guessed automatically.
- **Play as:** Xbox One / Series, Xbox 360, PS5, PS4 or Switch Pro.
- **Plug and play:** a new controller works in games as soon as you connect it, over a cable or Bluetooth.
- **Remap any button** by clicking it on the picture.
- **Sticks and triggers:** dead zones (fixes drift), response curves, instant trigger.
- **DualSense:** adaptive triggers (from the game or your own effects), lightbar, vibration.
- **3D view:** a realistic model of your controller that tilts with your hands, live.
- **Hide the real controller** from games, so they don't see two.
- **Live delay meter:** the bottom bar shows exactly how much delay Padshift adds (usually well under 1 ms).
- **10 languages:** English, Arabic, Spanish, Portuguese, French, German, Russian, Turkish, Chinese and Japanese.
- **Updates itself** from this page, and shows what's new after each update.

<p align="center">
  <img src="docs/img/main-2d.png" alt="A DualShock 4 played as an Xbox controller, purple theme" width="420">
  <img src="docs/img/settings.png" alt="Settings" width="420">
</p>
<p align="center">
  <img src="docs/img/welcome.png" alt="The welcome tour" width="420">
  <img src="docs/img/whats-new.png" alt="The What's new card after an update" width="420">
</p>

## Install

1. Download **Padshift-x.y.z-Windows-x64.zip** from the [latest release](../../releases/latest).
2. Unzip it anywhere, for example your Desktop or Documents. Not in Program Files.
3. Double-click **Padshift.exe**.
   - Windows may say "Windows protected your PC" the first time. Click **More info**, then **Run anyway**. (The app isn't code-signed yet.)
4. The short welcome tour installs two small free drivers with one click (Windows asks once).
5. Connect your controller and press any button. That's it.

Keep Padshift running in the tray (next to the clock) while you play.

**Requirements:** Windows 10 or 11, 64-bit.

| Platform | Status |
|---|---|
| Windows 10 / 11 (64-bit) | ✅ Available |
| Linux | 🚧 Coming soon |

## Is it safe?

Fair question. Padshift is new, it isn't code-signed yet, and it installs drivers, which is exactly the kind of thing you should be careful with. So here is what it really does.

**What it does.** It reads your controller and creates a virtual one (Xbox, PS5 and so on) that games see instead. That's the whole job.

**The two drivers, and why.** A game only sees a controller if Windows thinks one is plugged in, so Padshift needs two free, open-source drivers:

- [usbip-win2](https://github.com/vadimgrn/usbip-win2) 0.9.8.1 lets Padshift plug in the virtual controller. It's signed by Microsoft.
- [HidHide](https://github.com/nefarius/HidHide) 1.5.230 hides your real controller from games, so they don't see two.

They're only installed when you click Install in the welcome tour, and Windows asks for your permission first. Both installers come inside the zip, and Padshift checks that they're the exact files it expects and properly signed before it runs them. If those copies are missing or were changed, it gets the same drivers from their official sources instead (their GitHub pages, or winget for HidHide). Hiding a controller also asks for permission, because HidHide's settings need admin rights.

**When it goes online.**

- To check this GitHub page for a new version: 5 seconds after it starts, then every 6 hours. Updates only come from GitHub, and each one is checked against its `.sha256` file before it's installed. You can turn this off in Settings → About, and then it only checks when you press Check now.
- To download the drivers, but only if the copies in the zip are missing or changed.

That's all. No telemetry, no analytics, no crash reports, no account, no ads. The Support button only opens [ko-fi.com/saleh77](https://ko-fi.com/saleh77) in your browser; the app doesn't send anything to Ko-fi.

**Your data stays on your PC.** Settings and logs are in `%APPDATA%\Padshift`. "Copy report" puts text on your clipboard, and nothing is sent unless you paste it somewhere yourself.

**What's open and what isn't.** The app itself (window, settings, updater and driver installer) is in `app/` in this repository, so you can read it. The controller engine, `padshift-core.exe`, is not open source. Its only network use is a connection to VIIPER on your own PC (127.0.0.1); it has no code for reaching websites. [VIIPER](https://github.com/Alia5/VIIPER) is open source, and Padshift starts it with its own update check turned off.

**Antivirus results.** I scanned the 1.0.4 zip on VirusTotal: 62 of 63 engines found nothing ([see the scan](https://www.virustotal.com/gui/file/4db99a59ceaed55fe9e9472942b95174a1e09e84662566eb63deea653bc55aac)). The one hit is Rising, with an automatic AI guess (`Trojan.Kryptik@AI.94`). Malwarebytes on my own PC found nothing either. Guesses like that are common for new programs that aren't signed yet.

## Updates

Padshift checks this page for new versions and installs them by itself the next time it starts. Your controllers and settings are kept. You can turn this off in Settings → About.

## Controller not showing up?

Click **Devices** at the top of the app. The Windows check there explains what's wrong in plain words (a charge-only cable, a missing driver, a controller hidden by another app) and offers a fix. If it's still missing, press **Copy report** and [open an issue](../../issues/new) with it.

## Support

Padshift is free and will stay free. If it saved you some hassle, you can buy me a coffee. Thank you!

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/saleh77)

## Credits

Padshift is built on great free software:

- [SDL](https://www.libsdl.org/) reads controllers, with layouts from [SDL_GameControllerDB](https://github.com/mdqinc/SDL_GameControllerDB).
- [VIIPER](https://github.com/Alia5/VIIPER) and [usbip-win2](https://github.com/vadimgrn/usbip-win2) create the virtual controllers.
- [HidHide](https://github.com/nefarius/HidHide) hides the real controller from games.
- [Electron](https://www.electronjs.org/) and [three.js](https://threejs.org/) run the app and the 3D view.

Controller pictures: Gamepad Asset Pack by AL2009man (MIT) and gamepadviewer-skins by frolovlife (MPL-2.0).

3D models, all [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), adapted for Padshift (moving parts and button glow added):

| Controller | Model | Artist |
|---|---|---|
| PS5 DualSense | [Playstation 5 Dualsense](https://sketchfab.com/3d-models/playstation-5-dualsense-878c1f882808477ab81c2fe86d5a3936) | AHarmlessPotato |
| PS4 DualShock 4 | [DualShock 4 Wireless Controller](https://sketchfab.com/3d-models/dualshock-4-wireless-controller-96d285ca2f974c2c8dab003852e2f4c7) | albertolicea00 |
| PS3 DualShock 3 | [Gamepad Sony DualShock 3](https://sketchfab.com/3d-models/a7c82b41d2524ffeba28798b357daebd) | NPCxBot |
| Xbox One / Series | [Xbox One Controller](https://sketchfab.com/3d-models/3b6e6d2bb187444ea66c27708cf861de) | tive-o |
| Xbox 360 | [xbox 360 controller (improvised) - Game Asset](https://sketchfab.com/3d-models/xbox-360-controller-improvised-game-asset-86824064287b4c1fbc8810f5144b611e) | ScreamingHomie |
| Switch Pro | [Nintendo Switch Pro Controller](https://sketchfab.com/3d-models/nintendo-switch-pro-controller-7b739b6bde5445e3ba4b861ed84fdfdf) | wdwadwadawfef4tr454feewdf |

Full licence texts are in `packaging/win/THIRD-PARTY-NOTICES.txt` and `packaging/win/LICENSES/`, and ship with every download.

## License

Padshift's own code in this repository is under the [MIT License](LICENSE). The third-party parts it includes (controller pictures, 3D models, fonts, sounds and three.js) keep their own licences, listed in `packaging/win/THIRD-PARTY-NOTICES.txt`. The controller engine (`padshift-core.exe`), VIIPER and the drivers aren't in this repository, so this licence doesn't cover them.

## What's in this repository

- `app/`: the Padshift app (Electron): interface, 3D view, translations, settings, updater.
- `packaging/win/`: the notes and licence files that go into the Windows zip.
- `tools/models/`: scripts that prepared the controller pictures and 3D models.
- `tools/build/`: the build kit that makes each Windows release zip, and its tests (see `tools/build/BUILD.md`).

The controller engine (`padshift-core.exe`) ships as a ready-made program inside each release. Its source isn't part of this repository.

PlayStation, DualSense, DualShock, Xbox and Nintendo Switch are trademarks of their owners. Padshift isn't affiliated with or endorsed by Sony, Microsoft or Nintendo.
