/** @import { Action, Sequence } from "@adobe/premierepro" */
const { ppro, fail, getProject, getSequence, transact, frameRate, time, sourceRange, findClipItem } = require("./common.js");
const { native, sleep } = require("./files.js");
const { findClips, describe, clipsAt, clipsOn, allClips, trackName } = require("./clips.js");
const { runJob } = require("./jobs.js");
const { ANY } = ppro.Constants.MediaType;

/**
 * The clips made from a project item at a time. Premiere puts audio on another track, or a new one, when its
 * channels do not fit the chosen track, so every audio track is searched.
 * @param {Sequence} sequence
 * @param {NewClip} clip
 * @param {number} at
 * @param {number} fps
 */
async function addedClips(sequence, { videoTrack, itemId }, at, fps) {
  const found = [];
  for (const clip of await allClips(sequence)) {
    if (clip.kind === "video" && clip.track !== videoTrack) continue;
    if (Math.abs((await clip.item.getStartTime()).seconds - at) > 0.5 / fps) continue;
    if ((await clip.item.getProjectItem()).getId() === itemId) found.push(await describe(clip));
  }
  return found;
}

/** @typedef {{ itemId: string, at?: number, videoTrack: number, audioTrack: number, in?: number, out?: number }} NewClip */

/** @param {{ mode: "overwrite" | "insert", clips: NewClip[] }} params */
async function add_clips({ mode, clips }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const rate = await frameRate(sequence);
  const editor = ppro.SequenceEditor.getEditor(sequence);

  // Check everything first, so a mistake in one clip does not leave half of them added.
  const prepared = [];
  for (const clip of clips) {
    const source = await findClipItem(project, clip.itemId);
    const range = clip.in !== undefined || clip.out !== undefined ? await sourceRange(source, clip.in, clip.out) : undefined;
    prepared.push({ clip, source, range });
  }
  let [videoCount, audioCount] = [await sequence.getVideoTrackCount(), await sequence.getAudioTrackCount()];
  for (const { videoTrack, audioTrack } of clips) {
    if (videoTrack > videoCount + 1 || audioTrack > audioCount + 1) {
      fail("INVALID_INPUT", `There are ${videoCount} video and ${audioCount} audio tracks. Use one of them, or the next number to add a track.`);
    }
    videoCount = Math.max(videoCount, videoTrack);
    audioCount = Math.max(audioCount, audioTrack);
  }

  const added = [];
  for (const { clip, source, range } of prepared) {
    const at = clip.at === undefined ? await sequence.getEndTime() : time(clip.at, rate);
    if (range) transact(project, "Set source range", () => [source.createSetInOutPointsAction(range.start, range.end)]);
    try {
      const item = ppro.ProjectItem.cast(source);
      transact(project, "Add clip", () => [
        mode === "insert"
          ? editor.createInsertProjectItemAction(item, at, clip.videoTrack - 1, clip.audioTrack - 1, false)
          : editor.createOverwriteItemAction(item, at, clip.videoTrack - 1, clip.audioTrack - 1),
      ]);
    } finally {
      // The source range belongs to the user's project item, so put it back.
      if (range) transact(project, "Restore source range", () => [
        range.old ? source.createSetInOutPointsAction(range.old.in, range.old.out) : source.createClearInOutPointsAction(),
      ]);
    }
    const found = await addedClips(sequence, clip, at.seconds, rate.value);
    if (!found.length) fail("PREMIERE_ERROR", `"${source.name}" did not appear in the sequence. ${added.length} clips were added before it.`);
    added.push(...found);
  }
  return { added };
}

/** @import { Clip } from "./types.js" */

/** @typedef {{ id: string, moveTo?: number, start?: number, end?: number, name?: string, enabled?: boolean }} ClipChange */

/**
 * Premiere lets the plugin put a clip on top of another one on the same track, which leaves the track broken.
 * @param {Sequence} sequence
 * @param {ClipChange[]} changes
 * @param {Clip[]} found
 * @param {Awaited<ReturnType<typeof describe>>[]} before
 * @param {number} fps
 */
async function checkOverlaps(sequence, changes, found, before, fps) {
  const changed = new Map(changes.map((c, i) => {
    const { start, end } = before[i];
    const by = c.moveTo === undefined ? 0 : c.moveTo - start;
    return [c.id, { start: (c.start ?? start) + by, end: (c.end ?? end) + by }];
  }));
  for (const { kind, track } of new Map(found.map((c) => [trackName(c.kind, c.track), c])).values()) {
    const clips = await Promise.all((await clipsOn(sequence, kind, track)).map(describe));
    const after = clips.map((c) => ({ ...c, ...changed.get(c.id), moved: changed.has(c.id) })).sort((a, b) => a.start - b.start);
    for (let i = 1; i < after.length; i++) {
      const [a, b] = [after[i - 1], after[i]];
      if ((a.moved || b.moved) && b.start < a.end - 0.5 / fps) {
        fail("OVERLAP", `${a.id} would overlap ${b.id} on ${a.track}. Nothing was changed. Trim or move the other clip in the same call, or remove it first.`);
      }
    }
  }
}

/** @param {{ clips: ClipChange[] }} params */
async function update_clips({ clips }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const rate = await frameRate(sequence);
  const found = await findClips(sequence, clips.map((c) => c.id));
  const before = await Promise.all(found.map(describe));
  clips.forEach((c, i) => {
    if ((c.start ?? before[i].start) >= (c.end ?? before[i].end)) fail("INVALID_INPUT", `start must be before end for ${c.id}`);
  });
  await checkOverlaps(sequence, clips, found, before, rate.value);
  const starts = await Promise.all(found.map((c) => c.item.getStartTime()));
  transact(project, "Change clips", () =>
    clips.flatMap((change, i) => {
      const { item } = found[i];
      /** @type {Action[]} */
      const actions = [];
      if (change.name !== undefined) actions.push(item.createSetNameAction(change.name));
      if (change.enabled !== undefined) actions.push(item.createSetDisabledAction(!change.enabled));
      // Premiere moves by an offset, not to a position.
      if (change.moveTo !== undefined) actions.push(item.createMoveAction(time(change.moveTo, rate).subtract(starts[i])));
      if (change.start !== undefined) actions.push(item.createSetStartAction(time(change.start, rate)));
      if (change.end !== undefined) actions.push(item.createSetEndAction(time(change.end, rate)));
      return actions;
    }),
  );
  const places = clips.map((c, i) => ({ kind: found[i].kind, track: found[i].track, at: c.moveTo ?? c.start ?? before[i].start }));
  return { clips: await clipsAt(sequence, places, rate.value) };
}

/** Ids of the clips that start after the first of the given ones, on the same tracks. @param {Sequence} sequence @param {Clip[]} clips */
async function clipsAfter(sequence, clips) {
  const given = new Set(clips.map((c) => c.id));
  const trackIds = new Set(clips.map((c) => trackName(c.kind, c.track)));
  const start = Math.min(...(await Promise.all(clips.map((c) => c.item.getStartTime()))).map((t) => t.seconds));
  const later = new Set();
  for (const clip of await allClips(sequence)) {
    if (!given.has(clip.id) && trackIds.has(trackName(clip.kind, clip.track)) && (await clip.item.getStartTime()).seconds > start) later.add(clip.id);
  }
  return later;
}

/** @param {{ clips: string[], ripple: boolean }} params */
async function remove_clips({ clips, ripple }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const found = await findClips(sequence, clips);
  const editor = ppro.SequenceEditor.getEditor(sequence);
  const later = await clipsAfter(sequence, found);
  transact(
    project,
    ripple ? "Ripple delete clips" : "Delete clips",
    (selection) => (selection ? [editor.createRemoveItemsAction(selection, ripple, ANY)] : []),
    found.map((c) => c.item),
  );
  if (!ripple || !later.size) return { removed: found.length };
  const ids = new Set((await allClips(sequence)).map((c) => c.id));
  if ([...later].some((id) => !ids.has(id))) return { removed: found.length, gapClosed: true };
  return { removed: found.length, gapClosed: false, note: "Premiere Pro kept the gap, because another track has a clip at that time. Remove that clip too, or move the later clips." };
}

/** @param {{ clip: string, to: number, trackOffset: number, mode: "overwrite" | "insert" }} params */
async function duplicate_clip({ clip: id, to, trackOffset, mode }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const rate = await frameRate(sequence);
  const [clip] = await findClips(sequence, [id]);
  const video = clip.kind === "video";
  const track = clip.track + trackOffset;
  if (track < 1) fail("INVALID_INPUT", "trackOffset leaves no track to copy to");
  const at = time(to, rate);
  const offset = at.subtract(await clip.item.getStartTime());
  const editor = ppro.SequenceEditor.getEditor(sequence);
  transact(project, "Duplicate clip", () => [
    editor.createCloneTrackItemAction(clip.item, offset, video ? trackOffset : 0, video ? 0 : trackOffset, video, mode === "insert"),
  ]);
  const copies = await clipsAt(sequence, [{ kind: clip.kind, track, at: at.seconds }], rate.value);
  return copies.length ? { clips: copies } : fail("PREMIERE_ERROR", "The copy did not appear in the sequence");
}

/** @param {{ path: string, at: number, videoTrack: number, audioTrack: number }} params */
async function insert_mogrt({ path, at, videoTrack, audioTrack }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const rate = await frameRate(sequence);
  const start = time(at, rate);
  const editor = ppro.SequenceEditor.getEditor(sequence);
  /** @type {unknown} */
  let error;
  project.lockedAccess(() => {
    try {
      editor.insertMogrtFromPath(native(path), start, videoTrack - 1, audioTrack - 1);
    } catch (e) {
      error = e;
    }
  });
  if (error) throw error;
  const clips = await clipsAt(sequence, [{ kind: "video", track: videoTrack, at: start.seconds }], rate.value);
  if (!clips.length) return fail("PREMIERE_ERROR", "Premiere Pro did not insert the template");
  // The template's own layers appear a moment later.
  const [{ item }] = await findClips(sequence, [clips[0].id]);
  for (let i = 0; i < 30; i++) {
    const chain = await item.getComponentChain();
    if (chain.getComponentCount() > 3) break;
    const last = await chain.getComponentAtIndex(chain.getComponentCount() - 1).getMatchName();
    if (!/Opacity|Motion|Graphic Group/.test(last)) break;
    await sleep(100);
  }
  return { clips };
}

const SCENE_ACTIONS = /** @type {const} */ ({
  cut: "SEQUENCE_OPERATION_APPLYCUT",
  marker: "SEQUENCE_OPERATION_CREATEMARKER",
  subclip: "SEQUENCE_OPERATION_CREATESUBCLIP",
});

/** @param {{ clip: string, action: keyof typeof SCENE_ACTIONS, waitSeconds: number }} params */
async function detect_scenes({ clip: id, action, waitSeconds }) {
  const sequence = await getSequence(await getProject());
  const [clip] = await findClips(sequence, [id]);
  if (clip.kind !== "video") fail("INVALID_INPUT", "Scene detection needs a video clip");
  ppro.TrackItemSelection.createEmptySelection((selection) => {
    selection.addItem(clip.item);
    sequence.setSelection(selection);
  });
  const selection = await sequence.getSelection();
  return runJob("Scene detection", waitSeconds, async () => {
    const done = await ppro.SequenceUtils.performSceneEditDetectionOnSelection(ppro.SequenceUtils[SCENE_ACTIONS[action]], selection);
    if (done === false) fail("PREMIERE_ERROR", "Premiere Pro did not run scene detection");
    if (action !== "cut") return { action };
    return { action, clips: await Promise.all((await clipsOn(sequence, clip.kind, clip.track)).map(describe)) };
  });
}

module.exports = { commands: { add_clips, update_clips, remove_clips, duplicate_clip, insert_mogrt, detect_scenes } };
