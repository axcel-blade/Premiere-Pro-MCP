#!/usr/bin/env node
/**
 * Checks that an installed copy starts and lists its tools. Premiere Pro is not needed.
 *   node <install>/scripts/smoke-install.mjs
 */
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ROOT = resolve(import.meta.dirname, "..");
const client = new Client({ name: "smoke", version: "1" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve(ROOT, "dist/index.js")], cwd: ROOT }));
const info = client.getServerVersion();
const { tools } = await client.listTools();
const status = await client.callTool({ name: "premiere_status", arguments: {} });
await client.close();

const text = status.content[0].text;
console.log(`${info.name} ${info.version}: ${tools.length} tools. premiere_status: ${text}`);
if (tools.length === 0 || (status.isError && !text.startsWith("NOT_CONNECTED"))) process.exit(1);
