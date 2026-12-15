import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { PROJECT_ROOT } from "../config/index.js";
import { zip } from "../utils/zip.js";

export const PLUGIN_DIR = join(PROJECT_ROOT, "premiere-scripts", "plugin");
/** Adobe's packages end in "_premierepro.ccx". */
const PACKAGE = join(PROJECT_ROOT, "dist", "premiere-pro-mcp_premierepro.ccx");

/** Packs the plugin as a .ccx file, which is a ZIP archive. */
export async function packPlugin(target = PACKAGE): Promise<string> {
  const names = (await readdir(PLUGIN_DIR, { recursive: true })).map((n) => n.replaceAll("\\", "/")).sort();
  const files = [];
  for (const name of names) {
    // The type definitions are only for development.
    if (/\.(json|html|js|svg)$/.test(name)) files.push({ name, data: await readFile(join(PLUGIN_DIR, name)) });
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, zip(files));
  return target;
}

/** Adobe's command line installer, which comes with the Creative Cloud app. */
export function adobeInstaller(): string {
  return process.platform === "win32"
    ? join(process.env.CommonProgramFiles ?? "C:\\Program Files\\Common Files", "Adobe", "Adobe Desktop Common", "RemoteComponents", "UPI", "UnifiedPluginInstallerAgent", "UnifiedPluginInstallerAgent.exe")
    : "/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/MacOS/UnifiedPluginInstallerAgent";
}

/** Packs the plugin and installs it if Adobe's installer is there. Returns a message for the user. */
export async function installPlugin(installer = adobeInstaller(), target?: string): Promise<string> {
  const path = await packPlugin(target);
  const open = "Restart Premiere Pro, then open Window > UXP Plugins > Premiere Pro MCP.";
  if (!existsSync(installer)) {
    return `Packed the plugin, but could not install it: the Creative Cloud app was not found.\nInstall the app and open this file, or load the plugin with Adobe's UXP Developer Tool:\n${path}`;
  }
  try {
    const { stdout } = await promisify(execFile)(installer, [process.platform === "win32" ? "/install" : "--install", path]);
    // Adobe's installer can print an error and still exit with 0.
    if (/fail|error/i.test(stdout)) throw new Error(stdout.trim());
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return `Packed the plugin, but Adobe's installer did not accept it: ${reason}\nOpen this file to install it with the Creative Cloud app:\n${path}`;
  }
  return `Installed the plugin.\n${open}`;
}
