/**
 * @import { premierepro, Action, ClipProjectItem, FolderItem, FrameRate, Project, ProjectItem, Sequence, TickTime, TrackItemSelection } from "@adobe/premierepro"
 * @import { TrackItem } from "./types.js"
 */

/** @type {premierepro} */
const ppro = require("premierepro");

/** An error whose code and message go back to the client. */
class CommandError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** @param {string} code @param {string} message @returns {never} */
function fail(code, message) {
  throw new CommandError(code, message);
}

async function getProject() {
  const project = await ppro.Project.getActiveProject();
  return project || fail("NO_PROJECT", "No project is open in Premiere Pro");
}

/** @param {Project} project */
async function getSequence(project) {
  const sequence = await project.getActiveSequence();
  return sequence || fail("NO_SEQUENCE", "No sequence is open. Use open_sequence or create_sequence first.");
}

/** @param {Project} project @param {string} id */
async function findSequence(project, id) {
  const sequence = (await project.getSequences()).find((s) => s.guid.toString() === id);
  return sequence || fail("NOT_FOUND", `No sequence with id ${id}`);
}

/**
 * Runs actions as one undo step. Premiere requires actions to be created while the project is locked, and a
 * selection is valid only inside its callback, so `build` runs there and must not be async.
 * @param {Project} project
 * @param {string} label name in Edit > Undo
 * @param {(selection: TrackItemSelection | undefined) => Action[]} build
 * @param {TrackItem[]} [items] track items to pass to `build` as a selection
 */
function transact(project, label, build, items) {
  /** @type {unknown} */
  let error;
  let done = false;
  let accepted = true;
  /** @param {TrackItemSelection} [selection] */
  const run = (selection) => {
    const actions = build(selection);
    const result = project.executeTransaction((compound) => {
      for (const action of actions) if (compound.addAction(action) === false) accepted = false;
    }, label);
    done = result !== false;
  };
  project.lockedAccess(() => {
    try {
      if (!items) return run();
      ppro.TrackItemSelection.createEmptySelection((selection) => {
        try {
          for (const item of items) selection.addItem(item);
          run(selection);
        } catch (e) {
          error = e;
        }
      });
    } catch (e) {
      error = e;
    }
  });
  if (error) throw error;
  if (!done) fail("EDIT_REJECTED", `Premiere Pro did not accept the edit "${label}"`);
  if (!accepted) fail("EDIT_REJECTED", `Premiere Pro accepted only part of the edit "${label}". Check the result.`);
}

/** @param {Sequence} sequence */
async function frameRate(sequence) {
  return (await sequence.getSettings()).getVideoFrameRate();
}

/** The frame boundary closest to a time in seconds. @param {number} at @param {FrameRate} rate */
function time(at, rate) {
  return ppro.TickTime.createWithSeconds(at).alignToNearestFrame(rate);
}

/** @param {TickTime} t */
const seconds = (t) => Math.round(t.seconds * 1e6) / 1e6;

/** An in or out point in seconds. Premiere returns a large negative time when none is set. @param {TickTime} t */
const point = (t) => (t.seconds < 0 ? undefined : seconds(t));

/** Windows paths can come with a "\\\\?\\" prefix. @param {string} path */
const plainPath = (path) => path.replace(/^\\\\\?\\/, "");

/**
 * The part of a clip between two times. A missing time is the clip's own in or out point, or else its start or end.
 * @param {ClipProjectItem} clip
 * @param {number} [from] seconds
 * @param {number} [to] seconds
 */
async function sourceRange(clip, from, to) {
  const { ANY } = ppro.Constants.MediaType;
  const [oldIn, oldOut] = [await clip.getInPoint(ANY), await clip.getOutPoint(ANY)];
  const old = oldIn.seconds < 0 || oldOut.seconds < 0 ? undefined : { in: oldIn, out: oldOut };
  const length = async () => {
    if (await clip.isSequence()) return (await clip.getSequence()).getEndTime();
    const media = await clip.getMedia();
    // getDuration is new in 27.0.
    return typeof media.getDuration === "function" ? media.getDuration() : media.duration;
  };
  const start = ppro.TickTime.createWithSeconds(from ?? old?.in.seconds ?? 0);
  const end = to === undefined ? (old?.out ?? (await length())) : ppro.TickTime.createWithSeconds(to);
  if (start.seconds >= end.seconds) fail("INVALID_INPUT", `in must be before out for "${clip.name}"`);
  return { old, start, end };
}

/** @param {ProjectItem | FolderItem} item */
function isFolder(item) {
  return item.type === ppro.Constants.ProjectItemType.BIN || item.type === ppro.Constants.ProjectItemType.ROOT;
}

/**
 * Every item in the project with its bin path, parents before children.
 * @param {Project} project
 */
async function walk(project) {
  /** @type {{ item: ProjectItem, bin: string, binId?: string }[]} */
  const found = [];
  /** @param {FolderItem} folder @param {string} bin @param {string} [binId] */
  const visit = async (folder, bin, binId) => {
    for (const item of await folder.getItems()) {
      found.push({ item, bin, binId });
      if (isFolder(item)) await visit(ppro.FolderItem.cast(item), `${bin}${item.name}/`, item.getId());
    }
  };
  await visit(await project.getRootItem(), "/");
  return found;
}

/** @param {Project} project @param {string} id */
async function findItem(project, id) {
  const found = (await walk(project)).find((f) => f.item.getId() === id);
  return found ? found.item : fail("NOT_FOUND", `No project item with id ${id}`);
}

/** The bin with this id, or the project root. @param {Project} project @param {string} [id] @returns {Promise<FolderItem>} */
async function findBin(project, id) {
  if (!id) return project.getRootItem();
  const item = await findItem(project, id);
  return isFolder(item) ? ppro.FolderItem.cast(item) : fail("INVALID_INPUT", `"${item.name}" is not a bin`);
}

/** @param {Project} project @param {string} id @returns {Promise<ClipProjectItem>} */
async function findClipItem(project, id) {
  const item = await findItem(project, id);
  const clip = isFolder(item) ? undefined : ppro.ClipProjectItem.cast(item);
  return clip || fail("INVALID_INPUT", `"${item.name}" is a bin, not a clip or sequence`);
}

module.exports = {
  ppro, CommandError, fail, getProject, getSequence, findSequence, transact, frameRate, time, seconds, point, plainPath, sourceRange,
  isFolder, walk, findItem, findBin, findClipItem,
};
