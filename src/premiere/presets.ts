import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export interface Preset {
  name: string;
  path: string;
  /** "user" presets were saved by the user in Premiere Pro or Media Encoder. */
  source: "user" | "adobe";
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Names are stored as "($$$/some/key=High Quality 1080p HD)" or as plain text. */
export function presetName(xml: string): string | undefined {
  const text = /<PresetName>([^<]+)<\/PresetName>/.exec(xml)?.[1]?.trim();
  if (!text) return undefined;
  const name = /^\(\$\$\$\/[^=]*=(.*)\)$/.exec(text)?.[1] ?? text;
  return name.replace(/&(amp|lt|gt|quot|apos);/g, (_, entity: string) => ENTITIES[entity]!);
}

/** Adobe's own preset folders, newest Premiere Pro first. */
async function adobeFolders(): Promise<string[]> {
  const mac = process.platform === "darwin";
  const apps = mac ? "/Applications" : join(process.env.ProgramFiles ?? "C:\\Program Files", "Adobe");
  const names = (await readdir(apps).catch(() => [])).filter((n) => n.startsWith("Adobe Premiere Pro")).sort().reverse();
  return names.map((n) => join(apps, n, ...(mac ? [`${n}.app`, "Contents"] : []), "MediaIO", "systempresets"));
}

export async function readPresets(folder: string, source: Preset["source"]): Promise<Preset[]> {
  const entries = await readdir(folder, { recursive: true }).catch(() => []);
  const found: Preset[] = [];
  for (const entry of entries.filter((e) => e.toLowerCase().endsWith(".epr"))) {
    const path = join(folder, entry);
    const name = presetName(await readFile(path, "utf8").catch(() => ""));
    if (name) found.push({ name, path, source });
  }
  return found;
}

export async function findPresets(): Promise<Preset[]> {
  const user = await readPresets(join(homedir(), "Documents", "Adobe", "Adobe Media Encoder"), "user");
  const adobe = await Promise.all((await adobeFolders()).map((folder) => readPresets(folder, "adobe")));
  return [...user, ...adobe.flat()];
}
