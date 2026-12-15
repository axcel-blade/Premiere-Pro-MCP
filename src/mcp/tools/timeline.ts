import { z } from "zod";
import { at, clipId, clipIds, id, mode, track } from "../../schemas/common.js";
import { inputFile } from "../../utils/paths.js";
import { DESTRUCTIVE, JOB_WAIT_S, json, WRITE, type ToolContext } from "./registry.js";

const newClip = z
  .object({
    itemId: id,
    at: at.optional().describe("Seconds. Default: the end of the sequence."),
    videoTrack: track.default(1),
    audioTrack: track.default(1),
    in: at.optional().describe("Start in the source, in seconds"),
    out: at.optional().describe("End in the source, in seconds"),
  })
  .strict();

const clipChange = z
  .object({
    id: clipId,
    moveTo: at.optional().describe("New start of the whole clip"),
    start: at.optional().describe("Trim: new start in the timeline"),
    end: at.optional().describe("Trim: new end in the timeline"),
    name: z.string().min(1).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

// Most of these are marked destructive because they can replace clips that are already in the timeline.
export function timelineTools({ tool, bridge, config }: ToolContext): void {
  tool(
    "add_clips",
    "Place project items in the open sequence, in order. Use in and out to take only part of a clip; for several parts, repeat the itemId. Premiere Pro may put audio on another track, such as 5.1 audio on a new one. Returns the new clips with ids.",
    DESTRUCTIVE,
    { mode, clips: z.array(newClip).min(1).max(100) },
    async (input) => json(await bridge.call("add_clips", input)),
  );

  tool(
    "update_clips",
    "Move, trim, rename, enable or disable clips. Linked video and audio are separate clips here: give both ids to keep them in sync. Clips may not overlap on a track, so trim or move the neighbours in the same call. Returns the clips with their new ids.",
    DESTRUCTIVE,
    { clips: z.array(clipChange).min(1).max(200) },
    async (input) => {
      for (const { id, ...change } of input.clips) {
        if (change.moveTo !== undefined && (change.start !== undefined || change.end !== undefined)) throw new Error("Move and trim a clip in separate calls");
        if (Object.values(change).every((v) => v === undefined)) throw new Error(`Give at least one change for ${id}`);
      }
      return json(await bridge.call("update_clips", input));
    },
  );

  tool(
    "remove_clips",
    "Remove clips from the open sequence. With ripple: true, later clips on all tracks move left to close the gap, if no other clip is in the way. Give both the video and the audio id to remove both.",
    DESTRUCTIVE,
    { clips: clipIds, ripple: z.boolean().default(false) },
    async (input) => json(await bridge.call("remove_clips", input)),
  );

  tool(
    "duplicate_clip",
    "Copy a clip in the timeline, with its effects, to another time or track. Copies only that clip, not its linked audio or video, and mode insert pushes later clips on that track only.",
    DESTRUCTIVE,
    {
      clip: clipId,
      to: at.describe("Start of the copy, in seconds"),
      trackOffset: z.number().int().min(-98).max(98).default(0).describe("1 copies to the next track up, -1 to the one before"),
      mode,
    },
    async (input) => json(await bridge.call("duplicate_clip", input)),
  );

  tool(
    "insert_mogrt",
    "Place a motion graphics template (.mogrt), such as a title. get_clip shows its settings, and set_effect_param can change its colors, numbers and position. Plugins cannot change its text: the user does that in Premiere Pro's Properties panel.",
    DESTRUCTIVE,
    { path: z.string().describe("Absolute path"), at, videoTrack: track.default(2), audioTrack: track.default(1) },
    async (input) => json(await bridge.call("insert_mogrt", { ...input, path: inputFile(input.path, config, ".mogrt") })),
  );

  tool(
    "detect_scenes",
    `Find the shot changes inside a video clip, and add markers, cut the clip there, or make subclips. If it takes over ${JOB_WAIT_S} seconds, it continues in the background and returns a jobId for job_status.`,
    WRITE,
    { clip: clipId, action: z.enum(["marker", "cut", "subclip"]).default("marker") },
    async (input) => json(await bridge.call("detect_scenes", { ...input, waitSeconds: JOB_WAIT_S })),
  );
}
