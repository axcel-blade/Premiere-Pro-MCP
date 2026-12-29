# Configuration

## Settings

Both are optional. Set them in your MCP client's `env` block, or in a `.env` file in the project folder (see `.env.example`).
The client's values win.

| Variable | Default | Purpose |
|---|---|---|
| `PREMIERE_PRO_MCP_ALLOWED_PATHS` | no limit | Folders that opening, saving, importing and exporting may use, separated by `;` on Windows and `:` on macOS |
| `PREMIERE_PRO_MCP_TIMEOUT_MS` | `60000` | How long to wait for Premiere Pro to answer a call |

To add the server to a client, see [CLIENTS.md](CLIENTS.md).

## Installer options

| Windows | macOS | Environment variable | Effect |
|---|---|---|---|
| `-Version 1.0.0` | `--version 1.0.0` | `PREMIERE_PRO_MCP_VERSION` | Install that version |
| `-InstallDir D:\Tools` | `--dir ~/tools` | `PREMIERE_PRO_MCP_DIR` | Install folder |
| `-Archive file.zip` | `--archive file.zip` | | Install from a local release ZIP |
| `-NoClients` | `--no-clients` | `PREMIERE_PRO_MCP_CONFIGURE_CLIENTS=0` | Leave MCP client configs alone |
| `-Uninstall` | `--uninstall` | `PREMIERE_PRO_MCP_UNINSTALL=1` | Remove Premiere Pro MCP ([details](INSTALLATION.md#uninstall)) |
| `-NoPlugin` | `--no-plugin` | `PREMIERE_PRO_MCP_INSTALL_PLUGIN=0` | Do not install the Premiere Pro plugin |

The install folder's contents are replaced on every run, except `.env`. Use a folder of its own.
