import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PLUGIN_DIR } from "../../src/premiere/install.js";
import { app, faults } from "../helpers/fake-premiere.js";
import { start, type Harness } from "../helpers/harness.js";

let t: Harness;
beforeEach(async () => {
  t = await start();
});
afterEach(() => t.close());

/** A sequence with both clips on V1 and A1: interview at 0 to 10, broll at 10 to 20. */
async function timeline() {
  await t.call("create_sequence", { name: "Cut", itemIds: [t.interview.id, t.broll.id] });
  return (await t.call("get_sequence")).clips as { id: string; track: string; start: number; end: number; name: string }[];
}

describe("project", () => {
  it("reports status", async () => {
    expect(await t.call("premiere_status")).toMatchObject({ premiere: "27.0.1", project: { name: "Film.prproj" }, sequence: null });
  });

  it("says when no project is open", async () => {
    app.project = undefined;
    expect(await t.call("premiere_status")).toMatchObject({ project: null });
    await expect(t.call("list_project_items")).rejects.toThrow("NO_PROJECT");
  });

  it("creates bins, imports into them and lists the result", async () => {
    const bin = await t.call("create_bin", { name: "Music" });
    const file = join(t.home, "song.wav");
    writeFileSync(file, "x");
    const { imported } = await t.call("import_media", { paths: [file], binId: bin.id });
    expect(imported).toMatchObject([{ name: "song.wav", bin: "/Music/", type: "clip" }]);
    expect((await t.call("list_project_items", { type: "clip", query: "SONG" })).items).toHaveLength(1);
    expect((await t.call("list_project_items")).total).toBe(4);
  });

  it("does not import missing files", async () => {
    await expect(t.call("import_media", { paths: [join(t.home, "nope.mp4")] })).rejects.toThrow("File not found");
  });

  it("changes only the given fields, as one undo step", async () => {
    const bin = await t.call("create_bin", { name: "A" });
    const item = await t.call("update_project_item", { id: t.interview.id, name: "Anna", binId: bin.id, in: 2 });
    expect(item).toMatchObject({ name: "Anna", bin: "/A/", in: 2, out: 10, colorLabel: 0 });
    expect(t.project.undo).toEqual(["Create bin", "Change project item"]);
    await expect(t.call("update_project_item", { id: t.interview.id, in: 12 })).rejects.toThrow("in must be before out");
    expect(await t.call("update_project_item", { id: t.interview.id, binId: "root" })).toMatchObject({ bin: "/" });
  });

  it("deletes only with confirmation", async () => {
    await expect(t.call("delete_project_items", { ids: [t.broll.id] })).rejects.toThrow();
    expect(await t.call("delete_project_items", { ids: [t.broll.id], confirm: true })).toEqual({ deleted: 1 });
    expect(t.project.root.children).toEqual([t.interview]);
  });

  it("does not save over an existing file unless told to", async () => {
    const path = join(t.home, "Copy.prproj");
    writeFileSync(path, "x");
    await expect(t.call("save_project", { path })).rejects.toThrow("already exists");
    expect(await t.call("save_project", { path, overwrite: true })).toMatchObject({ saved: true, name: "Copy.prproj" });
  });

  it("reads bins and shows plain Windows paths", async () => {
    const bin = await t.call("create_bin", { name: "Footage" });
    expect(await t.call("get_project_item", { id: bin.id })).toMatchObject({ name: "Footage", type: "bin" });
    expect(await t.call("update_project_item", { id: bin.id, name: "Video" })).toMatchObject({ name: "Video" });
    t.project.path = "\\\\?\\C:\\Edit\\Film.prproj";
    expect((await t.call("premiere_status")).project).toEqual({ name: "Film.prproj", path: "C:\\Edit\\Film.prproj" });
  });

  it("shortens transcripts", async () => {
    await expect(t.call("get_transcript", { id: t.interview.id })).rejects.toThrow("NO_TRANSCRIPT");
    t.interview.transcript = JSON.stringify({
      speakers: [{ id: "a", name: "Anna" }],
      segments: [{ start: 1.234, speaker: "a", words: [{ text: "Hello" }, { text: "," }, { text: "world" }] }],
    });
    expect((await t.call("get_transcript", { id: t.interview.id })).transcript).toBe("[1.23] Anna: Hello, world");
  });
});

describe("sequences", () => {
  it("creates one from clips and describes it", async () => {
    const clips = await timeline();
    expect(clips.map((c) => [c.track, c.name, c.start, c.end])).toEqual([
      ["V1", "interview.mp4", 0, 10],
      ["V1", "broll.mp4", 10, 20],
      ["A1", "interview.mp4", 0, 10],
      ["A1", "broll.mp4", 10, 20],
    ]);
    const part = await t.call("get_sequence", { from: 12, limit: 1 });
    expect(part).toMatchObject({ width: 1920, frameRate: 25, duration: 20, totalClips: 2 });
    expect(part.clips).toHaveLength(1);
  });

  it("duplicates, opens and deletes", async () => {
    await timeline();
    const copy = await t.call("duplicate_sequence", { id: t.project.active!.guid.toString() });
    await t.call("open_sequence", { id: copy.id });
    expect((await t.call("list_sequences")).sequences).toMatchObject([{ name: "Cut" }, { name: "Cut Copy", active: true }]);
    await t.call("delete_sequence", { id: copy.id, confirm: true });
    expect(t.project.sequences).toHaveLength(1);
  });

  it("changes settings and keeps the rest", async () => {
    await timeline();
    expect(await t.call("update_sequence", { name: "Vertical", width: 1080, height: 1920, playhead: 3.01 })).toMatchObject({
      name: "Vertical", width: 1080, height: 1920, frameRate: 25, playhead: 3,
    });
    // Premiere returns a large negative time for points that are not set.
    expect(await t.call("get_sequence")).not.toHaveProperty("in");
    expect(await t.call("update_sequence", { in: 2, out: 4 })).toMatchObject({ in: 2, out: 4 });
  });

  it("mutes and renames tracks", async () => {
    await timeline();
    expect(await t.call("set_track", { track: "A1", muted: true, name: "Voice" })).toEqual({ track: "A1", name: "Voice", muted: true });
    await expect(t.call("set_track", { track: "V9", muted: true })).rejects.toThrow("NOT_FOUND");
  });

  it("adds, colors and deletes markers", async () => {
    await timeline();
    const { added } = await t.call("add_markers", { markers: [{ at: 1, name: "Intro", color: 3 }, { at: 5, name: "Part 1", type: "chapter" }] });
    expect(added).toMatchObject([{ name: "Intro", start: 1, color: 3, type: "Comment" }, { name: "Part 1", type: "Chapter", color: 0 }]);
    await t.call("delete_markers", { ids: [added[0].id] });
    expect((await t.call("list_markers")).markers).toHaveLength(1);
    expect((await t.call("list_markers", { itemId: t.interview.id })).markers).toHaveLength(0);
  });
});

describe("timeline", () => {
  it("adds parts of a clip and restores its source range", async () => {
    await t.call("create_sequence", { name: "Empty" });
    const { added } = await t.call("add_clips", {
      clips: [{ itemId: t.interview.id, in: 2, out: 4 }, { itemId: t.interview.id, in: 7, out: 8 }, { itemId: t.broll.id, at: 0, videoTrack: 3, audioTrack: 2 }],
    });
    expect(added.filter((c: { track: string }) => c.track.startsWith("V"))).toMatchObject([
      { track: "V1", start: 0, end: 2, sourceIn: 2, sourceOut: 4 },
      { track: "V1", start: 2, end: 3, sourceIn: 7 },
      { track: "V3", start: 0, end: 10 },
    ]);
    expect(await t.call("get_project_item", { id: t.interview.id })).not.toHaveProperty("in");
  });

  it("uses the start or end of the media when only one point is given", async () => {
    await t.call("create_sequence", { name: "Empty" });
    const { added } = await t.call("add_clips", { clips: [{ itemId: t.interview.id, in: 6 }, { itemId: t.interview.id, out: 3 }] });
    expect(added.map((c: { sourceIn: number; sourceOut: number }) => [c.sourceIn, c.sourceOut])).toEqual([[6, 10], [6, 10], [0, 3], [0, 3]]);
    expect(await t.call("update_project_item", { id: t.interview.id, in: 4 })).toMatchObject({ in: 4, out: 10 });
    await t.call("add_clips", { clips: [{ itemId: t.interview.id, out: 5 }] });
    expect(await t.call("get_project_item", { id: t.interview.id })).toMatchObject({ in: 4, out: 10 });
  });

  it("reports audio that Premiere puts on another track", async () => {
    await t.call("create_sequence", { name: "Empty" });
    t.interview.surround = true;
    const { added } = await t.call("add_clips", { clips: [{ itemId: t.interview.id }] });
    expect(added.map((c: { track: string }) => c.track)).toEqual(["V1", "A2"]);
  });

  it("does not let clips overlap", async () => {
    const [interview, broll] = await timeline();
    await expect(t.call("update_clips", { clips: [{ id: broll!.id, moveTo: 5 }] })).rejects.toThrow("OVERLAP");
    await expect(t.call("update_clips", { clips: [{ id: interview!.id, end: 12 }] })).rejects.toThrow("OVERLAP");
    const { clips } = await t.call("update_clips", { clips: [{ id: interview!.id, end: 5 }, { id: broll!.id, moveTo: 5 }] });
    expect(clips).toMatchObject([{ start: 0, end: 5 }, { start: 5, end: 15 }]);
  });

  it("checks every clip before adding any", async () => {
    await t.call("create_sequence", { name: "Empty" });
    for (const bad of [{ itemId: "nope" }, { itemId: t.broll.id, in: 5, out: 5 }, { itemId: t.broll.id, videoTrack: 4 }]) {
      await expect(t.call("add_clips", { clips: [{ itemId: t.interview.id }, bad] })).rejects.toThrow();
    }
    expect((await t.call("get_sequence")).totalClips).toBe(0);
  });

  it("restores the source range when Premiere rejects the edit", async () => {
    await t.call("create_sequence", { name: "Empty" });
    const execute = t.project.executeTransaction;
    t.project.executeTransaction = (build, label) => (label === "Add clip" ? false : execute(build, label));
    await expect(t.call("add_clips", { clips: [{ itemId: t.interview.id, in: 2 }] })).rejects.toThrow("EDIT_REJECTED");
    expect(t.interview.in.seconds).toBeLessThan(0);
  });

  it("inserts and pushes later clips", async () => {
    await timeline();
    await t.call("add_clips", { mode: "insert", clips: [{ itemId: t.broll.id, at: 10 }] });
    expect((await t.call("get_sequence")).duration).toBe(30);
  });

  it("moves to a position, snapped to a frame, and returns the new id", async () => {
    const [, broll] = await timeline();
    const { clips } = await t.call("update_clips", { clips: [{ id: broll!.id, moveTo: 15.01, name: "B" }] });
    expect(clips).toMatchObject([{ start: 15, end: 25, name: "B" }]);
    expect(clips[0].id).not.toBe(broll!.id);
    await expect(t.call("update_clips", { clips: [{ id: broll!.id, enabled: false }] })).rejects.toThrow("CLIP_NOT_FOUND");
  });

  it("trims and disables", async () => {
    const [interview] = await timeline();
    const { clips } = await t.call("update_clips", { clips: [{ id: interview!.id, start: 1, end: 6, enabled: false }] });
    expect(clips).toMatchObject([{ start: 1, end: 6, sourceIn: 1, enabled: false }]);
    await expect(t.call("update_clips", { clips: [{ id: clips[0].id, start: 7 }] })).rejects.toThrow("start must be before end");
    await expect(t.call("update_clips", { clips: [{ id: clips[0].id, start: 2, moveTo: 3 }] })).rejects.toThrow("separate calls");
  });

  it("removes clips with and without ripple", async () => {
    const [v, , a] = await timeline();
    expect(await t.call("remove_clips", { clips: [v!.id, a!.id], ripple: true })).toEqual({ removed: 2, gapClosed: true });
    const { clips } = await t.call("get_sequence");
    expect(clips).toMatchObject([{ track: "V1", start: 0 }, { track: "A1", start: 0 }]);
    await t.call("remove_clips", { clips: [clips[0].id] });
    expect((await t.call("get_sequence")).totalClips).toBe(1);
  });

  it("says when a ripple delete leaves a gap", async () => {
    const [v] = await timeline();
    expect(await t.call("remove_clips", { clips: [v!.id], ripple: true })).toMatchObject({ removed: 1, gapClosed: false });
  });

  it("duplicates to another track", async () => {
    const [v] = await timeline();
    expect((await t.call("duplicate_clip", { clip: v!.id, to: 5, trackOffset: 1 })).clips).toMatchObject([{ track: "V2", start: 5, end: 15 }]);
    await expect(t.call("duplicate_clip", { clip: v!.id, to: 5, trackOffset: -1 })).rejects.toThrow("no track");
  });

  it("places templates and cuts at scene changes", async () => {
    const [v] = await timeline();
    const path = join(t.home, "Title.mogrt");
    writeFileSync(path, "x");
    const { clips } = await t.call("insert_mogrt", { path, at: 1 });
    expect(clips).toMatchObject([{ track: "V2", start: 1 }]);
    expect((await t.call("get_clip", { clip: clips[0].id })).effects[2].params).toEqual([{ index: 0, name: "Title", value: "Name" }]);
    // Premiere blanks the text of a template when a plugin writes it.
    await expect(t.call("set_effect_param", { clip: clips[0].id, effect: 2, param: 0, value: "Anna" })).rejects.toThrow("NOT_AVAILABLE");
    expect((await t.call("detect_scenes", { clip: v!.id, action: "cut" })).clips).toHaveLength(3);
  });

  it("reports an edit that Premiere rejects", async () => {
    const [v] = await timeline();
    faults.rejectNext = true;
    await expect(t.call("remove_clips", { clips: [v!.id] })).rejects.toThrow("EDIT_REJECTED");
  });
});

describe("effects", () => {
  it("reads the built-in effects and sets a value", async () => {
    const [v] = await timeline();
    const clip = await t.call("get_clip", { clip: v!.id });
    expect(clip).toMatchObject({ itemId: t.interview.id });
    expect(clip.effects[0].params).toEqual([{ index: 0, name: "Opacity", value: 100 }]);
    expect(clip.effects[1]).toMatchObject({ name: "Motion", params: [{ name: "Position", value: [0.5, 0.5] }, { name: "Scale", value: 100 }, { value: true }] });
    expect(await t.call("set_effect_param", { clip: v!.id, effect: 1, param: 1, value: 120 })).toMatchObject({ name: "Scale", value: 120 });
    expect(await t.call("set_effect_param", { clip: v!.id, effect: 1, param: 0, value: [0.25, 0.75] })).toMatchObject({ value: [0.25, 0.75] });
    await expect(t.call("set_effect_param", { clip: v!.id, effect: 1, param: 1, value: true })).rejects.toThrow("Incompatible");
  });

  it("places keyframes by timeline time and replaces old ones", async () => {
    await t.call("create_sequence", { name: "Empty" });
    const { added } = await t.call("add_clips", { clips: [{ itemId: t.interview.id, at: 10, in: 2 }] });
    const args = { clip: added[0].id, effect: 1, param: 1 };
    const keyframes = [{ at: 10, value: 100 }, { at: 12, value: 150, interpolation: "bezier" }];
    expect(await t.call("set_effect_param", { ...args, keyframes })).toMatchObject({ keyframes: [{ at: 10, value: 100 }, { at: 12, value: 150 }] });
    const scale = t.project.active!.video[0]!.items[0]!.components[1]!.params[1]!;
    // The clip's own time starts at its source in point, 2.
    expect(scale.keys!.map((k) => [k.position.seconds, k.mode])).toEqual([[2, 2], [4, 0]]);
    expect((await t.call("set_effect_param", { ...args, keyframes: [{ at: 11, value: 90 }] })).keyframes).toHaveLength(1);
    expect(await t.call("set_effect_param", { ...args, value: 80 })).toMatchObject({ value: 80 });
    await expect(t.call("set_effect_param", { ...args, param: 2, keyframes: [{ at: 11, value: true }] })).rejects.toThrow("cannot be animated");
  });

  it("adds and removes effects, but not built-in ones", async () => {
    const [v, , a] = await timeline();
    expect((await t.call("list_effects", { kind: "video", query: "blur" })).effects).toEqual([{ matchName: "AE.ADBE Gaussian Blur 2", name: "Gaussian Blur" }]);
    const { applied } = await t.call("apply_effect", { clips: [v!.id], effect: "Gaussian Blur" });
    expect(applied).toMatchObject([{ clip: v!.id, effect: { index: 2, params: [{ name: "Blurriness" }] } }]);
    expect((await t.call("apply_effect", { clips: [a!.id], effect: "Reverb" })).applied[0].effect.params).toEqual([{ index: 0, name: "Wet", value: 0.5 }]);
    expect(await t.call("remove_effect", { clip: v!.id, effect: 2 })).toEqual({ removed: "Gaussian Blur" });
    await expect(t.call("remove_effect", { clip: v!.id, effect: 1 })).rejects.toThrow("built in");
    await expect(t.call("remove_effect", { clip: a!.id, effect: 0 })).rejects.toThrow("built in");
    await expect(t.call("apply_effect", { clips: [v!.id, a!.id], effect: "Reverb" })).rejects.toThrow("not both");
  });

  it("adds and removes transitions", async () => {
    const [v, , a] = await timeline();
    const transition = "AE.ADBE Cross Dissolve New";
    await t.call("add_transition", { clips: [v!.id], transition, duration: 0.48 });
    const item = t.project.active!.video[0]!.items[0]!;
    expect(item.transitions).toEqual({ end: { name: transition, duration: 0.48 } });
    await t.call("remove_transition", { clips: [v!.id] });
    expect(item.transitions).toEqual({});
    await expect(t.call("add_transition", { clips: [a!.id], transition })).rejects.toThrow("video clips only");
  });
});

describe("output", () => {
  it("returns frames as images and cleans up", async () => {
    await timeline();
    faults.frameDelay = 150;
    const result = await t.client.callTool({ name: "get_frames", arguments: { times: [1, 2], size: 960 } });
    const content = result.content as { type: string; text?: string; data?: string }[];
    expect(content.map((c) => c.type)).toEqual(["text", "text", "image", "text", "image"]);
    expect(Buffer.from(content[2]!.data!, "base64").toString()).toBe("png 960x540");
    expect(readdirSync(join(t.home, ".premiere-pro-mcp", "bridge", "previews"))).toEqual([]);
  });

  it("exports, and reports the file only if it is there", async () => {
    await timeline();
    const presetPath = join(t.home, "h264.epr");
    writeFileSync(presetPath, "x");
    const path = join(t.home, "out", "film.mp4");
    expect(await t.call("export_sequence", { path, presetPath })).toMatchObject({ exported: true, bytes: 5 });
    expect(app.exports).toEqual([["Cut", 2, presetPath, true]]);
    await expect(t.call("export_sequence", { path, presetPath })).rejects.toThrow("already exists");
    await expect(t.call("export_sequence", { path, presetPath, overwrite: true, mode: "media_encoder" })).rejects.toThrow("NOT_AVAILABLE");
    faults.exportResult = false;
    await expect(t.call("export_sequence", { path: join(t.home, "b.mp4"), presetPath })).rejects.toThrow("EXPORT_FAILED");
  });

  it("exports a timeline file with the right extension", async () => {
    await timeline();
    await expect(t.call("export_timeline", { path: join(t.home, "cut.txt") })).rejects.toThrow(".xml");
    const path = join(t.home, "cut.xml");
    await t.call("export_timeline", { path });
    expect(existsSync(path)).toBe(true);
    expect(await t.call("export_timeline", { path: join(t.home, "cut.aaf"), format: "aaf" })).toMatchObject({ bytes: 3, note: expect.stringContaining("export log") });
  });
});

describe("protocol", () => {
  it("has a plugin command for every bridge call in the server, and no others", () => {
    const read = (dir: string) => readdirSync(dir).filter((f) => /\.[jt]s$/.test(f)).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    const called = new Set([...read("src/mcp/tools").matchAll(/bridge\.call(?:<[^(]*>)?\(\s*"(\w+)"/g)].map((m) => m[1]));
    const offered = new Set([...read(PLUGIN_DIR).matchAll(/commands: \{([^}]*)\}/g)].flatMap((m) => m[1]!.match(/\w+/g)!));
    expect([...called].sort()).toEqual([...offered].sort());
  });

  it("does not run unknown commands or names from Object", async () => {
    const { Bridge } = await import("../../src/premiere/bridge.js");
    const bridge = new Bridge(join(t.home, ".premiere-pro-mcp", "bridge"), 5000);
    for (const name of ["eval", "constructor", "__proto__"]) await expect(bridge.call(name)).rejects.toThrow("no command");
  });
});
