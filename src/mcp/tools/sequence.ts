import { z } from "zod";
import { at, id } from "../../schemas/common.js";
import { inputFile } from "../../utils/paths.js";
import { DESTRUCTIVE, json, READ, WRITE, type ToolContext } from "./registry.js";

const itemId = id.optional().describe("A project item. Omit for the open sequence.");

const marker = z
  .object({
    at,
    name: z.string().default(""),
    comments: z.string().default(""),
    duration: at.default(0),
    type: z.enum(["comment", "chapter", "weblink"]).default("comment"),
    color: z.number().int().min(0).max(7).optional().describe("Position in Premiere Pro's list of marker colors, from 0"),
  })
  .strict();

export function sequenceTools({ tool, bridge, config }: ToolContext): void {
  tool("list_sequences", "List the project's sequences with size, frame rate and duration.", READ, {}, async () => json(await bridge.call("list_sequences")));

  tool(
    "get_sequence",
    "Get the open sequence: settings, playhead, tracks, and clips with ids. Times are in seconds. A clip's speed is given only when it is not normal, and enabled only when it is off.",
    READ,
    {
      from: at.optional().describe("Only clips after this time"),
      to: at.optional().describe("Only clips before this time"),
      limit: z.number().int().min(1).max(1000).default(200),
    },
    async (input) => json(await bridge.call("get_sequence", input)),
  );

  tool("get_selection", "Get the clips selected in the timeline and the items selected in the Project panel.", READ, {}, async () =>
    json(await bridge.call("get_selection")),
  );

  tool(
    "create_sequence",
    "Create a sequence and open it. Give itemIds to match the first clip's settings and place the clips in order, or presetPath to use a sequence preset.",
    WRITE,
    {
      name: z.string().min(1),
      itemIds: z.array(id).min(1).max(200).optional(),
      presetPath: z.string().optional().describe("Absolute .sqpreset path"),
      binId: id.optional().describe("Bin for the new sequence. Works with itemIds only."),
    },
    async ({ presetPath, ...input }) => {
      if (input.itemIds && presetPath) throw new Error("Use itemIds or presetPath, not both");
      if (input.binId && !input.itemIds) throw new Error("binId works with itemIds only");
      return json(await bridge.call("create_sequence", { ...input, presetPath: presetPath && inputFile(presetPath, config, ".sqpreset") }));
    },
  );

  tool("open_sequence", "Open a sequence. The timeline tools work on the open sequence.", WRITE, { id }, async (input) =>
    json(await bridge.call("open_sequence", input)),
  );

  tool("duplicate_sequence", "Copy a sequence. Do this before a big edit, to keep the original.", WRITE, { id }, async (input) =>
    json(await bridge.call("duplicate_sequence", input)),
  );

  tool(
    "delete_sequence",
    "Delete a sequence. Ask the user first, then pass confirm: true.",
    DESTRUCTIVE,
    { id, confirm: z.literal(true) },
    async ({ id }) => json(await bridge.call("delete_sequence", { id })),
  );

  tool(
    "update_sequence",
    "Change the open sequence's name, frame size, frame rate, in and out points or playhead. Only the given fields change. Resizing does not scale the clips.",
    WRITE,
    {
      name: z.string().min(1).optional(),
      width: z.number().int().min(16).max(16_384).optional(),
      height: z.number().int().min(16).max(16_384).optional(),
      frameRate: z.number().min(1).max(240).optional(),
      in: at.optional(),
      out: at.optional(),
      playhead: at.optional(),
    },
    async (input) => {
      if (Object.values(input).every((v) => v === undefined)) throw new Error("Give at least one field to change");
      if (input.in !== undefined && input.out !== undefined && input.in >= input.out) throw new Error("in must be before out");
      return json(await bridge.call("update_sequence", input));
    },
  );

  tool(
    "set_track",
    "Mute, unmute or rename a track of the open sequence. Muting a video track hides it.",
    WRITE,
    {
      track: z.string().regex(/^[VA][1-9]\d?$/, 'Tracks look like "V1" or "A2"').describe('Such as "V1" or "A2"'),
      muted: z.boolean().optional(),
      name: z.string().min(1).optional(),
    },
    async (input) => {
      if (input.muted === undefined && input.name === undefined) throw new Error("Give muted or name");
      return json(await bridge.call("set_track", input));
    },
  );

  tool("list_markers", "List the markers of the open sequence or of a project item.", READ, { itemId }, async (input) =>
    json(await bridge.call("list_markers", input)),
  );

  tool("add_markers", "Add markers to the open sequence or to a project item.", WRITE, { itemId, markers: z.array(marker).min(1).max(200) }, async (input) =>
    json(await bridge.call("add_markers", input)),
  );

  tool("delete_markers", "Delete markers by id.", DESTRUCTIVE, { itemId, ids: z.array(id).min(1).max(200) }, async (input) =>
    json(await bridge.call("delete_markers", input)),
  );
}
