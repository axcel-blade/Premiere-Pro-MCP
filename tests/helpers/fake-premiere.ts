/**
 * A small stand-in for Premiere Pro's UXP API. It throws when the plugin breaks one of Premiere's rules:
 * actions must be created inside lockedAccess, and added inside executeTransaction.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const TICKS = 254_016_000_000;

interface Action {
  run: () => void;
}

let locked = false;
/** Set by a test to make the next transaction fail. */
export const faults = { rejectNext: false, frameDelay: 0, exportResult: undefined as boolean | undefined, importDelay: 0 };

function action(run: () => void): Action {
  if (!locked) throw new Error("Action created outside lockedAccess");
  return { run };
}

export class Time {
  constructor(readonly ticksNumber: number) {}
  static createWithSeconds = (s: number) => new Time(Math.round(s * TICKS));
  get seconds() {
    return this.ticksNumber / TICKS;
  }
  get ticks() {
    return String(this.ticksNumber);
  }
  add = (t: Time) => new Time(this.ticksNumber + t.ticksNumber);
  subtract = (t: Time) => new Time(this.ticksNumber - t.ticksNumber);
  alignToNearestFrame = (rate: { value: number }) => {
    const frame = TICKS / rate.value;
    return new Time(Math.round(Math.round(this.ticksNumber / frame) * frame));
  };
}
const sec = Time.createWithSeconds;
/** What Premiere returns for an in or out point that is not set. */
const UNSET = sec(-400_000);

let nextId = 1;
const guid = (value: string) => ({ toString: () => value });

export class Item {
  id = `item-${nextId++}`;
  parent?: Item;
  children: Item[] = [];
  label = 0;
  in = UNSET;
  out = UNSET;
  /** Audio with channels that do not fit the chosen track, such as 5.1. */
  surround = false;
  markers = new FakeMarkers();
  sequence?: FakeSequence;
  transcript?: string;
  constructor(
    public name: string,
    readonly type: number,
    readonly path = "",
  ) {}

  getId = () => this.id;
  getParentBin = () => this.parent;
  getItems = async () => [...this.children];
  getColorLabelIndex = async () => {
    if (this.type !== CLIP) throw new Error("Failed to get color label property");
    return this.label;
  };
  getMedia = async () => ({ getDuration: () => sec(10) });
  createClearInOutPointsAction = () =>
    action(() => {
      this.in = UNSET;
      this.out = UNSET;
    });
  createSetNameAction = (name: string) => action(() => void (this.name = name));
  createSetColorLabelAction = (label: number) => action(() => void (this.label = label));
  createBinAction = (name: string) => action(() => void this.add(new Item(name, BIN)));
  createRemoveItemAction = (item: Item) => action(() => this.remove(item));
  createMoveItemAction = (item: Item, target: Item) =>
    action(() => {
      this.remove(item);
      target.add(item);
    });

  isSequence = async () => !!this.sequence;
  getSequence = async () => this.sequence;
  getInPoint = async () => this.in;
  getOutPoint = async () => this.out;
  getMediaFilePath = async () => this.path;
  isOffline = async () => false;
  hasProxy = async () => false;
  getFootageInterpretation = async () => ({ getFrameRate: () => 25 });
  createSetInOutPointsAction = (start: Time, end: Time) =>
    action(() => {
      this.in = start;
      this.out = end;
    });

  add(item: Item): Item {
    item.parent = this;
    this.children.push(item);
    return item;
  }
  private remove(item: Item): void {
    if (!this.children.includes(item)) throw new Error("Not in this bin");
    this.children = this.children.filter((c) => c !== item);
  }
}

class Param {
  keys?: { position: Time; value: unknown; mode?: number }[];
  constructor(
    readonly displayName: string,
    public value: unknown,
    private readonly animatable = true,
  ) {}
  isTimeVarying = () => !!this.keys;
  areKeyframesSupported = async () => this.animatable;
  getStartValue = async () => ({ value: { value: this.value } });
  getValueAtTime = async (t: Time) => ({ value: this.keys!.find((k) => k.position.ticks === t.ticks)!.value });
  getKeyframeListAsTickTimes = () => this.keys!.map((k) => k.position);
  createKeyframe = (value: unknown) => {
    if (typeof value !== typeof this.value) throw new Error(`Incompatible value for ${this.displayName}`);
    return { position: sec(0), value };
  };
  createSetValueAction = (k: { value: unknown }) => action(() => void (this.value = k.value));
  createSetTimeVaryingAction = (on: boolean) => action(() => void (this.keys = on ? (this.keys ?? []) : undefined));
  createAddKeyframeAction = (k: { position: Time; value: unknown }) =>
    action(() => {
      if (!this.keys) throw new Error("Keyframes are off");
      this.keys.push(k);
    });
  createSetInterpolationAtKeyframeAction = (t: Time, mode: number) => {
    const key = this.keys?.find((k) => k.position.ticks === t.ticks);
    if (!key) throw new Error("No keyframe at this time");
    return action(() => void (key.mode = mode));
  };
}

class FakeComponent {
  params: Param[];
  constructor(
    readonly name: string,
    readonly matchName: string,
    params: Param[],
  ) {
    this.params = params;
  }
  getDisplayName = async () => this.name;
  getMatchName = async () => this.matchName;
  getParamCount = () => this.params.length;
  getParam = (i: number) => this.params[i]!;
}

export class TrackItem {
  disabled = false;
  selected = false;
  transitions: Record<string, { name: string; duration: number }> = {};
  components: FakeComponent[];
  constructor(
    public name: string,
    readonly source: Item,
    public start: Time,
    public end: Time,
    public inPoint: Time,
    readonly video: boolean,
  ) {
    this.components = video
      ? [
          new FakeComponent("Opacity", "AE.ADBE Opacity", [new Param("Opacity", 100), new Param("", 0)]),
          new FakeComponent("Motion", "AE.ADBE Motion", [new Param("Position", new Point(0.5, 0.5)), new Param("Scale", 100), new Param("Uniform Scale", true, false)]),
        ]
      : [new FakeComponent("Volume", "Internal Volume Stereo", [new Param("Level", 0)])];
  }
  getName = async () => this.name;
  getStartTime = async () => this.start;
  getEndTime = async () => this.end;
  getInPoint = async () => this.inPoint;
  getOutPoint = async () => this.inPoint.add(this.end.subtract(this.start));
  getSpeed = async () => 1;
  isDisabled = async () => this.disabled;
  getIsSelected = async () => this.selected;
  getProjectItem = async () => this.source;
  createSetNameAction = (name: string) => action(() => void (this.name = name));
  createSetDisabledAction = (d: boolean) => action(() => void (this.disabled = d));
  createMoveAction = (by: Time) =>
    action(() => {
      this.start = this.start.add(by);
      this.end = this.end.add(by);
    });
  createSetStartAction = (t: Time) =>
    action(() => {
      this.inPoint = this.inPoint.add(t.subtract(this.start));
      this.start = t;
    });
  createSetEndAction = (t: Time) => action(() => void (this.end = t));
  createAddVideoTransitionAction = (t: { name: string }, o: Options) =>
    action(() => void (this.transitions[o.start ? "start" : "end"] = { name: t.name, duration: o.duration }));
  createRemoveVideoTransitionAction = (position: number) => action(() => void delete this.transitions[position === 0 ? "start" : "end"]);
  getComponentChain = async () => ({
    getComponentCount: () => this.components.length,
    getComponentAtIndex: (i: number) => this.components[i]!,
    createAppendComponentAction: (c: FakeComponent) => action(() => void this.components.push(c)),
    createRemoveComponentAction: (c: FakeComponent) =>
      action(() => void (this.components = this.components.filter((x) => x !== c))),
  });
}

class Options {
  start = false;
  duration = 0;
  setApplyToStart(on: boolean) {
    this.start = on;
    return this;
  }
  setDuration(t: Time) {
    this.duration = t.seconds;
    return this;
  }
}

class Point {
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}
}

class Track {
  items: TrackItem[] = [];
  muted = false;
  constructor(public name: string) {}
  getTrackItems = () => [...this.items].sort((a, b) => a.start.ticksNumber - b.start.ticksNumber);
  isMuted = async () => this.muted;
  setMute = async (m: boolean) => (this.muted = m);
  createSetNameAction = (name: string) => action(() => void (this.name = name));
}

class FakeMarkers {
  list: { id: string; name: string; type: string; start: Time; duration: Time; comments: string; color: number }[] = [];
  getMarkers = () =>
    this.list.map((m) => ({
      guid: guid(m.id),
      getName: () => m.name,
      getType: () => m.type,
      getStart: () => m.start,
      getDuration: () => m.duration,
      getComments: () => m.comments,
      getColorIndex: () => m.color,
      createSetColorByIndexAction: (c: number) => action(() => void (m.color = c)),
    }));
  createAddMarkerAction = (name: string, type: string, start: Time, duration: Time, comments: string) =>
    action(() => void this.list.push({ id: `marker-${nextId++}`, name, type, start, duration, comments, color: 0 }));
  createRemoveMarkerAction = (marker: { guid: { toString(): string } }) =>
    action(() => void (this.list = this.list.filter((m) => m.id !== marker.guid.toString())));
}

export class FakeSequence {
  guid = guid(`sequence-${nextId++}`);
  video = [new Track("Video 1"), new Track("Video 2")];
  audio = [new Track("Audio 1")];
  settings = { width: 1920, height: 1080, fps: 25 };
  position = sec(0);
  in = UNSET;
  out = UNSET;
  markers = new FakeMarkers();
  constructor(readonly item: Item) {
    item.sequence = this;
  }
  get name() {
    return this.item.name;
  }
  tracks = () => [...this.video, ...this.audio];
  getProjectItem = async () => this.item;
  getFrameSize = async () => ({ width: this.settings.width, height: this.settings.height });
  getSettings = async () => {
    const draft = { ...this.settings };
    return {
      draft,
      getVideoFrameRate: () => ({ value: draft.fps }),
      setVideoFrameRate: (r: { value: number }) => void (draft.fps = r.value),
      getVideoFrameRect: async () => ({ width: draft.width, height: draft.height }),
      setVideoFrameRect: async (r: { width: number; height: number }) => void Object.assign(draft, { width: r.width, height: r.height }),
    };
  };
  createSetSettingsAction = (s: { draft: FakeSequence["settings"] }) => action(() => void (this.settings = s.draft));
  getEndTime = async () => new Time(Math.max(0, ...this.tracks().flatMap((t) => t.items.map((i) => i.end.ticksNumber))));
  getPlayerPosition = async () => this.position;
  setPlayerPosition = async (t: Time) => void (this.position = t);
  getInPoint = async () => this.in;
  getOutPoint = async () => this.out;
  createSetInPointAction = (t: Time) => action(() => void (this.in = t));
  createSetOutPointAction = (t: Time) => action(() => void (this.out = t));
  getVideoTrackCount = async () => this.video.length;
  getAudioTrackCount = async () => this.audio.length;
  getVideoTrack = async (i: number) => this.video[i];
  getAudioTrack = async (i: number) => this.audio[i];
  createCloneAction = () =>
    action(() => {
      const copy = new FakeSequence(this.item.parent!.add(new Item(`${this.name} Copy`, CLIP)));
      app.project!.sequences.push(copy);
    });
  setSelection = (s: Selection) => void this.tracks().forEach((t) => t.items.forEach((i) => (i.selected = s.items.includes(i))));
  getSelection = async () => ({ items: this.tracks().flatMap((t) => t.items.filter((i) => i.selected)) });

  place(source: Item, at: Time, v: number, a: number, insert: boolean): void {
    const [from, to] = source.in === UNSET ? [sec(0), sec(10)] : [source.in, source.out];
    const length = to.subtract(from);
    if (source.surround) a = this.audio.length;
    const end = at.add(length);
    for (const [list, index, name] of [[this.video, v, "Video"], [this.audio, a, "Audio"]] as const) {
      if (index === list.length) list.push(new Track(`${name} ${index + 1}`));
      const track = list[index]!;
      if (insert) {
        for (const i of track.items.filter((i) => i.start.ticksNumber >= at.ticksNumber)) {
          i.start = i.start.add(length);
          i.end = i.end.add(length);
        }
      } else {
        track.items = track.items.filter((i) => i.start.ticksNumber >= end.ticksNumber || i.end.ticksNumber <= at.ticksNumber);
      }
      track.items.push(new TrackItem(source.name, source, at, end, from, name === "Video"));
    }
  }
}

interface Selection {
  items: TrackItem[];
  addItem(i: TrackItem): void;
}

const [BIN, CLIP, ROOT] = [0, 1, 4];

export class FakeProject {
  root = new Item("Root", ROOT);
  sequences: FakeSequence[] = [];
  active?: FakeSequence;
  undo: string[] = [];
  saved = 0;
  constructor(public path: string) {}
  get name() {
    return this.path.split(/[\\/]/).pop()!;
  }
  getRootItem = async () => this.root;
  getActiveSequence = async () => this.active;
  setActiveSequence = async (s: FakeSequence) => void (this.active = s);
  openSequence = async () => true;
  getSequences = async () => this.sequences;
  createSequence = async (name: string) => {
    const sequence = new FakeSequence(this.root.add(new Item(name, CLIP)));
    this.sequences.push(sequence);
    return sequence;
  };
  createSequenceFromMedia = async (name: string, clips: Item[]) => {
    const sequence = await this.createSequence(name);
    for (const clip of clips) sequence.place(clip, await sequence.getEndTime(), 0, 0, false);
    return sequence;
  };
  deleteSequence = async (s: FakeSequence) => {
    this.sequences = this.sequences.filter((x) => x !== s);
    return true;
  };
  importFiles = async (paths: string[], _quiet: boolean, bin: Item) => {
    await new Promise((resolve) => setTimeout(resolve, faults.importDelay));
    for (const path of paths) bin.add(new Item(path.split(/[\\/]/).pop()!, CLIP, path));
    return true;
  };
  save = async () => {
    this.saved++;
    return true;
  };
  saveAs = async (path: string) => {
    this.path = path;
    return this.save();
  };
  lockedAccess = (run: () => void) => {
    locked = true;
    try {
      run();
    } finally {
      locked = false;
    }
  };
  executeTransaction = (build: (c: { addAction(a: Action): boolean }) => void, label: string) => {
    if (!locked) throw new Error("Transaction outside lockedAccess");
    if (faults.rejectNext) {
      faults.rejectNext = false;
      return false;
    }
    const actions: Action[] = [];
    build({ addAction: (a) => !!actions.push(a) });
    for (const a of actions) a.run();
    this.undo.push(label);
    return true;
  };
}

export const app: { project?: FakeProject; exports: unknown[][] } = { exports: [] };

/** What `require("premierepro")` returns in the plugin. */
export const ppro = {
  Constants: {
    MediaType: { ANY: 0 },
    ProjectItemType: { BIN, CLIP, ROOT },
    TrackItemType: { CLIP: 1 },
    InterpolationMode: { LINEAR: 2, BEZIER: 0, HOLD: 1 },
    TransitionPosition: { START: 0, END: 1 },
    ExportType: { QUEUE_TO_AME: 0, IMMEDIATELY: 2 },
  },
  Project: {
    getActiveProject: async () => app.project,
    createProject: async (path: string) => (app.project = new FakeProject(path)),
    open: async (path: string) => (app.project = new FakeProject(path)),
  },
  OpenProjectOptions: class {
    setShowLocateFileDialog = () => this;
    setShowWarningDialog = () => this;
  },
  TickTime: Time,
  FrameRate: { createWithValue: (value: number) => ({ value }) },
  PointF: Point,
  FolderItem: { cast: (i: Item) => i },
  ClipProjectItem: { cast: (i: Item) => i },
  ProjectItem: { cast: (i: Item) => i },
  ProjectUtils: { getSelection: async () => ({ getItems: async () => app.project!.root.children.slice(0, 1) }) },
  Marker: { MARKER_TYPE_COMMENT: "Comment", MARKER_TYPE_CHAPTER: "Chapter", MARKER_TYPE_WEBLINK: "WebLink" },
  Markers: { getMarkers: async (owner: Item | FakeSequence) => owner.markers },
  Transcript: { hasTranscript: (i: Item) => !!i.transcript, exportToJSON: async (i: Item) => i.transcript },
  AddTransitionOptions: Options,
  TrackItemSelection: {
    createEmptySelection: (use: (s: Selection) => void) => {
      const items: TrackItem[] = [];
      use({ items, addItem: (i) => void items.push(i) });
      return true;
    },
  },
  SequenceEditor: {
    getEditor: (s: FakeSequence) => ({
      createOverwriteItemAction: (i: Item, at: Time, v: number, a: number) => action(() => s.place(i, at, v, a, false)),
      createInsertProjectItemAction: (i: Item, at: Time, v: number, a: number) => action(() => s.place(i, at, v, a, true)),
      createRemoveItemsAction: (selection: Selection, ripple: boolean) =>
        action(() => {
          for (const track of s.tracks()) track.items = track.items.filter((i) => !selection.items.includes(i));
          if (!ripple) return;
          // Premiere closes the gap on every track, or on none when a clip is in the way.
          const [{ start, end }] = selection.items as [TrackItem];
          const isLater = (i: TrackItem) => i.start.ticksNumber >= end.ticksNumber;
          if (s.tracks().some((t) => t.items.some(isLater) && t.items.some((i) => !isLater(i) && i.end.ticksNumber > start.ticksNumber))) return;
          for (const i of s.tracks().flatMap((t) => t.items.filter(isLater))) {
            i.start = i.start.subtract(end.subtract(start));
            i.end = i.end.subtract(end.subtract(start));
          }
        }),
      createCloneTrackItemAction: (i: TrackItem, offset: Time, v: number, a: number) =>
        action(() => {
          const list = i.video ? s.video : s.audio;
          const track = list[list.findIndex((t) => t.items.includes(i)) + (i.video ? v : a)]!;
          track.items.push(new TrackItem(i.name, i.source, i.start.add(offset), i.end.add(offset), i.inPoint, i.video));
        }),
      insertMogrtFromPath: (path: string, at: Time, v: number) => {
        if (!locked) throw new Error("insertMogrtFromPath outside lockedAccess");
        const title = new Item(path.split(/[\\/]/).pop()!, CLIP, path);
        const clip = new TrackItem(title.name, title, at, at.add(sec(5)), sec(0), true);
        // The template's own layers appear a moment later.
        setTimeout(() => clip.components.push(new FakeComponent("Graphic Parameters", "AE.ADBE Capsule", [new Param("Title", "Name")])), 50);
        s.video[v]!.items.push(clip);
      },
    }),
  },
  SequenceUtils: {
    SEQUENCE_OPERATION_APPLYCUT: "ApplyCuts",
    SEQUENCE_OPERATION_CREATEMARKER: "CreateMarkers",
    performSceneEditDetectionOnSelection: async (operation: string, selection: { items: TrackItem[] }) => {
      if (operation === "CreateMarkers") return true;
      const [clip] = selection.items;
      const track = app.project!.active!.video.find((t) => t.items.includes(clip!))!;
      const middle = sec((clip!.start.seconds + clip!.end.seconds) / 2);
      track.items.push(new TrackItem(clip!.name, clip!.source, middle, clip!.end, middle, true));
      clip!.end = middle;
      return true;
    },
  },
  VideoFilterFactory: {
    getMatchNames: async () => ["AE.ADBE Gaussian Blur 2", "PR.ADBE Tint"],
    getDisplayNames: async () => ["Gaussian Blur", "Tint"],
    createComponent: async (matchName: string) => new FakeComponent("Gaussian Blur", matchName, [new Param("Blurriness", 0)]),
  },
  AudioFilterFactory: {
    getDisplayNames: async () => ["Reverb"],
    createComponentByDisplayName: async (name: string) => {
      const wet = new Param("Wet", 0.5);
      // Audio effects count as animated even without keyframes.
      wet.keys = [];
      return new FakeComponent(name, name, [wet]);
    },
  },
  TransitionFactory: {
    getVideoTransitionMatchNames: async () => ["AE.ADBE Cross Dissolve New"],
    createVideoTransition: async (name: string) => ({ name }),
  },
  Exporter: {
    exportSequenceFrame: async (_s: FakeSequence, _t: Time, name: string, folder: string, width: number, height: number) => {
      setTimeout(() => writeFileSync(join(folder, name), `png ${width}x${height}`), faults.frameDelay);
      return true;
    },
  },
  EncoderManager: {
    getManager: () => ({
      isAMEInstalled: false,
      exportSequence: async (s: FakeSequence, type: number, path: string, preset: string, full: boolean) => {
        app.exports.push([s.name, type, preset, full]);
        if (faults.exportResult !== false) writeFileSync(path, "video");
        return faults.exportResult ?? true;
      },
    }),
  },
  ProjectConverter: {
    // Returns only when the user closes the export log.
    exportAAF: (_s: FakeSequence, path: string) => {
      writeFileSync(path, "aaf");
      return new Promise<boolean>(() => {});
    },
    exportAsFinalCutProXML: async (_s: FakeSequence, path: string) => {
      writeFileSync(path, "<xmeml/>");
      return true;
    },
  },
};
