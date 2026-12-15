# Development

```powershell
pnpm install
```

| Command | Purpose |
|---|---|
| `pnpm dev` | Run the server from source, with reload |
| `pnpm build` | Compile `src/` to `dist/`, and pack the plugin as `dist/premiere-pro-mcp_premierepro.ccx` |
| `pnpm typecheck`, `pnpm lint` | Static checks, for the plugin too |
| `pnpm test` | All tests that do not need Premiere Pro |
| `pnpm test:e2e` | Read-only checks against the running Premiere Pro ([TESTING.md](TESTING.md)) |
| `pnpm docs:tools` | Regenerate [TOOLS.md](TOOLS.md). CI fails if it is out of date. |
| `pnpm install-plugin` | Pack the plugin and install it with the Creative Cloud app |
| `pnpm pack:release` | Build the release ZIP in `release/`. Run `pnpm build` first. |
| `pnpm smoke` | Check that the built server starts |
| `pnpm --dir site install`, then `pnpm --dir site dev` | Run the install site |

The folders are described in [ARCHITECTURE.md](ARCHITECTURE.md#code).

## Working on the plugin

1. In Premiere Pro, turn on developer mode under **Settings > Plugins**, then restart it.
2. In Adobe's UXP Developer Tool, choose **Add Plugin**, pick `premiere-scripts/plugin/manifest.json`, and choose **Load**.
3. Choose **Reload** after each change. **Debug** opens the console.

The plugin is plain JavaScript, so there is nothing to compile. Types in comments let `pnpm typecheck` check every call against
`@adobe/premierepro`.

## Adding a tool

1. Add a function to the matching file in `premiere-scripts/plugin/` and to its `commands`. Its name becomes the command.
   Make changes only through `transact`, and raise errors with `fail`.
2. Add the tool to the matching file in `src/mcp/tools/`. Check paths with `inputFile` or `outputFile`.
3. Teach `tests/helpers/fake-premiere.ts` any API it does not know, and add a test to `tests/integration/`.
4. Run `pnpm docs:tools`, add the tool to the README table, and update `CHANGELOG.md`.

If you change the request or response format, raise the protocol number in both `src/premiere/bridge.ts` and `bridge.js`.
Raise `minVersion` in `manifest.json` if you use an API newer than 26.3.
