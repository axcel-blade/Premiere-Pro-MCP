# Supported features

"Tested" means that it was run in Premiere Pro 27.0.1 on Windows with real videos ([TEST_REPORT.md](TEST_REPORT.md)). Every input is listed in [TOOLS.md](TOOLS.md).

| Feature | Tools | Status |
|---|---|---|
| Connection | `premiere_status` | Tested |
| Create, open and save projects | `create_project`, `open_project`, `save_project` | Tested |
| Project items and bins | `list_project_items`, `get_project_item`, `create_bin`, `update_project_item`, `delete_project_items` | Tested |
| Import | `import_media` | Tested |
| Transcripts | `get_transcript` | Tested only on a clip without a transcript |
| Sequences and tracks | `list_sequences`, `get_sequence`, `get_selection`, `create_sequence`, `open_sequence`, `duplicate_sequence`, `delete_sequence`, `update_sequence`, `set_track` | Tested |
| Markers | `list_markers`, `add_markers`, `delete_markers` | Tested |
| Timeline edits | `add_clips`, `update_clips`, `remove_clips`, `duplicate_clip` | Tested |
| Motion graphics templates | `insert_mogrt` | Tested. Text cannot be changed. |
| Scene detection | `detect_scenes` | Tested |
| Effects and keyframes | `get_clip`, `list_effects`, `apply_effect`, `remove_effect`, `set_effect_param` | Tested |
| Video transitions | `add_transition`, `remove_transition` | Tested |
| See frames | `get_frames` | Tested |
| Export presets | `list_export_presets` | Tested |
| Export | `export_sequence`, `export_timeline`, `job_status` | Tested, except Adobe Media Encoder |

What it cannot do is in [LIMITATIONS.md](LIMITATIONS.md).
