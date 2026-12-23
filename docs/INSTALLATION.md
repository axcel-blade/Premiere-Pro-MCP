# Installation

## Requirements

| Component | Version |
|---|---|
| Premiere Pro | 26.3 or later. Tested with 27.0.1. |
| Creative Cloud desktop app | Any recent version. It installs the plugin. There is a [way without it](#without-the-creative-cloud-app) on Windows. |
| Windows or macOS | Any version your Premiere Pro supports |
| Node.js | 20.12 or later |
| pnpm | 10, through `corepack enable` |

## One-line installer

Read a script before you run it.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Premiere-Pro-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Premiere-Pro-MCP/install.sh | bash
```

The installer downloads the latest release, checks its SHA-256, and installs it to `%LOCALAPPDATA%\PremiereProMCP` or
`~/Library/Application Support/PremiereProMCP`. It then installs the plugin and adds the server to the
[MCP clients it finds](CLIENTS.md).

On Windows, the installer also installs Node.js, pnpm and Python if they are missing, with winget and npm. On macOS, it installs Node.js with Homebrew, and pnpm.

## From source

```powershell
git clone https://github.com/axcel-blade/Premiere-Pro-MCP.git
cd Premiere-Pro-MCP
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

On macOS, run `./scripts/install.sh` instead. The script installs dependencies, builds the server, installs the plugin and prints the
config to add to your [MCP client](CLIENTS.md).

## The Premiere Pro plugin

`pnpm install-plugin` installs the plugin through the Creative Cloud app. If that does not work, use one of these:

- **Creative Cloud app:** open `dist/premiere-pro-mcp_premierepro.ccx` with a double-click. The app warns that the plugin does not come
  from its marketplace.
- **UXP Developer Tool**, without packaging: see [DEVELOPMENT.md](DEVELOPMENT.md#working-on-the-plugin). The plugin then has to be loaded
  again after each restart of Premiere Pro.

Then restart Premiere Pro. The plugin starts with it, even when its panel is closed. The panel,
**Window > UXP Plugins > Premiere Pro MCP**, should say "Ready".

### Without the Creative Cloud app

On Windows, Premiere Pro 27.0.1 also loads plugins from a folder, but only if no plugin was ever installed through Creative Cloud (there
is no `%APPDATA%\Adobe\UXP\PluginsInfo\v1\premierepro.json`). Adobe does not document this, so a later version may stop doing it.
Run this in the project folder, again after each update, and restart Premiere Pro:

```powershell
robocopy premiere-scripts\plugin "$env:APPDATA\Adobe\UXP\Plugins\External\com.axcelblade.premiere-pro-mcp_1.0.0" /MIR /XF *.ts
```

The folder name is the plugin's id and version from `premiere-scripts/plugin/manifest.json`. Delete the folder to remove the plugin.

## Check it

Restart your MCP client and ask: *"Check the Premiere Pro status."* It should name your Premiere Pro version and project.
If not, run `scripts\diagnostics.ps1` (macOS: `./scripts/diagnostics.sh`) and see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Uninstall

Remove the plugin in the Creative Cloud app under **Plugins > Manage plugins** (or delete its folder, if you copied it), delete the install folder and `~/.premiere-pro-mcp`, and
remove the `premiere-pro` entry from your MCP client's config.
