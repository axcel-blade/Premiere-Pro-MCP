import { mkdir, readFile, rm } from "node:fs/promises";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { findPresets } from "../../premiere/presets.js";
import { at, overwrite } from "../../schemas/common.js";
import { inputFile, outputFile } from "../../utils/paths.js";
import { JOB_WAIT_S, json, READ, WRITE, type ToolContext } from "./registry.js";

const MAX_FRAMES = 6;
const EXTENSIONS = { fcpxml: ".xml", otio: ".otio", aaf: ".aaf" };

interface FramesResult {
  sequence: string;
  width: number;
  height: number;
  frames: { at: number; path?: string; error?: string }[];
}

export function outputTools({ tool, bridge, config }: ToolContext): void {
  tool(
    "get_frames",
    `See the open sequence as images, with all tracks and effects applied (up to ${MAX_FRAMES}). Use it to check an edit.`,
    READ,
    {
      times: z.array(at).min(1).max(MAX_FRAMES).optional().describe("Seconds. Omit for the frame at the playhead."),
      size: z.number().int().min(128).max(1920).default(960).describe("Long edge in pixels"),
    },
    async (input) => {
      const folder = bridge.previewDir();
      await mkdir(folder, { recursive: true });
      try {
        const { frames, ...info } = await bridge.call<FramesResult>("get_frames", { ...input, folder });
        const content: CallToolResult["content"] = [{ type: "text", text: JSON.stringify(info) }];
        for (const { path, ...frame } of frames) {
          content.push({ type: "text", text: JSON.stringify(frame) });
          if (path) content.push({ type: "image", data: (await readFile(path)).toString("base64"), mimeType: "image/jpeg" });
        }
        return { content, isError: frames.every((f) => !f.path) };
      } finally {
        await rm(folder, { recursive: true, force: true }).catch(() => {});
      }
    },
  );

  tool(
    "list_export_presets",
    "List export presets: the user's own from Media Encoder, and those that come with Premiere Pro.",
    READ,
    { query: z.string().default("").describe("Part of the name"), limit: z.number().int().min(1).max(500).default(100) },
    async ({ query, limit }) => {
      const presets = (await findPresets()).filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
      return json({ total: presets.length, presets: presets.slice(0, limit) });
    },
  );

  tool(
    "export_sequence",
    `Export the open sequence to a video, audio or image file. If it takes over ${JOB_WAIT_S} seconds, it continues in the background and returns a jobId for job_status.`,
    WRITE,
    {
      path: z.string().describe("Absolute output path. Its extension must match the preset's format."),
      presetPath: z.string().describe("Absolute .epr path from list_export_presets"),
      range: z.enum(["entire", "in_out"]).default("entire"),
      mode: z.enum(["premiere", "media_encoder"]).default("premiere").describe("Export in Premiere Pro, or add to Adobe Media Encoder's queue"),
      overwrite,
    },
    async ({ path, presetPath, overwrite, ...input }) =>
      json(
        await bridge.call("export_sequence", {
          ...input,
          // Presets are only read, and Adobe's own are in folders the user would not think to allow.
          presetPath: inputFile(presetPath, { ...config, allowedPaths: [] }, ".epr"),
          path: await outputFile(path, config, { overwrite }),
          waitSeconds: JOB_WAIT_S,
        }),
      ),
  );

  tool(
    "export_timeline",
    "Export the open sequence as a timeline file for other editing software: Final Cut Pro XML (.xml), OpenTimelineIO (.otio) or AAF (.aaf). After an AAF export, Premiere Pro may show a log that the user must close.",
    WRITE,
    { path: z.string().describe("Absolute path"), format: z.enum(["fcpxml", "otio", "aaf"]).default("fcpxml"), overwrite },
    async ({ path, format, overwrite }) =>
      json(await bridge.call("export_timeline", { format, path: await outputFile(path, config, { extension: EXTENSIONS[format], overwrite }) })),
  );

  tool("job_status", "Check a background import, export or scene detection.", READ, { jobId: z.string() }, async (input) =>
    json(await bridge.call("job_status", input)),
  );
}
