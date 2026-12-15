# Premiere Pro MCP

[![CI](https://github.com/axcel-blade/Premiere-Pro-MCP/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/axcel-blade/Premiere-Pro-MCP/actions/workflows/ci.yml)
[![CD](https://github.com/axcel-blade/Premiere-Pro-MCP/actions/workflows/cd.yml/badge.svg)](https://github.com/axcel-blade/Premiere-Pro-MCP/actions/workflows/cd.yml)
[![Latest release](https://img.shields.io/github/v/release/axcel-blade/Premiere-Pro-MCP?display_name=tag&logo=github)](https://github.com/axcel-blade/Premiere-Pro-MCP/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-c4f82a)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-20.12%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/packaging-pnpm-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Premiere Pro](https://img.shields.io/badge/Premiere%20Pro-26.3%2B-9999FF)](https://www.adobe.com/products/premiere.html)
[![MCP](https://img.shields.io/badge/protocol-MCP-555)](docs/ARCHITECTURE.md)
[![Local only](https://img.shields.io/badge/bridge-local%20files-555)](SECURITY.md)

An MCP server that lets AI assistants (Claude Desktop, Claude Code, Cursor, any MCP client) work in **Adobe Premiere Pro**:
import media, build and trim sequences, add effects and titles, look at the frames, and export.

This project is not affiliated with Adobe.

```
AI client ──stdio──> MCP server ──files in ~/.premiere-pro-mcp──> UXP plugin ──> Premiere Pro
```

> **New, and tested on one computer.** The tools were tried in Premiere Pro 27.0.1 on Windows with real videos. Reading an existing
> transcript, Adobe Media Encoder and macOS are not tested. Work on a copy of your project, and see the [test report](docs/TEST_REPORT.md).

## Install

You need Premiere Pro 26.3 or later, the Creative Cloud desktop app (it installs the plugin), Node.js 20.12+ and pnpm.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Premiere-Pro-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Premiere-Pro-MCP/install.sh | bash
```

These work once the first release is published. Until then, install [from source](docs/INSTALLATION.md#from-source).

The installer adds the plugin and registers the server with the AI clients it finds. Then:

1. Restart Premiere Pro. The plugin starts with it. Its panel, **Window > UXP Plugins > Premiere Pro MCP**, shows "Ready".
2. Restart your AI client and ask: *"Check the Premiere Pro status, then describe the open sequence."*

## Tools

| Area | Tools |
|---|---|
| Project | `premiere_status`, `create_project`, `open_project`, `save_project`, `list_project_items`, `get_project_item`, `import_media`, `create_bin`, `update_project_item`, `delete_project_items`, `get_transcript` |
| Sequences | `list_sequences`, `get_sequence`, `get_selection`, `create_sequence`, `open_sequence`, `duplicate_sequence`, `delete_sequence`, `update_sequence`, `set_track`, `list_markers`, `add_markers`, `delete_markers` |
| Timeline | `add_clips`, `update_clips`, `remove_clips`, `duplicate_clip`, `insert_mogrt`, `detect_scenes` |
| Effects | `get_clip`, `list_effects`, `apply_effect`, `remove_effect`, `set_effect_param`, `add_transition`, `remove_transition` |
| Output | `get_frames`, `list_export_presets`, `export_sequence`, `export_timeline`, `job_status` |

Every input is described in [docs/TOOLS.md](docs/TOOLS.md).

## Documentation

- **Start:** [Installation](docs/INSTALLATION.md), [Clients](docs/CLIENTS.md), [Configuration](docs/CONFIGURATION.md), [Examples](docs/EXAMPLES.md), [Troubleshooting](docs/TROUBLESHOOTING.md)
- **Reference:** [Tools](docs/TOOLS.md), [Supported features](docs/SUPPORTED_FEATURES.md), [Limitations](docs/LIMITATIONS.md)
- **Project:** [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [Development](docs/DEVELOPMENT.md), [Testing](docs/TESTING.md), [Test report](docs/TEST_REPORT.md)
- **Community:** [Contributing](CONTRIBUTING.md), [Support](SUPPORT.md), [Report a vulnerability](SECURITY.md)

## License

[MIT](LICENSE)
