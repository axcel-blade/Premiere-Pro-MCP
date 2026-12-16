#!/usr/bin/env bash
# Installs dependencies, builds the server, installs the Premiere Pro plugin and prints the MCP client configuration.
#   ./scripts/install.sh [--no-plugin]
set -euo pipefail
cd "$(dirname "$0")/.."

command -v node >/dev/null || { echo "Node.js 20.12+ is required: https://nodejs.org" >&2; exit 1; }
command -v pnpm >/dev/null || { echo "pnpm is required: run 'corepack enable' or see https://pnpm.io/installation" >&2; exit 1; }

pnpm install --frozen-lockfile
pnpm build
[[ "${1:-}" == "--no-plugin" ]] || pnpm install-plugin

echo
echo "Add this to your MCP client config, such as ~/Library/Application Support/Claude/claude_desktop_config.json:"
node -p 'JSON.stringify({ mcpServers: { "premiere-pro": { command: "node", args: [process.argv[1]] } } }, null, 2)' "$PWD/dist/index.js"
echo "In Premiere Pro, open Window > UXP Plugins > Premiere Pro MCP. Then run ./scripts/diagnostics.sh to check the connection."
