# Changelog

## v1.0.0 — 2026-12-26

First release of Haggister.

### Added
- Private, local-only Windows overlay for haggling over one price, with simple arithmetic suggestions and short lines to say.
- Goal and walk-away setup for higher or lower numbers, optional opening offer, up to eight trade items, plain-text notes, undo, previews, warnings, and the three-line suggestion strip with Accept/Hold labels where needed.
- Compact single-line limits display with hide/show and non-overlapping labels.
- Encrypted saved deals using Electron `safeStorage`, saved deal list with dates for older deals, and clear damaged-file handling.
- New magpie icon drawn from `assets/icon.svg`, with generated PNG, ICO and tray images.
- Unsigned per-user Windows x64 installer `Haggister-Setup-1.0.0.exe`, installer folder choice, no administrator prompt, no automatic updates, no publishing, and cleanup of the updater installer copy.
- Window size kept separately from move position so moves at non-100% display scaling do not change the saved size; hand resizes from every edge and corner are saved.
- Held Enter ignored on buttons and menu items; repeated page crashes stop reloading and show a main-process Quit dialog.
- `THIRD-PARTY-NOTICES.txt`, privacy notes, security policy, and updated user and developer README.