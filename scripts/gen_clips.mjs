#!/usr/bin/env node
// Animate each papercuts scene image into a clip with ByteDance Seedance 2.0 (image-to-video, via
// Runware). This REPLACES the old Google Flow / browser step — same look, but a plain API call that
// runs the same on every OS, pay-per-use, no subscription.
//
// Usage:
//   node gen_clips.mjs --frames frames.json --scenes scenes --out raw
//        [--model full|fast] [--duration 5] [--concurrency 3] [--force]
//        [--prompt "<override motion brief>"] [--no-build]
//
// Reads scene order from frames.json (frame ids f1, f2, …) and animates scenes/<id>.png -> raw/<id>.mp4.
// Each frame may carry its own "clipPrompt" in frames.json to override the motion brief for that scene.
// After all clips render, writes a ready-to-assemble build.json next to the project (unless --no-build).
//
// Needs RUNWARE_API_KEY. Get one at https://runware.ai (instant signup, pay-per-use).
import * as fs from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";

const RUNWARE_URL = "https://api.runware.ai/v1";
const MODELS = { fast: "bytedance:seedance@2.0-fast", full: "bytedance:seedance@2.0" };
const POLL_MS = 5000;
const POLL_TIMEOUT_MS = 20 * 60 * 1000;

// The proven locked-camera paper stop-motion brief (keeps layout + text; in-place motion only).
const DEFAULT_PROMPT =
  "Handmade paper-cutout STOP-MOTION animation of this exact collage. LOCKED static overhead camera — " +
  "absolutely NO zoom, NO push-in, NO pan; the framing stays fixed and identical to the input the whole " +
  "time. Stepped low-frame-rate stop-motion cadence (on twos, ~10-12fps handmade jitter). Only tiny " +
  "IN-PLACE motion: torn paper pieces and labels settle and wobble slightly, tape corners flutter, small " +
  "cut-out elements such as leaves, coins and icons ease and sway a touch, soft paper shadows shift, marker " +
  "scribbles shimmer as if freshly drawn. Keep the layout, composition, scale, colors, paper textures and " +
  "ALL text 100% identical and razor sharp — do not move or rescale anything, do not change, re-spell, " +
  "warp, or add any text. Flat scanned-collage look on off-white paper.";

function arg(name, def) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : def;
}
const has = (name) => process.argv.includes("--" + name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function dataUri(file) {
  const ext = path.extname(file).toLowerCase().replace(".", "") || "png";
  const mime = ext === "jpg" ? "jpeg" : ext;
  return `data:image/${mime};base64,${fs.readFileSync(file).toString("base64")}`;
}

async function runwarePost(body, apiKey) {
  const resp = await fetch(RUNWARE_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await resp.text();
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Runware non-JSON ${resp.status}: ${text.slice(0, 200)}`); }
  return json;
}

async function animate(frameFile, outFile, { prompt, model, duration, apiKey }) {
  const taskUUID = randomUUID();
  const task = {
    taskType: "videoInference",
    taskUUID,
    model: MODELS[model] || model,
    positivePrompt: prompt,
    deliveryMethod: "async",
    outputType: "URL",
    outputFormat: "MP4",
    outputQuality: 95,
    includeCost: true,
    numberResults: 1,
    settings: { audio: false },
    inputs: { frameImages: [{ image: dataUri(frameFile), frame: "first" }] },
    duration,
  };
  const submit = await runwarePost([task], apiKey);
  const firstErr = (submit.errors || [])[0];
  let item = (submit.data || []).find((d) => d.taskUUID === taskUUID);
  if (firstErr && !item) throw new Error(`submit failed: ${JSON.stringify(firstErr)}`);

  // poll until a videoURL appears
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (!(item && item.videoURL) && Date.now() < deadline) {
    await sleep(POLL_MS);
    const resp = await runwarePost([{ taskType: "getResponse", taskUUID }], apiKey);
    item = (resp.data || []).find((d) => d.taskUUID === taskUUID) || item;
    const e = (resp.errors || [])[0];
    if (e && !["taskNotFound", "taskInProgress", "taskQueued"].includes(e.code)) {
      throw new Error(`task error: ${JSON.stringify(e)}`);
    }
  }
  if (!(item && item.videoURL)) throw new Error("timed out waiting for Runware video");

  // download
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const vid = await fetch(item.videoURL);
  if (!vid.ok) throw new Error(`download failed ${vid.status}`);
  fs.writeFileSync(outFile, Buffer.from(await vid.arrayBuffer()));
  return { cost: item.cost, url: item.videoURL };
}

// ---- main ----
const framesPath = arg("frames");
if (!framesPath) { console.error("ERROR: --frames frames.json is required"); process.exit(1); }
const spec = JSON.parse(fs.readFileSync(framesPath, "utf8"));
const projectDir = path.dirname(path.resolve(framesPath));
const scenesDir = path.resolve(arg("scenes", path.join(projectDir, "scenes")));
const outDir = path.resolve(arg("out", path.join(projectDir, "raw")));
const model = arg("model", "full");
const duration = Math.max(4, Math.min(15, parseInt(arg("duration", "5"), 10)));
const concurrency = parseInt(arg("concurrency", "3"), 10);
const force = has("force");
const cliPrompt = arg("prompt");

const apiKey = process.env.RUNWARE_API_KEY;
if (!apiKey) { console.error("ERROR: RUNWARE_API_KEY not set. Get one at https://runware.ai"); process.exit(1); }

const jobs = spec.frames.map((f) => ({
  id: f.id,
  frameFile: path.join(scenesDir, `${f.id}.png`),
  outFile: path.join(outDir, `${f.id}.mp4`),
  prompt: cliPrompt || f.clipPrompt || DEFAULT_PROMPT,
}));

console.log(`Animating ${jobs.length} scenes with Seedance (${MODELS[model] || model}, ${duration}s, x${concurrency})…`);
let total = 0;
async function run(job) {
  if (!force && fs.existsSync(job.outFile)) return `skip ${job.id} (exists)`;
  if (!fs.existsSync(job.frameFile)) return `FAIL ${job.id}: scene image not found (${job.frameFile})`;
  try {
    const { cost } = await animate(job.frameFile, job.outFile, { prompt: job.prompt, model, duration, apiKey });
    if (cost) total += cost;
    return `ok   ${job.id}${cost ? ` ($${cost.toFixed(3)})` : ""}`;
  } catch (e) {
    return `FAIL ${job.id}: ${e.message}`;
  }
}
for (let i = 0; i < jobs.length; i += concurrency) {
  const res = await Promise.all(jobs.slice(i, i + concurrency).map(run));
  res.forEach((r) => console.log(" ", r));
}
console.log(`done -> ${outDir}${total ? `   (~$${total.toFixed(2)} total)` : ""}`);

// write a ready-to-assemble build.json (paths relative to the project dir; assemble resolves them)
if (!has("no-build")) {
  const slug = spec.slug || "papercuts";
  const build = {
    clips: jobs.map((j) => path.relative(projectDir, j.outFile).replace(/\\/g, "/")),
    trims: jobs.map(() => 0),
    out: `output/${slug}.mp4`,
    paper: "0xEBE7DF",
    intro: 0.4, outro: 1.6, fade: 0.4,
    music: "audio/theme.mp3", musicVol: 0.9,
    foley: "audio/foley.mp3", foleyVol: 0.14,
    fadeInAudio: 0.6, fadeOutAudio: 1.2, fps: 24, crf: 18,
  };
  const buildPath = path.join(projectDir, "build.json");
  fs.writeFileSync(buildPath, JSON.stringify(build, null, 2) + "\n");
  console.log(`wrote ${buildPath}  (add audio with gen_audio.mjs, then: node scripts/assemble.mjs --manifest ${buildPath})`);
}
