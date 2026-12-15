# Security

Tool inputs come from an AI model, which may have read untrusted content. The server therefore limits what any call can do.

- The plugin runs a fixed list of commands (`commands.js`). No tool runs code from the client.
- There is no network port, and the plugin asks for no network access. Any program running under your user account could write a request
  file, as it could already change your projects directly.
- `PREMIERE_PRO_MCP_ALLOWED_PATHS` limits the folders that opening, saving, importing and exporting may use. Export presets are the
  exception, because Adobe keeps them in its own folders. They are only read.
- Files are never overwritten unless the call says so.
- Deleting project items or sequences needs `confirm: true`.
- Nothing is saved until `save_project` is called, and timeline edits can be undone in Premiere Pro.

The plugin asks for access to all files, because UXP offers nothing between that and asking you for every file. The path limits are
checked by the server.

## Recommendations

- Set `PREMIERE_PRO_MCP_ALLOWED_PATHS` to your project, media and export folders. Without it, the tools can use any folder you can.
- Let your AI client ask before it runs a tool that makes changes.
- Work on a copy of the project or sequence for big edits.

To report a vulnerability, follow the [security policy](../SECURITY.md).
