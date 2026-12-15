/** Runs requests from the MCP server. The file protocol is described in docs/ARCHITECTURE.md. */
const uxp = require("uxp");
const { CommandError, fail } = require("./common.js");
const { fs, sleep, bridgeDir, list } = require("./files.js");
const { commands } = require("./commands.js");

const PROTOCOL = 1;
const POLL_MS = 100;
const HEARTBEAT_MS = 2000;
const utf8 = /** @type {const} */ ({ encoding: "utf-8" });

const requests = `${bridgeDir}/requests`;
const responses = `${bridgeDir}/responses`;

/** Only commands listed in commands.js can run. @param {string} text */
async function run(text) {
  const { command, params, expiresAt } = JSON.parse(text);
  if (expiresAt < Date.now() / 1000) fail("EXPIRED", "The request waited too long and was not run");
  const handler = Object.prototype.hasOwnProperty.call(commands, command) ? commands[command] : undefined;
  if (!handler) return fail("UNKNOWN_COMMAND", `The plugin has no command "${command}"`);
  return handler(params);
}

/** @param {string} name */
async function handle(name) {
  const path = `${requests}/${name}`;
  let text;
  try {
    text = await fs.readFile(path, utf8);
    // Deleting the request claims it. This fails if the server has already withdrawn it.
    await fs.unlink(path);
  } catch {
    return;
  }
  let response;
  try {
    response = { ok: true, result: await run(text) };
  } catch (e) {
    const code = e instanceof CommandError ? e.code : "PREMIERE_ERROR";
    response = { ok: false, error: { code, message: e instanceof Error ? e.message : String(e) } };
  }
  const target = `${responses}/${name}`;
  // Rename so the server never reads a half-written file.
  await fs.writeFile(`${target}.tmp`, JSON.stringify(response), utf8);
  await fs.rename(`${target}.tmp`, target);
}

/**
 * @param {{ onState: (text: string) => void, onCommand: (text: string) => void }} ui
 * @returns {() => void} stops the bridge
 */
function startBridge(ui) {
  let running = true;

  const heartbeat = async () => {
    while (running) {
      try {
        const status = { protocol: PROTOCOL, time: Math.floor(Date.now() / 1000), version: uxp.versions.plugin };
        await fs.writeFile(`${bridgeDir}/status.json`, JSON.stringify(status), utf8);
      } catch (e) {
        ui.onState(`Cannot write to ${bridgeDir}: ${e instanceof Error ? e.message : e}`);
      }
      await sleep(HEARTBEAT_MS);
    }
  };

  const loop = async () => {
    for (const dir of [requests, responses]) {
      // The folder may exist already. If it could not be created, the heartbeat reports it.
      await fs.mkdir(dir, { recursive: true }).catch(() => {});
    }
    ui.onState("Ready");
    heartbeat();
    while (running) {
      for (const name of (await list(requests)).filter((n) => n.endsWith(".json")).sort()) {
        ui.onState("Working...");
        try {
          await handle(name);
          ui.onCommand(`Last request: ${new Date().toLocaleTimeString()}`);
        } catch (e) {
          ui.onCommand(`Could not answer: ${e instanceof Error ? e.message : e}`);
        }
        ui.onState("Ready");
      }
      await sleep(POLL_MS);
    }
  };

  loop();
  return () => {
    running = false;
  };
}

module.exports = { startBridge };
