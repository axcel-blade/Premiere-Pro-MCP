import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bridge } from "../../src/premiere/bridge.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ppmcp-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("bridge failures", () => {
  const heartbeat = (protocol: number, time: number) => writeFileSync(join(dir, "status.json"), JSON.stringify({ protocol, time }));
  const now = () => Date.now() / 1000;

  it("withdraws a request that was never picked up", async () => {
    heartbeat(1, now());
    await expect(new Bridge(dir, 200).call("status")).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(readdirSync(join(dir, "requests"))).toEqual([]);
  });

  it("removes old unread responses only", async () => {
    heartbeat(1, now());
    const responses = join(dir, "responses");
    mkdirSync(responses);
    for (const name of ["old.json", "new.json"]) writeFileSync(join(responses, name), "{}");
    utimesSync(join(responses, "old.json"), now() - 7200, now() - 7200);
    await expect(new Bridge(dir, 100).call("status")).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(readdirSync(responses)).toEqual(["new.json"]);
  });

  it("says the outcome is unknown once the plugin took the request", async () => {
    heartbeat(1, now());
    const pending = expect(new Bridge(dir, 500).call("status")).rejects.toMatchObject({ code: "OUTCOME_UNKNOWN" });
    await new Promise((r) => setTimeout(r, 200));
    for (const file of readdirSync(join(dir, "requests"))) rmSync(join(dir, "requests", file));
    await pending;
  });

  it("detects a stale heartbeat and a version mismatch", async () => {
    heartbeat(1, 0);
    await expect(new Bridge(dir, 200).call("status")).rejects.toMatchObject({ code: "NOT_CONNECTED" });
    heartbeat(99, now());
    await expect(new Bridge(dir, 200).call("status")).rejects.toMatchObject({ code: "VERSION_MISMATCH" });
  });
});
