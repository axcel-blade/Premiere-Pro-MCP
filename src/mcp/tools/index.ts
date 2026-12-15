import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Config } from "../../config/index.js";
import type { Bridge } from "../../premiere/bridge.js";
import { effectTools } from "./effects.js";
import { outputTools } from "./output.js";
import { projectTools } from "./project.js";
import { toolDefiner } from "./registry.js";
import { sequenceTools } from "./sequence.js";
import { timelineTools } from "./timeline.js";

export function registerTools(server: McpServer, bridge: Bridge, config: Config): void {
  const context = { tool: toolDefiner(server), bridge, config };
  projectTools(context);
  sequenceTools(context);
  timelineTools(context);
  effectTools(context);
  outputTools(context);
}
