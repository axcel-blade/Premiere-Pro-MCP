/** @import { UxpFs } from "./types.js" */

const fs = /** @type {UxpFs} */ (/** @type {unknown} */ (require("fs")));
const os = require("os");

const windows = os.platform() === "win32";
const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** UXP's fs takes forward slashes on both systems. @param {string} path */
const forward = (path) => (windows ? path.replace(/\\/g, "/") : path);

/** Premiere's own API takes paths in the system's format. @param {string} path */
const native = (path) => (windows ? path.replace(/\//g, "\\") : path);

const bridgeDir = `${forward(os.homedir()).replace(/\/$/, "")}/.premiere-pro-mcp/bridge`;

/** @param {string} path */
async function size(path) {
  try {
    return (await fs.lstat(forward(path))).size;
  } catch {
    return undefined;
  }
}

/** @param {string} path */
async function list(path) {
  try {
    return await fs.readdir(forward(path));
  } catch {
    return [];
  }
}

/** Waits until a file exists and has stopped growing. @param {() => Promise<string | undefined>} find @param {number} ms */
async function waitForFile(find, ms) {
  const deadline = Date.now() + ms;
  let last = 0;
  while (Date.now() < deadline) {
    const path = await find();
    const now = (path && (await size(path))) || 0;
    if (path && now > 0 && now === last) return path;
    last = now;
    await sleep(100);
  }
  return undefined;
}

module.exports = { fs, sleep, bridgeDir, native, size, list, waitForFile };
