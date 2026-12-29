# Limitations

These come from Adobe's UXP API:

- There is no razor tool. To cut a clip, remove it and add the parts with `add_clips`. The new parts do not have the old clip's effects.
- There is no undo command. Use **Edit > Undo** in Premiere Pro.
- Audio transitions, clip speed, new transcripts and captions cannot be added.
- Linked video and audio are separate clips. Give both ids to change them together.
- The text of motion graphics templates cannot be changed. In Premiere Pro 27.0.1, text that a plugin writes turns blank, so the server
  refuses it. Edit the text in the Properties panel. Colors, numbers and positions work.
- Premiere Pro lets a plugin place a clip on top of another one on the same track. The server refuses edits that would do this.
- A ripple delete closes the gap only if no clip on another track is in the way. The result says whether it closed.
- `duplicate_clip` with `mode: "insert"` pushes later clips on that track only, so linked audio can go out of sync. `add_clips` pushes all tracks.
- Audio with channels that do not fit the chosen track, such as 5.1, goes to another track.
- After an AAF export, Premiere Pro may show a log that the user must close.

These are limits of this project:

- **macOS is not tested in Premiere Pro.** CI runs the server, its simulated tests and the installer there.
- Timeline tools work on the open sequence only.
- `add_clips` sets a project item's in and out points for a moment to take part of it, then restores them. Each is its own undo step.
- `get_frames` returns up to 6 frames, and one call changes up to 200 clips (100 for `add_clips`).
- With `mode: "media_encoder"`, the export is only added to the queue. Its progress is not reported.
- Background jobs are forgotten when the plugin restarts.
- Premiere Pro versions before 26.3 are not supported.

What has been tested in Premiere Pro is in [TEST_REPORT.md](TEST_REPORT.md).
