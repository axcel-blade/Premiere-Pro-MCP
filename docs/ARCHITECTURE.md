# Architecture

```
AI client ──stdio──> MCP server (Node.js) ──files in ~/.premiere-pro-mcp/bridge──> UXP plugin ──> Premiere Pro
```

Premiere Pro can be controlled only from inside, so a plugin does the work. UXP is Adobe's current plugin platform. The older
CEP and ExtendScript route is being retired. UXP plugins cannot run a server of their own, so the two sides exchange files. This needs no
network port.

## A call, step by step

1. The server checks the input against the tool's schema and writes `requests/<id>.json`.
2. The plugin looks for requests every 100 ms. It claims one by deleting the file, then runs the command.
3. It writes `responses/<id>.json`, which the server reads and deletes.

Both sides write responses and requests to a temporary file and rename it, so neither reads a half-written one. The plugin also
writes `status.json` every 2 seconds. The server uses it to tell whether the plugin is running and speaks the same protocol version.

If a call times out, the server deletes the request. If that works, Premiere Pro never started it, and the error is `TIMEOUT`.
If the file is already gone, the plugin has it, and the error is `OUTCOME_UNKNOWN`.

Long imports, exports and scene detection continue in the background. After 25 seconds the tool returns a job id for `job_status`.

## Edits

Premiere Pro accepts changes as *actions*. They must be created while the project is locked and run in a transaction, which becomes
one step in **Edit > Undo**. `transact` in `common.js` is the one place that does this.

Clip ids such as `V1:254016000000` hold the track and the start time in ticks, because the API gives clips no lasting id.
They change when a clip moves, so tools return the new ones.

Security is covered in [SECURITY.md](SECURITY.md).

## Code

| Path | Contents |
|---|---|
| `src/index.ts`, `src/server.ts` | Command line entry and MCP server |
| `src/config/` | Settings |
| `src/premiere/` | File bridge, plugin packing and installing, and the export preset search |
| `src/mcp/tools/` | Tools, one file per area |
| `src/schemas/` | Input types that several tools share |
| `src/utils/` | Path checks, transcript reading and ZIP writing |
| `premiere-scripts/plugin/` | The plugin: `bridge.js` runs the loop, `jobs.js` the background work, and `project.js`, `sequence.js`, `timeline.js`, `effects.js` and `output.js` hold the commands |
