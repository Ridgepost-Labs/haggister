# Haggister

**A private, local-only overlay for haggling over one price.**

Haggister sits above your other windows. Before a talk, enter a goal and a walk-away number. During the talk, type each offer. Haggister shows where things stand, warns before you give too much away, and suggests a counteroffer with a short line to say.

Haggister is an old English dialect word for a magpie. The app does simple arithmetic on the numbers you type. It has no AI, accounts, telemetry, update checks, or network connections.

Publisher: Ridgepost Labs · Contact: RPL@ridgepost-labs.net · Website: https://ridgepost-labs.net

**Short notice:** It does simple math on the numbers you type. It is not legal or financial advice, and the decision is yours. It never listens or records.

## Install

1. Run `Haggister-Setup-1.0.0.exe`. The installer is on the project's GitHub Releases page: <https://github.com/Ridgepost-Labs/haggister/releases>.
2. Choose the folder where you want Haggister installed. The installer is for the current Windows user only and does not need an administrator prompt.
3. Start Haggister from the Start menu or the desktop shortcut.

The installer is **unsigned**, so Windows SmartScreen will show an “unknown publisher” warning. Only continue if you trust where the installer came from. The app does not install updates or publish anything.

### Uninstall

Uninstall Haggister from Windows **Settings → Apps → Installed apps**. Uninstalling removes the program. It leaves your saved deals and settings in `%APPDATA%\haggister`; to remove those too, delete that folder after uninstalling. Your saved deals are in `%APPDATA%\haggister\deals` and your settings are in `%APPDATA%\haggister\settings.json`.

## What it does

- Setup for either direction: **I want a higher number** or **I want a lower number**.
- Required goal and walk-away number; optional opening offer; currency sign and optional unit label (labels only).
- Up to eight things to trade, each **I can offer** or **I want to ask for**, with a tick when used.
- Number entry accepts `84000`, `84,000`, `$84,000`, `84000.50`, `84k`, `84.5k`, and `1.2m`; stores whole cents. Unclear forms such as `84.000`, `84,000k`, `84.000k`, `84,00`, negative numbers, and two numbers at once are refused with a reason.
- **They offered** and **I offered** entries: Enter previews the full number, Enter again saves, Esc cancels. Editing after a preview starts a new preview.
- Preview warnings appear before saving, with words and an icon. More than 30% from that side’s last offer is called out. Your own offers past walk-away need a separate confirmation whose default is Cancel.
- Undo removes the last offer and restores the earlier suggestion and lines.
- Three polite lines to say for each result, with **Next line** and **Copy**. For **Take theirs, or hold**, two lines accept their offer and one holds, with a small **Accept** or **Hold** label beside the line that is not copied. Lines use only on-screen numbers and your trade list. They never contain the walk-away number (the number is left out if a suggestion equals it), never describe a goal as a goal, and never invent facts.
- The overlay is small, always on top, movable, resizable, remembers its place, and moves back on screen if a monitor is removed. Its chosen width and height stay saved as their own values when it is moved, including at non-100% display scaling; only a hand resize changes them.
- **Hide my limits** covers the goal and walk-away number until pressed again. The choice stays as set when opening a saved deal until changed or quit.
- Tray icon with **Show / Hide**, **New deal**, **Settings**, and **Quit**. Only one copy runs.
- Default shortcuts, all changeable in Settings: show/hide `Ctrl+Alt+F5`, type their offer `Ctrl+Alt+F6`, type my offer `Ctrl+Alt+F7`, hide at once `Ctrl+Alt+F8`. Only the two typing shortcuts take keyboard focus. If another program already uses one, Settings says so.
- **Hide from screen sharing** uses Electron `setContentProtection`, on by default. This is best effort and may not work in every program. It does not hide the window from a phone camera or from someone in the room.

## One short worked example

Suppose you are asking for a higher salary. You set a goal of `$95,000`, a walk-away number of `$85,000`, and an opening offer of `$102,000`.

1. The other side offers `$80,000`. Type it under **They offered**, press Enter to preview, then Enter again to save it.
2. You offer `$102,000`. Type it under **I offered** and save it the same way.
3. The other side offers `$84,000`. Save it. Haggister now suggests **$98,500** and offers a line such as **“Could you do $98,500?”** for you to say or adapt.

You decide what to say and whether to accept anything. Haggister only does the arithmetic you entered.

## What it saves and where

- A deal stays in memory only unless you press **Save this deal**. The app warns before quitting or starting a new deal with unsaved offers.
- Saved deals are encrypted with Electron `safeStorage` in `%APPDATA%\haggister\deals` as `.haggister` files. If encryption is not available, saving is refused with an explanation; there is never a plain-text fallback.
- After the first save, later changes are saved automatically. Writes go to a temporary file first and then replace the saved file, so an interrupted save keeps the last good copy.
- Saved deals can be opened or deleted from the list. Saved deals and their offers show the date when they are not from today. A damaged or cut-short file shows a message and is not deleted automatically.
- Settings hold only settings in `%APPDATA%\haggister\settings.json`: window bounds, content protection and shortcuts. No logs of numbers, names, or notes. Electron also keeps its own technical files and caches in that folder.
- If the page crashes, the window reloads once, resets the unsaved flag, and says that offers which were not saved are gone. If it crashes again within a minute, it stops reloading and a system dialog from the main process offers **Quit**.

## Limits

- Windows 11 x64 only. One price per deal. No Linux, macOS, mobile app, cloud service, account, or installer signing.
- The suggestions are simple arithmetic, not financial, legal, or professional advice. You are responsible for your own decisions and for checking the numbers.
- Nothing is sent anywhere. Haggister has no network connection, telemetry, update check, or automatic publishing.
- Hiding the window from screen sharing is best effort and may not work in every program. It does not hide the window from a phone camera or someone in the room.
- The installer is unsigned, so Windows will warn about the installer.
- Saved deals depend on Windows protected storage. If that storage is unavailable or the saved file is damaged, Haggister says so and refuses to overwrite or silently discard it.
- Shortcuts can fail to register if another program already owns them; Settings says so. Only one copy of Haggister runs at a time.

## Responsible use

- Use Haggister as a private note-taking and arithmetic aid, not as a substitute for your own judgment.
- Do not rely on a suggestion without checking it against what you actually want and can accept. The decision is yours.
- Use the app only in situations where negotiation and note-taking are allowed, and follow applicable laws, workplace rules, and platform rules.
- Keep other people’s private information out of notes and deal names. Only save deals you are allowed to keep on this PC.
- If you share your screen, do not rely on screen protection alone to hide anything private.

## Privacy and security

- No listening, speech, recording, microphone, file reading, search, or typing into another program. The **Copy** button only writes the shown line to the clipboard when pressed.
- Notes and trade names are rendered as plain text with length limits, never as HTML.
- Electron with plain JavaScript: context isolation and sandbox on, Node integration off, strict content security policy, and sender and value checks on every IPC handler.
- Navigation, new windows, downloads, all non-app web requests, and every permission are refused. Settings cannot be redirected to another folder by an environment variable in the packaged app.
- Window placement rules are adapted from an earlier Ridgepost Labs project under the MIT License.
- See [PRIVACY.md](PRIVACY.md) for privacy notes, [SECURITY.md](SECURITY.md) for reporting a security problem, [CHANGELOG.md](CHANGELOG.md) for version history, and [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) for license texts.

## Developer steps

Requirements: Windows 11 x64, Node.js 22 or newer, npm, and Git for a source checkout. The installed app needs none of these.

```powershell
npm ci
npm start
```

The app has no runtime packages: `dependencies` is empty. It runs on Electron `45.8.2`, installed as a development dependency. `electron-builder` `26.18.0` and `@napi-rs/canvas` `1.2.1` are pinned development dependencies used only for building and icons; they are not included as app packages.

Make icons from `assets/icon.svg`:

```powershell
npm run make-icons
```

This writes `assets/icon.png` (512x512, transparent), `assets/tray.png` (32x32), and `assets/icon.ico` (16, 24, 32, 48, 64, 128 and 256). Rebuild the renderer bundle after changing files under `src`:

```powershell
npm run bundle
```

Tests:

```powershell
npm test
npm run test:electron
npm run test:main
```

`npm test` runs the pure Node tests with no window: worked examples, number formats, warnings, preview/save rules, undo, lines, encrypted storage, date formatting, crash-recovery policy, damage/crash cases, and a fixed-seed run of 200,000 made-up deals in both directions proving Rule 1.

`npm run test:electron` runs a hidden-window probe that never shows a window and uses no sound or microphone, and does not change your clipboard. It checks the real overlay UI, HTML-in-note rendering, encrypted saving, 200% text zoom, blocked web requests, refused permissions, held Enter, resize behavior messaging and blocked downloads/navigation.

`npm run test:main` launches the real `main.js` in a hidden harness: ten start/move/quit cycles at 100%, 110%, 125% and 150% forced display scaling, hand-resize tests at all edges and a corner, a quit-right-after-resize test, and a second-crash check with a stand-in for the system dialog.

Build the unsigned per-user Windows installer:

```powershell
npm run build:win
```

Output: `dist\Haggister-Setup-1.0.0.exe`. The installer lets the person choose the folder, runs for the current user only with no administrator prompt, and turns off automatic updates and publishing. The packaged app contains only the program, its required assets, `LICENSE`, and `THIRD-PARTY-NOTICES.txt`; tests, build scripts, source maps, Git files, logs, and local paths are excluded. Electron's own license files, including `LICENSES.chromium.html`, stay in the unpacked app.

Test files in the suite live in the operating system’s temporary folder and are removed afterward. All test deals are made up.

## License

MIT, Copyright (c) 2026 Ridgepost Labs. See [LICENSE](LICENSE).