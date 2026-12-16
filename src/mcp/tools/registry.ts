import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { z, ZodRawShape } from "zod";
import type { Config } from "../../config/index.js";
import { BridgeError, type Bridge } from "../../premiere/bridge.js";

/** Return before common MCP client timeouts; longer work continues as a job. */
export const JOB_WAIT_S = 25;

export const READ: ToolAnnotations = { readOnlyHint: true };
export const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false };
export const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true };

export const json = (value: unknown): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

type DefineTool = <S extends ZodRawShape>(
  name: string,
  description: string,
  annotations: ToolAnnotations,
  shape: S,
  run: (input: z.infer<z.ZodObject<S>>) => Promise<CallToolResult>,
) => void;

export interface ToolContext {
  tool: DefineTool;
  bridge: Bridge;
  config: Config;
}

export function toolDefiner(server: McpServer): DefineTool {
  return (name, description, annotations, shape, run) => {
    const handler = async (input: unknown): Promise<CallToolResult> => {
      try {
        return await run(input as Parameters<typeof run>[0]);
      } catch (error) {
        const code = error instanceof BridgeError ? error.code : "INVALID_INPUT";
        return { isError: true, content: [{ type: "text", text: `${code}: ${error instanceof Error ? error.message : String(error)}` }] };
      }
    };
    server.registerTool(name, { description, inputSchema: shape as ZodRawShape, annotations }, handler);
  };
}
