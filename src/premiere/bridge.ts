import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const PROTOCOL = 1;
const POLL_MS = 50;
/** The plugin writes status.json every 2 seconds. */
const HEARTBEAT_MAX_AGE_S = 15;
const STALE_RESPONSE_MS = 3_600_000;

export class BridgeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface Response {
  ok: boolean;
  result?: unknown;
  error?: { code: string; message: string };
}

/** Talks to the Premiere Pro plugin through request and response files. */
export class Bridge {
  private cleaned = false;

  constructor(
    private readonly dir: string,
    private readonly timeoutMs: number,
  ) {}

  /** A new folder the plugin can write previews into. The caller removes it. */
  previewDir(): string {
    return join(this.dir, "previews", randomUUID());
  }

  async call<T>(command: string, params: object = {}, timeoutMs = this.timeoutMs): Promise<T> {
    await this.checkPlugin();
    await this.removeStaleResponses();

    const requests = join(this.dir, "requests");
    await mkdir(requests, { recursive: true });
    // The plugin runs requests in file name order.
    const id = `${String(Date.now()).padStart(15, "0")}-${randomUUID()}`;
    const requestPath = join(requests, `${id}.json`);
    const responsePath = join(this.dir, "responses", `${id}.json`);

    const expiresAt = Math.ceil((Date.now() + timeoutMs) / 1000);
    // Rename so the plugin never sees a half-written file.
    const temp = join(requests, `${id}.tmp`);
    await writeFile(temp, JSON.stringify({ command, params, expiresAt }), "utf8");
    await rename(temp, requestPath);

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const text = await readIfExists(responsePath);
      if (text !== undefined) {
        await rm(responsePath, { force: true });
        const response = JSON.parse(text) as Response;
        if (response.ok) return response.result as T;
        throw new BridgeError(response.error?.code ?? "PREMIERE_ERROR", response.error?.message ?? "Unknown error");
      }
      await sleep(POLL_MS);
    }

    // Removing the file succeeds only if the plugin never claimed it.
    const withdrawn = await rm(requestPath).then(
      () => true,
      () => false,
    );
    throw withdrawn
      ? new BridgeError("TIMEOUT", `Premiere Pro was busy for ${timeoutMs / 1000}s and did not start "${command}". Nothing was changed.`)
      : new BridgeError(
          "OUTCOME_UNKNOWN",
          `"${command}" started but did not finish within ${timeoutMs / 1000}s. A dialog may be open in Premiere Pro, waiting for the user. The change may still complete; check the sequence before trying again.`,
        );
  }

  /** A response that arrives after its call timed out is never read. */
  private async removeStaleResponses(): Promise<void> {
    if (this.cleaned) return;
    this.cleaned = true;
    const dir = join(this.dir, "responses");
    for (const name of await readdir(dir).catch(() => [])) {
      const path = join(dir, name);
      const info = await stat(path).catch(() => undefined);
      if (info && Date.now() - info.mtimeMs > STALE_RESPONSE_MS) await rm(path, { force: true }).catch(() => {});
    }
  }

  private async checkPlugin(): Promise<void> {
    // The heartbeat is rewritten in place, so a read can catch it empty; try again before giving up.
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0) await sleep(100);
      const text = await readIfExists(join(this.dir, "status.json"));
      let status: { protocol?: number; time?: number };
      try {
        status = JSON.parse(text ?? "") as typeof status;
      } catch {
        continue;
      }
      if (Date.now() / 1000 - (status.time ?? 0) > HEARTBEAT_MAX_AGE_S) break;
      if (status.protocol !== PROTOCOL) {
        throw new BridgeError("VERSION_MISMATCH", "The Premiere Pro plugin and this server are different versions. Run install-plugin again and restart Premiere Pro.");
      }
      return;
    }
    throw new BridgeError(
      "NOT_CONNECTED",
      "The Premiere Pro plugin is not responding. Start Premiere Pro and close any dialog in it. Then open Window > UXP Plugins > Premiere Pro MCP to see the plugin's status. If the menu has no such plugin, install it with install-plugin.",
    );
  }
}

async function readIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    // Windows reports EBUSY or EPERM while the plugin is still moving the file.
    if (code === "ENOENT" || code === "EBUSY" || code === "EPERM" || code === "EACCES") return undefined;
    throw error;
  }
}
