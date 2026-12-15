#!/usr/bin/env bash
# Checks the runtime, Premiere Pro, the plugin and the connection.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "Node.js: $(node -v 2>/dev/null || echo 'not found')"
echo "pnpm: $(pnpm -v 2>/dev/null || echo 'not found (run: corepack enable)')"
if [[ -f "$ROOT/dist/index.js" ]]; then echo "Server: built"; else echo "Server: not built (run: pnpm build)"; fi

APPS=(/Applications/Adobe\ Premiere\ Pro*/Adobe\ Premiere\ Pro*.app)
if [[ -d "${APPS[0]}" ]]; then printf 'Premiere Pro: %s\n' "${APPS[@]}"; else echo "Premiere Pro: not found in /Applications"; fi
if pgrep -f "MacOS/Adobe Premiere Pro" >/dev/null; then echo "Premiere Pro: running"; else echo "Premiere Pro: not running"; fi

CCX="$ROOT/dist/premiere-pro-mcp_premierepro.ccx"
if [[ -f "$CCX" ]]; then echo "Plugin package: $CCX"; else echo "Plugin package: missing (run: pnpm build)"; fi

STATUS="$HOME/.premiere-pro-mcp/bridge/status.json"
if [[ ! -f "$STATUS" ]]; then
  echo "Connection: the plugin has never run. Install it, then open Window > UXP Plugins > Premiere Pro MCP in Premiere Pro."
elif node -e 'const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.exit(Date.now() / 1000 - s.time < 15 ? 0 : 1)' "$STATUS"; then
  echo "Connection: ok"
else
  echo "Connection: no recent sign of the plugin. Close any dialog in Premiere Pro, then open Window > UXP Plugins > Premiere Pro MCP."
fi
