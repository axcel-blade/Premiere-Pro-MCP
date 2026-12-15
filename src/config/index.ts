import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Reads the project's .env file. Variables that are already set win. */
export function loadDotEnv(file = join(PROJECT_ROOT, ".env")): void {
  if (existsSync(file)) process.loadEnvFile(file);
}

export interface Config {
  /** Folder shared with the plugin. The plugin always uses the default; only tests change it. */
  bridgeDir: string;
  timeoutMs: number;
  /** Empty means no restriction. */
  allowedPaths: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const timeoutMs = Number(env.PREMIERE_PRO_MCP_TIMEOUT_MS || 60_000);
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000) {
    throw new Error("PREMIERE_PRO_MCP_TIMEOUT_MS must be a number of at least 1000");
  }
  return {
    bridgeDir: join(homedir(), ".premiere-pro-mcp", "bridge"),
    timeoutMs,
    allowedPaths: (env.PREMIERE_PRO_MCP_ALLOWED_PATHS ?? "")
      .split(delimiter)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => resolve(p)),
  };
}
