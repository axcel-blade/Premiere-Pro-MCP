const { fail, CommandError } = require("./common.js");

/** @typedef {{ label: string, state: "running" | "done" | "failed", started: number, result?: unknown, error?: string }} Job */

/** @type {Map<string, Job>} */
const jobs = new Map();
let next = 1;

/**
 * Waits for work to finish, or returns a job id if it takes too long.
 * @param {string} label
 * @param {number} waitSeconds
 * @param {() => Promise<object>} work
 */
async function runJob(label, waitSeconds, work) {
  /** @type {Job} */
  const job = { label, state: "running", started: Date.now() };
  /** @type {unknown} */
  let failure;
  const finished = work().then(
    (result) => void Object.assign(job, { state: "done", result }),
    (e) => {
      failure = e;
      const code = e instanceof CommandError ? `${e.code}: ` : "";
      Object.assign(job, { state: "failed", error: code + (e instanceof Error ? e.message : e) });
    },
  );
  await Promise.race([finished, new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000))]);
  if (failure) throw failure;
  if (job.state === "done") return job.result;
  const jobId = `${Date.now()}-${next++}`;
  jobs.set(jobId, job);
  return { jobId, state: "running", label };
}

/** @param {{ jobId: string }} params */
function job_status({ jobId }) {
  const job = jobs.get(jobId) || fail("NOT_FOUND", "No such job. Jobs are forgotten when the plugin restarts.");
  const { started, ...rest } = job;
  return { jobId, ...rest, seconds: Math.round((Date.now() - started) / 1000) };
}

module.exports = { runJob, job_status };
