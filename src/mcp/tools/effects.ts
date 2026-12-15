import { z } from "zod";
import { at, clipId, clipIds } from "../../schemas/common.js";
import { DESTRUCTIVE, json, READ, WRITE, type ToolContext } from "./registry.js";

const channel = z.number().min(0).max(1);
const value = z.union([
  z.number(),
  // Refused by the plugin, with the reason.
  z.string(),
  z.boolean(),
  z.tuple([z.number(), z.number()]),
  z.object({ red: channel, green: channel, blue: channel, alpha: channel.default(1) }).strict(),
]);
const keyframe = z
  .object({ at: at.describe("Timeline time in seconds"), value, interpolation: z.enum(["linear", "bezier", "hold"]).default("linear") })
  .strict();
const effect = z.number().int().min(0).describe("Effect index from get_clip");
const position = z.enum(["start", "end"]).default("end").describe("Which end of the clip");

export function effectTools({ tool, bridge }: ToolContext): void {
  tool(
    "get_clip",
    "Get a clip's effects and their parameters, including built-in ones such as Motion (position, scale, rotation), Opacity and Volume. The volume Level is not in dB: 0.1778 is 0 dB, and Level = 10^((dB - 15) / 20).",
    READ,
    { clip: clipId },
    async (input) => json(await bridge.call("get_clip", input)),
  );

  tool(
    "list_effects",
    "List the installed video effects, audio effects or video transitions.",
    READ,
    {
      kind: z.enum(["video", "audio", "transition"]),
      query: z.string().optional().describe("Part of the name"),
      limit: z.number().int().min(1).max(500).default(100),
    },
    async (input) => json(await bridge.call("list_effects", input)),
  );

  tool(
    "apply_effect",
    "Add an effect to clips. Returns its parameters for set_effect_param.",
    WRITE,
    { clips: clipIds, effect: z.string().min(1).describe("name or matchName from list_effects") },
    async (input) => json(await bridge.call("apply_effect", input)),
  );

  tool("remove_effect", "Remove an effect from a clip. Built-in effects such as Motion cannot be removed.", DESTRUCTIVE, { clip: clipId, effect }, async (input) =>
    json(await bridge.call("remove_effect", input)),
  );

  tool(
    "set_effect_param",
    "Set an effect parameter to one value, or animate it with keyframes. Either way, its existing keyframes are replaced. Read the current value with get_clip first, and keep its type and scale. Check the result with get_frames.",
    WRITE,
    {
      clip: clipId,
      effect,
      param: z.number().int().min(0).describe("Parameter index from get_clip"),
      value: value.optional().describe("Number, true or false, [x, y], or a color with channels from 0 to 1"),
      keyframes: z.array(keyframe).min(1).max(200).optional(),
    },
    async (input) => {
      if ((input.value === undefined) === (input.keyframes === undefined)) throw new Error("Give either value or keyframes");
      return json(await bridge.call("set_effect_param", input));
    },
  );

  tool(
    "add_transition",
    "Add a video transition at the start or end of video clips.",
    WRITE,
    {
      clips: clipIds,
      transition: z.string().min(1).describe('matchName from list_effects with kind "transition"'),
      position,
      duration: z.number().min(0.04).max(60).default(1).describe("Seconds"),
    },
    async (input) => json(await bridge.call("add_transition", input)),
  );

  tool("remove_transition", "Remove the video transition at the start or end of video clips.", DESTRUCTIVE, { clips: clipIds, position }, async (input) =>
    json(await bridge.call("remove_transition", input)),
  );
}
