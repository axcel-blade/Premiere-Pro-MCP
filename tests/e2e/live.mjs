#!/usr/bin/env node
/**
 * Checks the built server against the running Premiere Pro. It only reads, so it is safe on a real project.
 *   pnpm build && pnpm test:e2e
 */
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ROOT = resolve(import.meta.dirname, "../..");
const client = new Client({ name: "live", version: "1" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve(ROOT, "dist/index.js")], cwd: ROOT }));

let failed = 0;
async function check(name, args = {}) {
  const started = Date.now();
  const result = await client.callTool({ name, arguments: args });
  const text = result.content[0]?.text ?? "";
  if (result.isError) failed++;
  console.log(`${result.isError ? "FAIL" : "ok  "} ${name} (${Date.now() - started} ms)${result.isError ? `: ${text}` : ""}`);
  return result.isError ? undefined : JSON.parse(text);
}

const status = await check("premiere_status");
if (status) {
  console.log(`     ${JSON.stringify(status)}`);
  await check("list_export_presets", { limit: 5 });
  for (const kind of ["video", "audio", "transition"]) await check("list_effects", { kind, limit: 5 });
  if (status.project) {
    const item = (await check("list_project_items", { type: "clip", limit: 1 }))?.items[0];
    if (item) await check("get_project_item", { id: item.id });
    await check("list_sequences");
  }
  if (status.sequence) {
    await check("get_selection");
    await check("list_markers");
    const clip = (await check("get_sequence", { limit: 5 }))?.clips[0];
    if (clip) await check("get_clip", { clip: clip.id });
    await check("get_frames", { size: 256 });
  } else {
    console.log("     No sequence is open, so the timeline checks were skipped.");
  }
}
await client.close();
process.exitCode = failed ? 1 : 0;
