#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig, loadDotEnv } from "./config/index.js";
import { installPlugin, packPlugin } from "./premiere/install.js";
import { createServer, version } from "./server.js";

// stdout carries the MCP protocol, so messages go to stderr.
async function main(): Promise<void> {
  const command = process.argv[2];
  if (command === "--version") {
    process.stdout.write(`premiere-pro-mcp ${version}\n`);
    return;
  }
  if (command === "pack-plugin") {
    console.error(`Packed the plugin: ${await packPlugin()}`);
    return;
  }
  if (command === "install-plugin") {
    console.error(await installPlugin());
    return;
  }
  if (command) throw new Error(`Unknown command "${command}". Run without arguments to start the server, or use install-plugin or pack-plugin.`);
  loadDotEnv();
  await createServer(loadConfig()).connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
