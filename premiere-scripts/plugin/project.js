/** @import { Action, Project, ProjectItem } from "@adobe/premierepro" */
const uxp = require("uxp");
const { ppro, fail, getProject, transact, point, plainPath, sourceRange, isFolder, walk, findItem, findBin, findClipItem } = require("./common.js");
const { native } = require("./files.js");
const { runJob } = require("./jobs.js");
const { ANY } = ppro.Constants.MediaType;

/** @param {Project} project */
const describeProject = (project) => ({ name: project.name, path: plainPath(project.path) });

async function status() {
  const project = await ppro.Project.getActiveProject();
  const sequence = project && (await project.getActiveSequence());
  return {
    premiere: uxp.host.version,
    plugin: uxp.versions.plugin,
    project: project ? describeProject(project) : null,
    sequence: sequence ? { id: sequence.guid.toString(), name: sequence.name } : null,
  };
}

/** @param {{ path: string }} params */
async function create_project({ path }) {
  const project = (await ppro.Project.createProject(native(path))) || fail("PREMIERE_ERROR", "Premiere Pro did not create the project");
  return describeProject(project);
}

/** @param {{ path: string }} params */
async function open_project({ path }) {
  // A dialog would block every tool until someone closes it.
  const options = new ppro.OpenProjectOptions().setShowLocateFileDialog(false).setShowWarningDialog(false);
  const project = (await ppro.Project.open(native(path), options)) || fail("PREMIERE_ERROR", "Premiere Pro did not open the project");
  return describeProject(project);
}

/** @param {{ path?: string }} params */
async function save_project({ path }) {
  const project = await getProject();
  const saved = path ? await project.saveAs(native(path)) : await project.save();
  if (saved === false) fail("PREMIERE_ERROR", "Premiere Pro did not save the project");
  const now = await getProject();
  return { saved: true, ...describeProject(now) };
}

/** @param {Awaited<ReturnType<typeof walk>>[number]} found */
async function summary({ item, bin, binId }) {
  const base = { id: item.getId(), name: item.name, bin, binId };
  if (isFolder(item)) return { ...base, type: "bin" };
  const clip = ppro.ClipProjectItem.cast(item);
  return { ...base, type: clip && (await clip.isSequence()) ? "sequence" : "clip" };
}

/** Runs something that adds project items and returns the new ones. @param {() => unknown} add */
async function newItems(add) {
  const project = await getProject();
  const before = new Set((await walk(project)).map((f) => f.item.getId()));
  await add();
  return Promise.all((await walk(project)).filter((f) => !before.has(f.item.getId())).map(summary));
}

/** @param {{ query?: string, binId?: string, type?: string, limit: number, offset: number }} params */
async function list_project_items({ query, binId, type, limit, offset }) {
  const project = await getProject();
  if (binId) await findBin(project, binId);
  const text = query?.toLowerCase();
  const found = (await walk(project)).filter((f) => (!text || f.item.name.toLowerCase().includes(text)) && (!binId || f.binId === binId));
  const items = (await Promise.all(found.map(summary))).filter((i) => !type || i.type === type);
  return { total: items.length, items: items.slice(offset, offset + limit) };
}

/** @param {{ id: string }} params */
async function get_project_item({ id }) {
  const project = await getProject();
  const found = (await walk(project)).find((f) => f.item.getId() === id) || fail("NOT_FOUND", `No project item with id ${id}`);
  const base = await summary(found);
  // Premiere cannot read the label color of a bin.
  if (base.type === "bin") return base;

  const clip = await findClipItem(project, id);
  const common = {
    ...base,
    colorLabel: await found.item.getColorLabelIndex(),
    in: point(await clip.getInPoint(ANY)),
    out: point(await clip.getOutPoint(ANY)),
  };
  if (base.type === "sequence") return { ...common, sequenceId: (await clip.getSequence()).guid.toString() };
  /** Titles and other generated items have no media file. @template T @param {() => Promise<T>} read */
  const optional = (read) => read().catch(() => undefined);
  return {
    ...common,
    path: await optional(() => clip.getMediaFilePath()),
    offline: await clip.isOffline(),
    frameRate: await optional(async () => (await clip.getFootageInterpretation()).getFrameRate()),
    proxy: (await clip.hasProxy()) ? await clip.getProxyPath() : undefined,
    hasTranscript: await optional(async () => ppro.Transcript.hasTranscript(clip)),
  };
}

/** @param {{ paths: string[], binId?: string, imageSequence: boolean, waitSeconds: number }} params */
async function import_media({ paths, binId, imageSequence, waitSeconds }) {
  const project = await getProject();
  const bin = ppro.ProjectItem.cast(await findBin(project, binId));
  return runJob("Import", waitSeconds, async () => {
    const imported = await newItems(() => project.importFiles(paths.map(native), true, bin, imageSequence));
    if (!imported.length) fail("IMPORT_FAILED", "Premiere Pro did not import anything. Check the paths and file formats.");
    return { requested: paths.length, imported };
  });
}

/** @param {{ name: string, parentId?: string }} params */
async function create_bin({ name, parentId }) {
  const project = await getProject();
  const parent = await findBin(project, parentId);
  const [bin] = await newItems(() => transact(project, "Create bin", () => [parent.createBinAction(name, true)]));
  return bin || fail("PREMIERE_ERROR", "The bin was not created");
}

/** @param {{ id: string, name?: string, colorLabel?: number, binId?: string, in?: number, out?: number }} params */
async function update_project_item({ id, name, colorLabel, binId, in: inPoint, out: outPoint }) {
  const project = await getProject();
  const item = await findItem(project, id);
  const bin = binId === undefined ? undefined : await findBin(project, binId === "root" ? undefined : binId);
  const clip = inPoint !== undefined || outPoint !== undefined ? await findClipItem(project, id) : undefined;
  const range = clip && (await sourceRange(clip, inPoint, outPoint));
  transact(project, "Change project item", () => {
    /** @type {Action[]} */
    const actions = [];
    if (name !== undefined) actions.push(item.createSetNameAction(name));
    if (colorLabel !== undefined) actions.push(item.createSetColorLabelAction(colorLabel));
    if (clip && range) actions.push(clip.createSetInOutPointsAction(range.start, range.end));
    if (bin) actions.push(item.getParentBin().createMoveItemAction(item, bin));
    return actions;
  });
  return get_project_item({ id });
}

/** @param {{ ids: string[] }} params */
async function delete_project_items({ ids }) {
  const project = await getProject();
  /** @type {ProjectItem[]} */
  const items = [];
  for (const id of ids) items.push(await findItem(project, id));
  transact(project, "Delete project items", () => items.map((item) => item.getParentBin().createRemoveItemAction(item)));
  const left = new Set((await walk(project)).map((f) => f.item.getId()));
  const kept = ids.filter((id) => left.has(id));
  if (kept.length) fail("EDIT_REJECTED", `Premiere Pro did not delete ${kept.join(", ")}`);
  return { deleted: ids.length };
}

/** @param {{ id: string }} params */
async function get_transcript({ id }) {
  const clip = await findClipItem(await getProject(), id);
  if (!ppro.Transcript.hasTranscript(clip)) fail("NO_TRANSCRIPT", `"${clip.name}" has no transcript. The user can create one in Window > Text > Transcript.`);
  return { name: clip.name, transcript: await ppro.Transcript.exportToJSON(clip) };
}

module.exports = {
  commands: {
    status, create_project, open_project, save_project, list_project_items, get_project_item, import_media,
    create_bin, update_project_item, delete_project_items, get_transcript,
  },
};
