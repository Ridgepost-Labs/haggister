# Haggister Privacy Notes

Haggister is a local desktop app with no account, no telemetry, no analytics, no ads, no update checks, and no automatic publishing. It makes no network connections.

## What is stored on your PC

Haggister stores only settings in `%APPDATA%\haggister\settings.json`:

- Window position and chosen size, content-protection choice, and shortcut choices.
- Saved deals are stored separately in `%APPDATA%\haggister\deals` as `.haggister` files. They are encrypted with Electron `safeStorage` (Windows protected storage) and can contain deal names, numbers, notes, and trade items.
- If Windows protected storage is not available, Haggister refuses to save a deal and explains why. It never falls back to plain text.
- Electron also creates its own technical files and caches in `%APPDATA%\haggister`; Haggister does not write logs of numbers, names, or notes there.

An unsaved deal stays in memory only. If the page crashes, unsaved offers are gone; the window reloads once and says so. A second crash within a minute stops reloading and a main-process system dialog offers **Quit**.

Uninstalling Haggister removes the program but leaves `%APPDATA%\haggister`. Delete that folder yourself if you also want to remove your saved deals and settings. The installer and uninstaller remove only the updater helper copy at `%LOCALAPPDATA%\haggister-updater\installer.exe` and remove that folder only if it is empty.

## What leaves your PC

Nothing leaves your PC. Haggister has no cloud service, no update service, and does not send data to any remote server.

- **No listening or recording:** Haggister never opens the microphone, records audio, or listens to speech.
- **No file reading or search:** Haggister only uses the numbers and text you type into its own window.
- **No typing into other programs:** Haggister only changes its own window.
- **Clipboard:** the **Copy** button writes only the line currently shown to your clipboard, and only when you press it.
- **Screen protection:** content protection is on by default so supported screen sharing and screen capture leave the Haggister window out. This is best effort and may not work in every program; it does not hide the window from a phone camera or from someone in the room.

## Your controls

- Delete an individual saved deal from the **Saved deals** list.
- Delete `%APPDATA%\haggister` to remove all saved deals and settings.
- Turn off **Hide from screen sharing** in Settings if you do not want content protection.
- Change or clear shortcuts in Settings.
- Uninstall Haggister from Windows **Settings → Apps → Installed apps**. Your saved deals and settings stay until you delete `%APPDATA%\haggister`.

## Responsible use

Haggister does simple arithmetic on the numbers you type. It is not legal or financial advice, and the decision is yours. Keep other people’s private information out of deal names and notes. Do not rely on screen protection alone if someone can see your screen or take a photograph of it.

## Security reporting

Please report security issues privately to RPL@ridgepost-labs.net as described in [SECURITY.md](SECURITY.md).