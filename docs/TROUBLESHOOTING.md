# Troubleshooting

Start with `scripts\diagnostics.ps1` (macOS: `./scripts/diagnostics.sh`). It checks the plugin and the connection.

| Error | Meaning | What to do |
|---|---|---|
| `NOT_CONNECTED` | Premiere Pro is closed or still starting, or the plugin is not installed | Start Premiere Pro and close any dialog. Then check that **Window > UXP Plugins > Premiere Pro MCP** says "Ready". |
| `VERSION_MISMATCH` | The plugin and server are from different versions | Run `pnpm install-plugin` and restart Premiere Pro. |
| `TIMEOUT` | Premiere Pro was busy and never started the call. Nothing was changed. | Try again when Premiere Pro is idle. |
| `OUTCOME_UNKNOWN` | The call started but did not finish in time | Look for an open dialog. Check the project before trying again, because the change may still complete. |
| `NO_PROJECT`, `NO_SEQUENCE` | No project or no sequence is open | Open one, or use `open_project`, `open_sequence` or `create_sequence`. |
| `CLIP_NOT_FOUND` | The clip moved or was removed, so its id no longer exists | Call `get_sequence` again. |
| `EDIT_REJECTED` | Premiere Pro did not accept the change | Check the message. The track may be locked, or the clip has no more media to extend into. |
| `OVERLAP` | The change would put one clip on top of another | Trim or move the other clip in the same call, or remove it first. |
| `NO_TRANSCRIPT` | The clip has no transcript | Create one in Premiere Pro with **Window > Text > Transcript**. |
| `EXPORT_FAILED` | Premiere Pro did not accept the export or wrote no file | Check the preset and that its format matches the file extension. |

**The panel is not in the menu.** The plugin is not installed, or Premiere Pro is older than 26.3. See
[INSTALLATION.md](INSTALLATION.md#the-premiere-pro-plugin).

**A title shows the wrong font.** The template uses a font that is not on the computer, and Premiere Pro shows a "Resolve Fonts" dialog.
Install the font or choose another one in the Properties panel.
