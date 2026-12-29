# Test report

- **Date:** 2026-12-16
- **Environment:** Windows 11 Pro, Node.js 26.3.1, Premiere Pro 27.0.1
- **Method:** Automated tests, then every tool called through the built MCP server in Premiere Pro, in a new test project. Results were
  read back from Premiere Pro, looked at with `get_frames`, or checked by reading the exported file with ffprobe.

## Sample files

| File | Content | Source and license |
|---|---|---|
| `sintel_trailer-720p.mp4`, `sintel_trailer-480p.mp4` | 24 fps, 52 s, stereo | download.blender.org, © Blender Foundation, Creative Commons Attribution |
| `trailer_480p.mov` (Big Buck Bunny) | 25 fps, 33 s, 5.1 audio | download.blender.org, © Blender Foundation, Creative Commons Attribution |
| 24 PNG images | Image sequence | Made from the Sintel trailer |
| Motion graphics templates | Titles | Come with Premiere Pro |

## Passed in Premiere Pro

| Area | What was done |
|---|---|
| Projects | Create, open, save, save as, overwrite |
| Media | Import videos and an image sequence; bins; rename, move, label, in and out points; delete |
| Sequences | Create from clips and empty, open, duplicate, delete, change size, frame rate and range; tracks and markers |
| Timeline | Append, insert, overwrite, part of a clip, new tracks; move, trim, rename, disable; duplicate; remove with and without ripple |
| Scene detection | Markers, cuts and subclips |
| Effects | List, add and remove video and audio effects; numbers, points, colors, true or false; keyframes with hold, linear and bezier |
| Transitions | Cross dissolve added and removed |
| Templates | Placed titles and changed a color |
| Frames | Up to 5 frames in one call, with all tracks and effects |
| Export | H.264 of a whole sequence and of a range, with the right size and length; XML, OTIO and AAF |
| Long work | A 35-minute sequence exported in the background in 62 s, followed with `job_status` |
| `pnpm test:e2e` | All read-only checks pass |

## Problems found and fixed

Each was fixed, tested again in Premiere Pro, and has an automated test, except where noted.

| Problem | Now |
|---|---|
| Moving or extending a clip could leave two clips on top of each other | Refused with `OVERLAP` |
| `remove_effect` really removed Motion and other built-in effects | Refused |
| Writing a template's text blanked it. Nine ways of writing it were tried; all were rejected or blanked the text. | Refused. A limit of Premiere Pro 27.0.1. |
| `get_project_item` failed on bins | Works |
| Points that are not set were returned as -400000 | Left out |
| `add_clips` failed with only `in` or only `out` | Uses the start or end of the media |
| 5.1 audio that went to another track was not reported | Reported |
| A ripple delete did not say when the gap stayed open | Reported |
| AAF export waited until the user closed Premiere Pro's log | Returns when the file is written |
| Empty parts of a frame looked white (checked by eye, no automated test) | Black, as JPEG |
| Windows paths started with `\\?\`, nameless parameters were listed, and audio effects showed no values | Cleaned up |

## Automated checks

| Check | Result |
|---|---|
| Type check of the server, and of the plugin against Adobe's types (`@adobe/premierepro` 27.0.0) | Pass |
| Lint and build | Pass |
| 56 tests ([TESTING.md](TESTING.md)) | Pass |
| Release ZIP 1.0.0, installed to a new folder with the Windows installer; the server starts and lists 41 tools | Pass |
| Install site build | Pass |

## Not tested

- `get_transcript` on a clip that has a transcript. If its format is not recognized, the transcript is returned unchanged.
- `mode: "media_encoder"`, because Adobe Media Encoder is not installed. The server reports that correctly.
- Installing the plugin with the Creative Cloud app, which is not on the test computer. The plugin was copied to a folder
  ([INSTALLATION.md](INSTALLATION.md#without-the-creative-cloud-app)).
- `create_sequence` with a sequence preset, and Premiere Pro while minimized.
- Premiere Pro versions other than 27.0.1.
- Adding the server to client configs, which the CI workflow covers once it runs on GitHub.
- Premiere Pro on macOS. CI runs the installer and the simulated tests there.
