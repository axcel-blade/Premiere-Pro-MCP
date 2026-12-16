import type { AudioClipTrackItem, VideoClipTrackItem } from "@adobe/premierepro";

export type TrackItem = VideoClipTrackItem | AudioClipTrackItem;

export interface Clip {
  /** Track and start time, such as "V1:254016000000". Changes when the clip moves. */
  id: string;
  kind: "video" | "audio";
  /** Counted from 1, as in Premiere Pro. */
  track: number;
  item: TrackItem;
}

/** The part of UXP's fs module the plugin uses. Unlike in Node.js, these return promises. */
export interface UxpFs {
  readFile(path: string, options: { encoding: "utf-8" }): Promise<string>;
  writeFile(path: string, data: string, options: { encoding: "utf-8" }): Promise<number>;
  readdir(path: string): Promise<string[]>;
  lstat(path: string): Promise<{ size: number }>;
  rename(from: string, to: string): Promise<number>;
  unlink(path: string): Promise<number>;
  mkdir(path: string, options: { recursive: boolean }): Promise<number>;
}

// Inputs are checked by the server before they get here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Command = (params: any) => unknown;
