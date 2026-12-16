/**
 * @import { Sequence } from "@adobe/premierepro"
 * @import { Clip } from "./types.js"
 */
const { ppro, fail, seconds } = require("./common.js");

/** @param {"video" | "audio"} kind @param {number} track */
const trackName = (kind, track) => `${kind === "video" ? "V" : "A"}${track}`;

/** @param {Sequence} sequence @param {"video" | "audio"} kind @param {number} track counted from 1 */
function getTrack(sequence, kind, track) {
  return kind === "video" ? sequence.getVideoTrack(track - 1) : sequence.getAudioTrack(track - 1);
}

/** @param {Sequence} sequence */
async function tracks(sequence) {
  /** @type {{ kind: "video" | "audio", track: number }[]} */
  const found = [];
  for (const kind of /** @type {const} */ (["video", "audio"])) {
    const count = kind === "video" ? await sequence.getVideoTrackCount() : await sequence.getAudioTrackCount();
    for (let track = 1; track <= count; track++) found.push({ kind, track });
  }
  return found;
}

/** @param {Sequence} sequence @param {"video" | "audio"} kind @param {number} track @returns {Promise<Clip[]>} */
async function clipsOn(sequence, kind, track) {
  const items = (await getTrack(sequence, kind, track)).getTrackItems(ppro.Constants.TrackItemType.CLIP, false);
  return Promise.all(items.map(async (item) => ({ id: `${trackName(kind, track)}:${(await item.getStartTime()).ticks}`, kind, track, item })));
}

/** @param {Sequence} sequence */
async function allClips(sequence) {
  return (await Promise.all((await tracks(sequence)).map((t) => clipsOn(sequence, t.kind, t.track)))).flat();
}

/** @param {Sequence} sequence @param {string[]} ids */
async function findClips(sequence, ids) {
  const byId = new Map((await allClips(sequence)).map((c) => [c.id, c]));
  return ids.map(
    (id) =>
      byId.get(id) ||
      fail("CLIP_NOT_FOUND", `No clip ${id} in "${sequence.name}". Ids change when clips move, so call get_sequence again.`),
  );
}

/** @param {Clip} clip */
async function describe({ id, kind, track, item }) {
  const [name, start, end, sourceIn, sourceOut, speed, disabled, selected] = await Promise.all([
    item.getName(), item.getStartTime(), item.getEndTime(), item.getInPoint(), item.getOutPoint(),
    item.getSpeed(), item.isDisabled(), item.getIsSelected(),
  ]);
  return {
    id, track: trackName(kind, track), name,
    start: seconds(start), end: seconds(end), sourceIn: seconds(sourceIn), sourceOut: seconds(sourceOut),
    ...(speed !== 1 && { speed }),
    ...(disabled && { enabled: false }),
    ...(selected && { selected: true }),
  };
}

/**
 * The clips that start at a time, within half a frame.
 * @param {Sequence} sequence
 * @param {{ kind: "video" | "audio", track: number, at: number }[]} places
 * @param {number} fps
 */
async function clipsAt(sequence, places, fps) {
  const found = [];
  for (const clip of await allClips(sequence)) {
    const start = (await clip.item.getStartTime()).seconds;
    if (places.some((p) => p.kind === clip.kind && p.track === clip.track && Math.abs(start - p.at) <= 0.5 / fps)) {
      found.push(await describe(clip));
    }
  }
  return found;
}

module.exports = { trackName, getTrack, tracks, clipsOn, allClips, findClips, describe, clipsAt };
