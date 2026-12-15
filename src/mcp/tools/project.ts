import { z } from "zod";
import { at, id, overwrite } from "../../schemas/common.js";
import { inputFile, outputFile } from "../../utils/paths.js";
import { readTranscript } from "../../utils/transcript.js";
import { DESTRUCTIVE, JOB_WAIT_S, json, READ, WRITE, type ToolContext } from "./registry.js";

export function projectTools({ tool, bridge, config }: ToolContext): void {
  tool("premiere_status", "Check the connection. Returns the Premiere Pro version, open project and open sequence.", READ, {}, async () =>
    json(await bridge.call("status", {}, 10_000)),
  );

  tool(
    "create_project",
    "Create and open a new project file (.prproj).",
    WRITE,
    { path: z.string().describe("Absolute path"), overwrite },
    async ({ path, overwrite }) => json(await bridge.call("create_project", { path: await outputFile(path, config, { extension: ".prproj", overwrite }) })),
  );

  tool("open_project", "Open a project file (.prproj).", WRITE, { path: z.string().describe("Absolute path") }, async ({ path }) =>
    json(await bridge.call("open_project", { path: inputFile(path, config, ".prproj") })),
  );

  tool(
    "save_project",
    "Save the project, or save it under a new path and continue there.",
    WRITE,
    { path: z.string().optional().describe("Absolute .prproj path for Save As"), overwrite },
    async ({ path, overwrite }) =>
      json(await bridge.call("save_project", path ? { path: await outputFile(path, config, { extension: ".prproj", overwrite }) } : {})),
  );

  tool(
    "list_project_items",
    "List the clips, sequences and bins in the Project panel, with ids.",
    READ,
    {
      query: z.string().optional().describe("Part of the name"),
      binId: id.optional().describe("Only items directly in this bin"),
      type: z.enum(["clip", "sequence", "bin"]).optional(),
      limit: z.number().int().min(1).max(500).default(100),
      offset: z.number().int().min(0).default(0),
    },
    async (input) => json(await bridge.call("list_project_items", input)),
  );

  tool(
    "get_project_item",
    "Get one project item: media path, in and out points, frame rate, proxy, and whether it is offline or has a transcript.",
    READ,
    { id },
    async (input) => json(await bridge.call("get_project_item", input)),
  );

  tool(
    "import_media",
    `Import video, audio, image and other files into the project. The files stay where they are. If it takes over ${JOB_WAIT_S} seconds, it continues in the background and returns a jobId for job_status.`,
    WRITE,
    {
      paths: z.array(z.string()).min(1).max(200).describe("Absolute file paths"),
      binId: id.optional().describe("Bin to import into. Default: the top level."),
      imageSequence: z.boolean().default(false).describe("Import a numbered image series as one clip; give only its first file"),
    },
    async (input) => json(await bridge.call("import_media", { ...input, paths: input.paths.map((p) => inputFile(p, config)), waitSeconds: JOB_WAIT_S })),
  );

  tool("create_bin", "Create a bin (folder) in the Project panel.", WRITE, { name: z.string().min(1), parentId: id.optional() }, async (input) =>
    json(await bridge.call("create_bin", input)),
  );

  tool(
    "update_project_item",
    "Rename, color, move or set the source in and out points of a project item. Only the given fields change. Clips already in sequences keep their range.",
    WRITE,
    {
      id,
      name: z.string().min(1).optional(),
      colorLabel: z.number().int().min(0).max(15).optional().describe("Position in Premiere Pro's list of label colors, from 0"),
      binId: id.optional().describe('Bin to move it to, or "root" for the top level'),
      in: at.optional().describe("Seconds"),
      out: at.optional().describe("Seconds"),
    },
    async ({ id, ...changes }) => {
      if (Object.values(changes).every((v) => v === undefined)) throw new Error("Give at least one field to change");
      return json(await bridge.call("update_project_item", { id, ...changes }));
    },
  );

  tool(
    "delete_project_items",
    "Delete items from the project. Their clips also disappear from every sequence, and a bin is deleted with its contents. Media files on disk stay. Ask the user first, then pass confirm: true.",
    DESTRUCTIVE,
    { ids: z.array(id).min(1).max(200), confirm: z.literal(true) },
    async ({ ids }) => json(await bridge.call("delete_project_items", { ids })),
  );

  tool(
    "get_transcript",
    "Get a clip's transcript, with start times in seconds of source time. The transcript must already exist in Premiere Pro.",
    READ,
    { id, maxCharacters: z.number().int().min(1000).max(200_000).default(40_000) },
    async ({ id, maxCharacters }) => {
      const { name, transcript } = await bridge.call<{ name: string; transcript: string }>("get_transcript", { id });
      const lines = readTranscript(transcript);
      const text = lines ? lines.map((l) => `[${l.at}]${l.speaker ? ` ${l.speaker}:` : ""} ${l.text}`).join("\n") : transcript;
      return json({ name, ...(text.length > maxCharacters && { truncated: true }), transcript: text.slice(0, maxCharacters) });
    },
  );
}
