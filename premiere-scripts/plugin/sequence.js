/** @import { Action, ClipProjectItem, Markers, Sequence } from "@adobe/premierepro" */
const { ppro, fail, getProject, getSequence, findSequence, transact, frameRate, time, seconds, point, findClipItem, findBin } = require("./common.js");
const { native } = require("./files.js");
const { trackName, tracks, getTrack, allClips, describe } = require("./clips.js");

/** @param {Sequence} sequence */
async function overview(sequence) {
  const size = await sequence.getFrameSize();
  return {
    id: sequence.guid.toString(),
    name: sequence.name,
    width: size.width,
    height: size.height,
    frameRate: Math.round((await frameRate(sequence)).value * 1000) / 1000,
    duration: seconds(await sequence.getEndTime()),
  };
}

/** @param {Sequence} sequence */
async function points(sequence) {
  return {
    playhead: seconds(await sequence.getPlayerPosition()),
    in: point(await sequence.getInPoint()),
    out: point(await sequence.getOutPoint()),
  };
}

async function list_sequences() {
  const project = await getProject();
  const active = (await project.getActiveSequence())?.guid.toString();
  const sequences = await Promise.all((await project.getSequences()).map(overview));
  return { sequences: sequences.map((s) => ({ ...s, ...(s.id === active && { active: true }) })) };
}

/** @param {{ from?: number, to?: number, limit: number }} params */
async function get_sequence({ from = 0, to = Infinity, limit }) {
  const sequence = await getSequence(await getProject());
  const clips = await Promise.all((await allClips(sequence)).map(describe));
  const trackList = await Promise.all(
    (await tracks(sequence)).map(async ({ kind, track }) => {
      const t = await getTrack(sequence, kind, track);
      const id = trackName(kind, track);
      return { track: id, name: t.name, clips: clips.filter((c) => c.track === id).length, ...((await t.isMuted()) && { muted: true }) };
    }),
  );
  const inRange = clips.filter((c) => c.end > from && c.start < to);
  return {
    ...(await overview(sequence)),
    ...(await points(sequence)),
    tracks: trackList,
    totalClips: inRange.length,
    clips: inRange.slice(0, limit),
  };
}

async function get_selection() {
  const project = await getProject();
  const sequence = await project.getActiveSequence();
  const clips = sequence ? await Promise.all((await allClips(sequence)).map(describe)) : [];
  const selection = await ppro.ProjectUtils.getSelection(project);
  const items = selection ? await selection.getItems() : [];
  return {
    timelineClips: clips.filter((c) => c.selected),
    projectItems: items.map((item) => ({ id: item.getId(), name: item.name })),
  };
}

/** @param {{ name: string, itemIds?: string[], presetPath?: string, binId?: string }} params */
async function create_sequence({ name, itemIds, presetPath, binId }) {
  const project = await getProject();
  let sequence;
  if (itemIds) {
    /** @type {ClipProjectItem[]} */
    const clips = [];
    for (const id of itemIds) clips.push(await findClipItem(project, id));
    sequence = await project.createSequenceFromMedia(name, clips, ppro.ProjectItem.cast(await findBin(project, binId)));
  } else {
    sequence = presetPath ? await project.createSequenceWithPresetPath(name, native(presetPath)) : await project.createSequence(name);
  }
  if (!sequence) return fail("PREMIERE_ERROR", "Premiere Pro did not create the sequence");
  await project.setActiveSequence(sequence);
  return overview(sequence);
}

/** @param {{ id: string }} params */
async function open_sequence({ id }) {
  const project = await getProject();
  const sequence = await findSequence(project, id);
  await project.openSequence(sequence);
  await project.setActiveSequence(sequence);
  return overview(sequence);
}

/** @param {{ id: string }} params */
async function duplicate_sequence({ id }) {
  const project = await getProject();
  const sequence = await findSequence(project, id);
  const before = new Set((await project.getSequences()).map((s) => s.guid.toString()));
  transact(project, "Duplicate sequence", () => [sequence.createCloneAction()]);
  const copy = (await project.getSequences()).find((s) => !before.has(s.guid.toString()));
  return copy ? overview(copy) : fail("PREMIERE_ERROR", "The sequence was not duplicated");
}

/** @param {{ id: string }} params */
async function delete_sequence({ id }) {
  const project = await getProject();
  const sequence = await findSequence(project, id);
  const { name } = sequence;
  if ((await project.deleteSequence(sequence)) === false) fail("PREMIERE_ERROR", "Premiere Pro did not delete the sequence");
  return { deleted: name };
}

/** @param {{ name?: string, width?: number, height?: number, frameRate?: number, in?: number, out?: number, playhead?: number }} params */
async function update_sequence({ name, width, height, frameRate: fps, in: inPoint, out: outPoint, playhead }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const item = name === undefined ? undefined : await sequence.getProjectItem();
  const settings = await sequence.getSettings();
  const resize = width !== undefined || height !== undefined;
  if (resize) {
    const rect = await settings.getVideoFrameRect();
    rect.width = width ?? rect.width;
    rect.height = height ?? rect.height;
    await settings.setVideoFrameRect(rect);
  }
  if (fps !== undefined) settings.setVideoFrameRate(ppro.FrameRate.createWithValue(fps));
  const rate = settings.getVideoFrameRate();
  const newSettings = resize || fps !== undefined;
  if (newSettings || item || inPoint !== undefined || outPoint !== undefined) {
    transact(project, "Change sequence", () => {
      /** @type {Action[]} */
      const actions = [];
      if (item && name !== undefined) actions.push(item.createSetNameAction(name));
      if (newSettings) actions.push(sequence.createSetSettingsAction(settings));
      if (inPoint !== undefined) actions.push(sequence.createSetInPointAction(time(inPoint, rate)));
      if (outPoint !== undefined) actions.push(sequence.createSetOutPointAction(time(outPoint, rate)));
      return actions;
    });
  }
  if (playhead !== undefined) await sequence.setPlayerPosition(time(playhead, rate));
  const now = await getSequence(project);
  return { ...(await overview(now)), ...(await points(now)) };
}

/** @param {{ track: string, muted?: boolean, name?: string }} params */
async function set_track({ track: id, muted, name }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const place = (await tracks(sequence)).find((t) => trackName(t.kind, t.track) === id) || fail("NOT_FOUND", `"${sequence.name}" has no track ${id}`);
  const track = await getTrack(sequence, place.kind, place.track);
  if (name !== undefined) transact(project, "Rename track", () => [track.createSetNameAction(name)]);
  if (muted !== undefined) await track.setMute(muted);
  const now = await getTrack(sequence, place.kind, place.track);
  return { track: id, name: now.name, muted: await now.isMuted() };
}

/** Markers of a clip in the project, or of the open sequence. @param {string} [itemId] */
async function markersOf(itemId) {
  const project = await getProject();
  const markers = await ppro.Markers.getMarkers(itemId ? await findClipItem(project, itemId) : await getSequence(project));
  return { project, markers };
}

/** @param {Markers} markers */
function describeMarkers(markers) {
  return markers.getMarkers().map((m) => ({
    id: m.guid.toString(),
    name: m.getName(),
    type: m.getType(),
    start: seconds(m.getStart()),
    duration: seconds(m.getDuration()),
    comments: m.getComments() || undefined,
    color: m.getColorIndex(),
  }));
}

/** @param {{ itemId?: string }} params */
async function list_markers({ itemId }) {
  return { markers: describeMarkers((await markersOf(itemId)).markers) };
}

const MARKER_TYPES = /** @type {const} */ ({
  comment: "MARKER_TYPE_COMMENT",
  chapter: "MARKER_TYPE_CHAPTER",
  weblink: "MARKER_TYPE_WEBLINK",
});

/** @typedef {{ at: number, name: string, comments: string, duration: number, type: keyof typeof MARKER_TYPES, color?: number }} NewMarker */

/** @param {{ itemId?: string, markers: NewMarker[] }} params */
async function add_markers({ itemId, markers: wanted }) {
  const { project, markers } = await markersOf(itemId);
  const before = new Set(markers.getMarkers().map((m) => m.guid.toString()));
  transact(project, "Add markers", () =>
    wanted.map((m) =>
      markers.createAddMarkerAction(
        m.name,
        ppro.Marker[MARKER_TYPES[m.type]],
        ppro.TickTime.createWithSeconds(m.at),
        ppro.TickTime.createWithSeconds(m.duration),
        m.comments,
      ),
    ),
  );
  // A marker's color can be set only after the marker exists.
  if (wanted.some((m) => m.color !== undefined)) {
    const added = (await markersOf(itemId)).markers.getMarkers().filter((m) => !before.has(m.guid.toString()));
    transact(project, "Color markers", () =>
      added.flatMap((marker) => {
        const match = wanted.find((m) => m.name === marker.getName() && Math.abs(m.at - marker.getStart().seconds) < 0.05);
        return match?.color === undefined ? [] : [marker.createSetColorByIndexAction(match.color)];
      }),
    );
  }
  return { added: describeMarkers((await markersOf(itemId)).markers).filter((m) => !before.has(m.id)) };
}

/** @param {{ itemId?: string, ids: string[] }} params */
async function delete_markers({ itemId, ids }) {
  const { project, markers } = await markersOf(itemId);
  const all = markers.getMarkers();
  const found = ids.map((id) => all.find((m) => m.guid.toString() === id) || fail("NOT_FOUND", `No marker with id ${id}`));
  transact(project, "Delete markers", () => found.map((m) => markers.createRemoveMarkerAction(m)));
  return { deleted: found.length };
}

module.exports = {
  commands: {
    list_sequences, get_sequence, get_selection, create_sequence, open_sequence, duplicate_sequence, delete_sequence,
    update_sequence, set_track, list_markers, add_markers, delete_markers,
  },
};
