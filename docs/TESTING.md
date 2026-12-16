# Testing

`pnpm test` runs everything that does not need Premiere Pro:

| Folder | What it covers |
|---|---|
| `tests/unit/` | Bridge failures, plugin packing and installing, transcripts and export presets |
| `tests/integration/` | The whole path from MCP client to plugin, against a simulated Premiere Pro |
| `tests/security/` | The folder limits |

The integration tests run the plugin's real source. `tests/helpers/fake-premiere.ts` stands in for Premiere Pro. It fails on any API it
does not know, and on actions created without the lock or added outside a transaction.

`pnpm typecheck` also checks the plugin against Adobe's published types.

## In Premiere Pro

With a project open:

```powershell
pnpm build
pnpm test:e2e
```

This runs the read-only tools against the Premiere Pro you have open. It changes nothing in the project.

The simulation cannot show how Premiere Pro itself behaves, so also run changed tools in Premiere Pro, in a new test project with freely
licensed videos. Check the result with `get_frames` or by opening the exported file. When Premiere Pro does something the simulation does
not, teach it to `fake-premiere.ts` and add a test. Results go in [TEST_REPORT.md](TEST_REPORT.md).
