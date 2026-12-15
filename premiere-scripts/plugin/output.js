const { ppro, fail, getProject, getSequence, frameRate, time, seconds } = require("./common.js");
const { native, list, size, waitForFile } = require("./files.js");
const { runJob, job_status } = require("./jobs.js");

const FILE_TIMEOUT_MS = 10_000;
const AAF_TIMEOUT_MS = 50_000;

/** @param {{ times?: number[], size: number, folder: string }} params `folder` exists and is empty */
async function get_frames({ times, size: longEdge, folder }) {
  const sequence = await getSequence(await getProject());
  const rate = await frameRate(sequence);
  const frame = await sequence.getFrameSize();
  const scale = Math.min(1, longEdge / Math.max(frame.width, frame.height));
  const width = Math.round(frame.width * scale);
  const height = Math.round(frame.height * scale);
  const at = times ? times.map((t) => time(t, rate)) : [await sequence.getPlayerPosition()];
  const frames = [];
  for (const [i, t] of at.entries()) {
    const name = `frame-${i}`;
    // JPEG, because a PNG is transparent where the sequence is empty, which looks white instead of black.
    await ppro.Exporter.exportSequenceFrame(sequence, t, `${name}.jpg`, native(folder), width, height);
    // The file may appear after the call returns, and Premiere may change the extension.
    const path = await waitForFile(async () => {
      const file = (await list(folder)).find((f) => f.startsWith(`${name}.`));
      return file && `${folder}/${file}`;
    }, FILE_TIMEOUT_MS);
    frames.push({ at: seconds(t), ...(path ? { path } : { error: "Premiere Pro did not write the frame" }) });
  }
  return { sequence: sequence.name, width, height, frames };
}

/** @param {{ path: string, presetPath: string, range: "entire" | "in_out", mode: "premiere" | "media_encoder", waitSeconds: number }} params */
async function export_sequence({ path, presetPath, range, mode, waitSeconds }) {
  const sequence = await getSequence(await getProject());
  const encoder = ppro.EncoderManager.getManager();
  const queue = mode === "media_encoder";
  if (queue && !encoder.isAMEInstalled) fail("NOT_AVAILABLE", 'Adobe Media Encoder is not installed. Use mode "premiere".');
  const type = queue ? ppro.Constants.ExportType.QUEUE_TO_AME : ppro.Constants.ExportType.IMMEDIATELY;
  return runJob(`Export ${sequence.name}`, waitSeconds, async () => {
    const accepted = await encoder.exportSequence(sequence, type, native(path), native(presetPath), range === "entire");
    if (accepted === false) fail("EXPORT_FAILED", "Premiere Pro did not accept the export. Check the preset and the output folder.");
    if (queue) return { queued: true, path };
    const bytes = await size(path);
    if (bytes) return { exported: true, path, bytes };
    return {
      exported: "unconfirmed",
      path,
      note: "Premiere Pro accepted the export, but there is no file at this path yet. It may still be rendering, or the preset may use another extension.",
    };
  });
}

/** @param {{ path: string, format: "fcpxml" | "otio" | "aaf" }} params */
async function export_timeline({ path, format }) {
  const sequence = await getSequence(await getProject());
  const target = native(path);
  const { ProjectConverter } = ppro;
  let done;
  if (format === "aaf") {
    // Premiere may show an export log, and the call returns only when the user closes it. The file is ready before that.
    const call = ProjectConverter.exportAAF(sequence, target);
    done = await Promise.race([call, waitForFile(async () => path, AAF_TIMEOUT_MS).then((file) => !!file)]);
  }
  else if (format === "otio") done = await ProjectConverter.exportAsOpenTimelineIO(sequence, target, true);
  else done = await ProjectConverter.exportAsFinalCutProXML(sequence, target, true);
  if (done === false || !(await waitForFile(async () => path, FILE_TIMEOUT_MS))) fail("EXPORT_FAILED", "Premiere Pro did not write the file");
  return {
    path,
    bytes: await size(path),
    ...(format === "aaf" && { note: "Premiere Pro may show an export log. The user should close it." }),
  };
}

module.exports = { commands: { get_frames, export_sequence, export_timeline, job_status } };
