import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { presetName, readPresets } from "../../src/premiere/presets.js";
import { installPlugin, packPlugin, PLUGIN_DIR } from "../../src/premiere/install.js";
import { readTranscript } from "../../src/utils/transcript.js";

const dir = mkdtempSync(join(tmpdir(), "ppmcp-install-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Reads the archive through its central directory, as an unzip program does. */
function unzip(file: Buffer): Map<string, { data: Buffer; crc: number }> {
  const files = new Map<string, { data: Buffer; crc: number }>();
  const end = file.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  let at = file.readUInt32LE(end + 16);
  for (let i = file.readUInt16LE(end + 10); i > 0; i--) {
    expect(file.readUInt32LE(at)).toBe(0x02014b50);
    const [size, nameLength, offset] = [file.readUInt32LE(at + 24), file.readUInt16LE(at + 28), file.readUInt32LE(at + 42)];
    expect(file.readUInt32LE(offset)).toBe(0x04034b50);
    const start = offset + 30 + file.readUInt16LE(offset + 26);
    files.set(file.toString("utf8", at + 46, at + 46 + nameLength), { data: file.subarray(start, start + size), crc: file.readUInt32LE(at + 16) });
    at += 46 + nameLength;
  }
  return files;
}

describe("plugin package", () => {
  it("holds the plugin's files, without the type definitions", async () => {
    const files = unzip(readFileSync(await packPlugin(join(dir, "a.ccx"))));
    expect([...files.keys()]).toEqual(expect.arrayContaining(["manifest.json", "index.html", "main.js", "icons/icon.svg"]));
    expect([...files.keys()].filter((n) => n.endsWith(".ts"))).toEqual([]);
    for (const [name, { data, crc }] of files) {
      expect(data.equals(readFileSync(join(PLUGIN_DIR, name)))).toBe(true);
      // crc32 is missing in older Node.js 20 releases.
      if (crc32) expect(crc).toBe(crc32(data));
    }
  });

  it("has the same version as the server, and files for everything it names", () => {
    const manifest = JSON.parse(readFileSync(join(PLUGIN_DIR, "manifest.json"), "utf8"));
    expect(manifest.version).toBe(JSON.parse(readFileSync("package.json", "utf8")).version);
    for (const path of [manifest.main, manifest.icons[0].path, "main.js"]) expect(existsSync(join(PLUGIN_DIR, path))).toBe(true);
  });

  it("says so when Adobe's installer is missing or fails", async () => {
    const target = join(dir, "b.ccx");
    expect(await installPlugin(join(dir, "missing.exe"), target)).toContain("could not install it");
    // A file that cannot be run as a program.
    expect(await installPlugin(target, target)).toContain("did not accept it");
  });
});

describe("export presets", () => {
  it.each([
    ["<PresetName>($$$/AME/x/PresetName=High Quality 1080p HD)</PresetName>", "High Quality 1080p HD"],
    ["<PresetName>($$$/AME/x=Match (Rewrap))</PresetName>", "Match (Rewrap)"],
    ["<PresetName>Mine &amp; yours</PresetName>", "Mine & yours"],
    ["<PresetName></PresetName>", undefined],
  ])("reads the name from %s", (xml, name) => expect(presetName(xml)).toBe(name));

  it("finds them in subfolders", async () => {
    writeFileSync(join(dir, "x.epr"), "<PresetName>Web</PresetName>");
    expect(await readPresets(dir, "user")).toEqual([{ name: "Web", path: join(dir, "x.epr"), source: "user" }]);
    expect(await readPresets(join(dir, "none"), "user")).toEqual([]);
  });
});

describe("transcripts", () => {
  it("leaves unknown formats alone", () => {
    for (const text of ["not json", "null", "{}", '{"segments":[{"text":"x"}]}']) expect(readTranscript(text)).toBeUndefined();
  });
});
