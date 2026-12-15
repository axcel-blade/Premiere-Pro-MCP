import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { vi } from "vitest";
import { loadConfig, type Config } from "../../src/config/index.js";
import { PLUGIN_DIR } from "../../src/premiere/install.js";
import { createServer } from "../../src/server.js";
import { app, faults, FakeProject, Item, ppro } from "./fake-premiere.js";

/** Loads one of the plugin's own source files, with the modules from UXP and Premiere replaced. */
export function loadPlugin(home: string, file: string): unknown {
  const modules: Record<string, unknown> = {
    premierepro: ppro,
    uxp: { host: { version: "27.0.1" }, versions: { plugin: "test" } },
    os: { homedir: () => home, platform: () => process.platform },
    fs,
  };
  const load = (name: string): unknown => {
    if (!(name in modules)) {
      const module = { exports: {} as unknown };
      new Function("require", "module", readFileSync(join(PLUGIN_DIR, name), "utf8"))(load, module);
      modules[name] = module.exports;
    }
    return modules[name];
  };
  return load(file);
}

export interface Harness {
  home: string;
  project: FakeProject;
  interview: Item;
  broll: Item;
  /** Calls a tool and returns its JSON. Throws the tool's error text. */
  call: (name: string, args?: object) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  client: Client;
  close: () => Promise<void>;
}

/** MCP client, real server, real plugin and a fake Premiere Pro with two clips in the project. */
export async function start(env: NodeJS.ProcessEnv = {}): Promise<Harness> {
  const home = mkdtempSync(join(tmpdir(), "ppmcp-"));
  Object.assign(faults, { rejectNext: false, frameDelay: 0, exportResult: undefined, importDelay: 0 });
  const project = (app.project = new FakeProject(join(home, "Film.prproj")));
  app.exports = [];
  const interview = project.root.add(new Item("interview.mp4", 1, join(home, "interview.mp4")));
  const broll = project.root.add(new Item("broll.mp4", 1, join(home, "broll.mp4")));

  const { startBridge } = loadPlugin(home, "./bridge.js") as { startBridge: (ui: object) => () => void };
  const stop = startBridge({ onState: () => {}, onCommand: () => {} });
  // A slow computer can take longer to start the plugin than the server waits for it.
  await vi.waitFor(() => JSON.parse(readFileSync(join(home, ".premiere-pro-mcp", "bridge", "status.json"), "utf8")), { timeout: 5000, interval: 20 });

  const config: Config = { ...loadConfig(env), bridgeDir: join(home, ".premiere-pro-mcp", "bridge"), timeoutMs: 10_000 };
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([createServer(config).connect(a), client.connect(b)]);

  return {
    home, project, interview, broll, client,
    call: async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
      const [first] = result.content as { type: string; text: string }[];
      if (result.isError) throw new Error(first!.text);
      return JSON.parse(first!.text);
    },
    close: async () => {
      stop();
      await client.close();
      // Let the plugin's loops finish before their folder goes away.
      await new Promise((resolve) => setTimeout(resolve, 250));
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}
