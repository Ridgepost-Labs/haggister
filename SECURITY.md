# Security Policy

## Supported versions

Security fixes are provided for the latest release line (currently **1.0.x**).

## Reporting a vulnerability

Please report security problems privately by email to **RPL@ridgepost-labs.net** instead of posting exploit details publicly. Include steps to reproduce and the affected version. Never send real deal details, notes, or other personal data; redact them.

This is a small volunteer project, so response times are best-effort. Please allow time for a fix before public disclosure.

## Scope and design notes

- In scope: the Electron main, preload and renderer code, IPC channels, local storage, packaging configuration, installer hooks, and icon/build scripts.
- Out of scope: third-party components such as Electron and Chromium; vulnerabilities requiring an attacker who already has code execution as your Windows user; and other software installed separately on the PC.
- Layer boundaries: overlay content protection is best effort and does not hide the window from a phone camera or someone in the room. Haggister does not listen, record, read files, or type into other programs.
- Secrets at rest: Haggister stores settings in `%APPDATA%\haggister\settings.json` and encrypted deals in `%APPDATA%\haggister\deals`. Encryption uses Electron `safeStorage`; if it is unavailable, saving is refused rather than writing plain text. There are no passwords or API keys.
- Network boundary: the renderer blocks navigation, new windows, downloads, all non-app requests, and every permission. The main process makes no network connections; there is no updater, telemetry, or publishing. The packaged app blocks the development settings-override environment variable.
- Packaging: the Windows installer is unsigned, so Windows may warn about it. The installed app contains no runtime npm packages and excludes tests, build scripts, logs, source maps, and local paths.
- Crash handling: the first page crash reloads once and resets the unsaved flag. A second crash within a minute stops reloading and shows a system dialog from the main process with a single Quit button.