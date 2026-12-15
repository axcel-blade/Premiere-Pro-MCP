/**
 * @import { Action, AudioClipTrackItem, Component, ComponentParam, TickTime, VideoClipTrackItem } from "@adobe/premierepro"
 * @import { Clip } from "./types.js"
 */
const { ppro, fail, getProject, getSequence, transact, frameRate, time, seconds } = require("./common.js");
const { findClips, describe } = require("./clips.js");

/** @typedef {number | string | boolean | [number, number] | { red: number, green: number, blue: number, alpha: number }} Value */

const round = (/** @type {number} */ n) => Math.round(n * 1e4) / 1e4;

/**
 * Turns any of Premiere's value types into JSON.
 * @param {any} v
 * @returns {unknown}
 */
function toJson(v) {
  // Keyframes wrap their value, sometimes twice.
  for (let i = 0; i < 3 && v && typeof v === "object" && v.value !== undefined; i++) v = v.value;
  if (typeof v === "number") return round(v);
  if (!v || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(toJson);
  if (typeof v.getText === "function") return v.getText();
  if (typeof v.red === "number") return { red: v.red, green: v.green, blue: v.blue, alpha: v.alpha };
  if (typeof v.x === "number") return [round(v.x), round(v.y)];
  return undefined;
}

/**
 * Keyframes are in the clip's own time, which starts at its source in point. Tools use timeline time.
 * @param {Clip} clip
 */
async function clipTime(clip) {
  const offset = (await clip.item.getInPoint()).subtract(await clip.item.getStartTime());
  return {
    toClip: (/** @type {TickTime} */ t) => t.add(offset),
    toTimeline: (/** @type {TickTime} */ t) => seconds(t.subtract(offset)),
  };
}

/** @typedef {Awaited<ReturnType<typeof clipTime>>} ClipTime */

/** @param {ComponentParam} param @param {number} index @param {ClipTime} convert */
async function describeParam(param, index, convert) {
  const base = { index, name: param.displayName.trim() || undefined };
  try {
    if (!param.isTimeVarying()) return { ...base, value: toJson(await param.getStartValue()) };
    const keyframes = [];
    for (const t of param.getKeyframeListAsTickTimes()) keyframes.push({ at: convert.toTimeline(t), value: toJson(await param.getValueAtTime(t)) });
    // Audio effects count as animated even without keyframes.
    return keyframes.length ? { ...base, keyframes } : { ...base, value: toJson(await param.getStartValue()) };
  } catch {
    // Some parameters, such as masks and curves, have no readable value.
    return { ...base, unreadable: true };
  }
}

/** @param {Component} component @param {number} index @param {ClipTime} convert */
async function describeComponent(component, index, convert) {
  const params = [];
  for (let i = 0; i < component.getParamCount(); i++) {
    const param = await describeParam(component.getParam(i), i, convert);
    // Premiere also lists unused slots and group headings, which have no name.
    if (param.name) params.push(param);
  }
  return { index, name: await component.getDisplayName(), matchName: await component.getMatchName(), params };
}

/** @param {{ clip: string }} params */
async function get_clip({ clip: id }) {
  const [clip] = await findClips(await getSequence(await getProject()), [id]);
  const convert = await clipTime(clip);
  const chain = await clip.item.getComponentChain();
  const effects = [];
  for (let i = 0; i < chain.getComponentCount(); i++) effects.push(await describeComponent(chain.getComponentAtIndex(i), i, convert));
  const source = await clip.item.getProjectItem().catch(() => undefined);
  return { ...(await describe(clip)), itemId: source?.getId(), effects };
}

async function videoEffects() {
  const matchNames = await ppro.VideoFilterFactory.getMatchNames();
  const names = await ppro.VideoFilterFactory.getDisplayNames();
  // The lists can be paired only when they have the same length.
  return matchNames.map((matchName, i) => ({ matchName, name: names.length === matchNames.length ? names[i] : undefined }));
}

/** @param {{ kind: "video" | "audio" | "transition", query?: string, limit: number }} params */
async function list_effects({ kind, query = "", limit }) {
  /** @type {{ name?: string, matchName?: string }[]} */
  let effects;
  if (kind === "audio") effects = (await ppro.AudioFilterFactory.getDisplayNames()).map((name) => ({ name }));
  else if (kind === "transition") effects = (await ppro.TransitionFactory.getVideoTransitionMatchNames()).map((matchName) => ({ matchName }));
  else effects = await videoEffects();
  effects = effects.filter((e) => `${e.name ?? ""} ${e.matchName ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  return { total: effects.length, effects: effects.slice(0, limit) };
}

/** @param {{ clips: string[], effect: string }} params */
async function apply_effect({ clips, effect }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const found = await findClips(sequence, clips);
  const { kind } = found[0];
  if (found.some((c) => c.kind !== kind)) fail("INVALID_INPUT", "Give video clips or audio clips, not both");

  /** @type {(() => Action)[]} */
  const create = [];
  if (kind === "video") {
    const match = (await videoEffects()).find((e) => e.matchName === effect || e.name === effect) || fail("NOT_FOUND", `No video effect "${effect}". Use list_effects.`);
    for (const clip of found) {
      const item = /** @type {VideoClipTrackItem} */ (clip.item);
      const chain = await item.getComponentChain();
      const component = await ppro.VideoFilterFactory.createComponent(match.matchName);
      create.push(() => chain.createAppendComponentAction(component));
    }
  } else {
    if (!(await ppro.AudioFilterFactory.getDisplayNames()).includes(effect)) fail("NOT_FOUND", `No audio effect "${effect}". Use list_effects.`);
    for (const clip of found) {
      const item = /** @type {AudioClipTrackItem} */ (clip.item);
      const chain = await item.getComponentChain();
      const component = await ppro.AudioFilterFactory.createComponentByDisplayName(effect, item);
      create.push(() => chain.createAppendComponentAction(component));
    }
  }
  transact(project, "Apply effect", () => create.map((make) => make()));

  const applied = [];
  for (const clip of await findClips(sequence, clips)) {
    const chain = await clip.item.getComponentChain();
    const index = chain.getComponentCount() - 1;
    applied.push({ clip: clip.id, effect: await describeComponent(chain.getComponentAtIndex(index), index, await clipTime(clip)) });
  }
  return { applied };
}

/** @param {string} id @param {number} effect */
async function findComponent(id, effect) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const [clip] = await findClips(sequence, [id]);
  const chain = await clip.item.getComponentChain();
  const count = chain.getComponentCount();
  if (effect >= count) fail("NOT_FOUND", `${id} has ${count} effects, counted from 0. Use get_clip.`);
  return { project, sequence, clip, chain, count, component: chain.getComponentAtIndex(effect) };
}

const BUILT_IN = /^(Internal |AE\.ADBE (Opacity|Motion|Graphic Group|Text|Shape|Capsule)$)/;

/** @param {{ clip: string, effect: number }} params */
async function remove_effect({ clip: id, effect }) {
  const { project, sequence, chain, count, component } = await findComponent(id, effect);
  const name = await component.getDisplayName();
  // Premiere would really remove these, which leaves a clip that the user cannot repair.
  if (BUILT_IN.test(await component.getMatchName())) fail("INVALID_INPUT", `"${name}" is built in and cannot be removed. Set its values with set_effect_param instead.`);
  transact(project, "Remove effect", () => [chain.createRemoveComponentAction(component)]);
  const [clip] = await findClips(sequence, [id]);
  if ((await clip.item.getComponentChain()).getComponentCount() >= count) fail("EDIT_REJECTED", `Premiere Pro did not remove "${name}"`);
  return { removed: name };
}

/** @param {ComponentParam} param @param {Value} value */
function makeKeyframe(param, value) {
  if (Array.isArray(value)) return param.createKeyframe(new ppro.PointF(value[0], value[1]));
  if (typeof value === "object") return param.createKeyframe(new ppro.Color(value.red, value.green, value.blue, value.alpha));
  return param.createKeyframe(value);
}

/** @typedef {{ at: number, value: Value, interpolation: "linear" | "bezier" | "hold" }} NewKeyframe */

/** @param {{ clip: string, effect: number, param: number, value?: Value, keyframes?: NewKeyframe[] }} params */
async function set_effect_param({ clip: id, effect, param: index, value, keyframes }) {
  const { project, sequence, clip, component } = await findComponent(id, effect);
  const count = component.getParamCount();
  if (index >= count) fail("NOT_FOUND", `The effect has ${count} parameters, counted from 0. Use get_clip.`);
  const param = component.getParam(index);
  const convert = await clipTime(clip);
  const animated = param.isTimeVarying();
  // Turning animation off removes the old keyframes.
  const clear = () => animated && transact(project, "Clear keyframes", () => [param.createSetTimeVaryingAction(false)]);

  if (keyframes) {
    if (!(await param.areKeyframesSupported())) fail("INVALID_INPUT", `"${param.displayName}" cannot be animated`);
    const rate = await frameRate(sequence);
    const { LINEAR, BEZIER, HOLD } = ppro.Constants.InterpolationMode;
    const modes = { linear: LINEAR, bezier: BEZIER, hold: HOLD };
    const keys = keyframes.map((k) => ({ ...k, time: convert.toClip(time(k.at, rate)) }));
    clear();
    transact(project, "Turn on keyframes", () => [param.createSetTimeVaryingAction(true)]);
    transact(project, "Set keyframes", () =>
      keys.map((k) => {
        const keyframe = makeKeyframe(param, k.value);
        keyframe.position = k.time;
        return param.createAddKeyframeAction(keyframe);
      }),
    );
    transact(project, "Set interpolation", () => keys.map((k) => param.createSetInterpolationAtKeyframeAction(k.time, modes[k.interpolation])));
  } else if (value !== undefined) {
    // Premiere Pro 27.0.1 accepts new text but blanks it, even when the same text is written back.
    if (typeof value === "string") fail("NOT_AVAILABLE", `Premiere Pro's plugin API cannot change the text of a template. The user can edit "${param.displayName.trim()}" in the Properties panel.`);
    clear();
    transact(project, "Set effect value", () => [param.createSetValueAction(makeKeyframe(param, value), true)]);
  }
  return describeParam((await findComponent(id, effect)).component.getParam(index), index, convert);
}

/** @param {Clip} clip */
function videoItem(clip) {
  if (clip.kind !== "video") fail("INVALID_INPUT", "Premiere Pro's plugin API has transitions for video clips only");
  return /** @type {VideoClipTrackItem} */ (clip.item);
}

/** @param {{ clips: string[], transition: string, position: "start" | "end", duration: number }} params */
async function add_transition({ clips, transition, position, duration }) {
  const project = await getProject();
  const sequence = await getSequence(project);
  const items = (await findClips(sequence, clips)).map(videoItem);
  if (!(await ppro.TransitionFactory.getVideoTransitionMatchNames()).includes(transition)) {
    fail("NOT_FOUND", `No transition "${transition}". Use list_effects with kind "transition".`);
  }
  const length = time(duration, await frameRate(sequence));
  /** @type {(() => Action)[]} */
  const create = [];
  for (const item of items) {
    const effect = await ppro.TransitionFactory.createVideoTransition(transition);
    const options = new ppro.AddTransitionOptions().setApplyToStart(position === "start").setDuration(length);
    create.push(() => item.createAddVideoTransitionAction(effect, options));
  }
  transact(project, "Add transition", () => create.map((make) => make()));
  return { added: items.length };
}

/** @param {{ clips: string[], position: "start" | "end" }} params */
async function remove_transition({ clips, position }) {
  const project = await getProject();
  const items = (await findClips(await getSequence(project), clips)).map(videoItem);
  const { START, END } = ppro.Constants.TransitionPosition;
  transact(project, "Remove transition", () => items.map((item) => item.createRemoveVideoTransitionAction(position === "start" ? START : END)));
  return { clips: items.length };
}

module.exports = { commands: { get_clip, list_effects, apply_effect, remove_effect, set_effect_param, add_transition, remove_transition } };
