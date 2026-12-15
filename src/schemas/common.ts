import { z } from "zod";

export const id = z.string().min(1);
export const clipId = z
  .string()
  .regex(/^[VA]\d+:-?\d+$/, 'Clip ids look like "V1:254016000000"')
  .describe("Clip id from get_sequence");
export const clipIds = z.array(clipId).min(1).max(200).describe("Clip ids from get_sequence");
/** A time in seconds. */
export const at = z.number().min(0).max(360_000);
export const track = z.number().int().min(1).max(99);
export const mode = z
  .enum(["overwrite", "insert"])
  .default("overwrite")
  .describe("overwrite replaces what is there; insert pushes later clips to the right");
export const overwrite = z.boolean().default(false).describe("Replace an existing file. Use only if the user asked for it.");
