# Changelog

## Unreleased

## 1.2.2 — 2026-12-29

- The website shows the steps after installing under both Windows and macOS.

## 1.2.1 — 2026-12-29

- The website has instructions to uninstall, for Windows and macOS.
- The list of limitations says that macOS is not tested in Premiere Pro.

## 1.2.0 — 2026-12-29

- The installers can remove Premiere Pro MCP again: `-Uninstall` on Windows, `--uninstall` on macOS.

## 1.1.0 — 2026-12-23

### Added

- The Windows installer installs Node.js, pnpm and Python if they are missing.
- The macOS installer installs Node.js and pnpm if they are missing. Node.js needs Homebrew.

### Fixed

- The Windows installer now works on a computer with the default PowerShell script policy, where installing pnpm was blocked.
- The Windows installer no longer stops with an error when `python` is only the Microsoft Store placeholder. It now installs Python.
- The installers install pnpm 10, the version the project uses, instead of the newest one.
- The Windows installer keeps the PATH entries of the current session after it installs a program.

## 1.0.0 — 2026-12-16

- MCP server for Premiere Pro 26.3 and later with 41 tools: projects and bins, media import, transcripts, sequences, tracks and markers,
  timeline edits, motion graphics templates, scene detection, effects and keyframes, transitions, frame previews, and export.
- Premiere Pro UXP plugin that carries out the server's requests.
- Long imports, exports and scene detection continue in the background.
- Edits that would leave overlapping clips, remove a built-in effect or blank a template's text are refused.
- `install-plugin` command, installers for Windows and macOS, and an install site.
