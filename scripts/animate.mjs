#!/usr/bin/env node
// Animate each frame into a short paper stop-motion clip, image-to-video, through an API.
//
//   node animate.mjs price  --project project.json                 what it will cost, nothing is sent
//   node animate.mjs run    --project project.json --yes [--wait]  submit (stops after the price without --yes)
//   node animate.mjs status --project project.json                 wait for open jobs and download them
//
// Options: --resolution 480p|1080p
//          --provider auto|fal|pika     --only s2,s3     --redo s3 (submit that scene again)
// Defaults come from project.json "animation": { "model": "kling-4.5", "resolution": "480p", "route": "auto" }.
// Model: Kling 4.5. Draft first at 480p (cheap), then re-run the same project at 1080p for the final.
//
// Providers (CLI first, API as the fallback):
//   fal   genmedia CLI (`genmedia setup`) or FAL_KEY
//   pika  PIKA_API_KEY (Pika has no CLI)
// Clip length follows the narration: each scene's on-screen time from build/timing.json, rounded up.
// A scene already in build/clips/jobs.json is never submitted twice; `status` collects it.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs, die, loadProject, P, call, download, genmediaCli, genmediaHasKey, runCli, dur } from "./lib.mjs";

const A = parseArgs();
const cmd = A._[0] || "price";
const proj = loadProject(A.project);
const cfg = { model: "kling-4.5", resolution: "480p", route: "auto", ...(proj.animation || {}) };
const modelKey = A.model || cfg.model;
const res = A.resolution || cfg.resolution;

// List prices in US dollars, checked 29.12.2026. Always confirm with `price` before a big run.
const MODELS = {
  "kling-4.5": {
    label: "Kling 4.5 Preview", res: ["480p", "1080p"], dur: [3, 45],
    fal: "kling/v4.5-preview/image-to-video", pika: "kling/kling-4.5-preview/image-to-video",
    perSec: { fal: { "480p": 0.066, "1080p": 0.246 }, pika: { "480p": 0.066, "1080p": 0.246 } },
  },
};
const M = MODELS[modelKey];
if (!M) die(`unknown model "${modelKey}". Choose: ${Object.keys(MODELS).join(", ")}`);
if (!M.res.includes(res)) die(`${M.label} does not do ${res}. Choose: ${M.res.join(", ")}`);

// ---------- which provider ----------
const gm = genmediaCli();
const conn = {
  fal: gm && (genmediaHasKey() || process.env.FAL_KEY) ? "cli" : process.env.FAL_KEY ? "api" : null,
  pika: process.env.PIKA_API_KEY ? "api" : null,
};
let provider = A.provider || cfg.route;
if (provider === "auto") {
  const ok = ["fal", "pika"].filter((p) => conn[p]);
  if (!ok.length) die("No animation provider is connected.\n  fal:  install the genmedia CLI and run `genmedia setup`, or set FAL_KEY\n  pika: set PIKA_API_KEY (https://dev.pika.art)");
  provider = ok.sort((a, b) => M.perSec[a][res] - M.perSec[b][res])[0];
}
if (!conn[provider]) die(`${provider} is not connected. Run: node scripts/doctor.mjs`);

// ---------- scenes and lengths ----------
const timingFile = P(proj, "timing.json");
const timing = fs.existsSync(timingFile) ? JSON.parse(fs.readFileSync(timingFile, "utf8")) : null;
if (!timing) console.log("note: no build/timing.json yet (run voice.mjs first); using 6 s per scene");
const only = A.only ? String(A.only).split(",") : null;
const scenes = proj.scenes.filter((s) => !only || only.includes(s.id)).map((s) => {
  const len = timing?.scenes.find((t) => t.id === s.id)?.length || 6;
  const d = Math.min(M.dur[1], Math.max(M.dur[0], Math.ceil(len + 0.6)));
  return { ...s, secs: d, frame: path.join(P(proj, "frames"), `${s.id}.png`) };
});
const price = (s) => M.perSec[provider][res] * s.secs;
const total = scenes.reduce((n, s) => n + price(s), 0);

const clipsDir = P(proj, "clips");
const jobsFile = path.join(clipsDir, "jobs.json");
const jobs = fs.existsSync(jobsFile) ? JSON.parse(fs.readFileSync(jobsFile, "utf8")) : {};
const save = () => { fs.mkdirSync(clipsDir, { recursive: true }); fs.writeFileSync(jobsFile, JSON.stringify(jobs, null, 2)); };
const jobKey = (s) => `${s.id}@${modelKey}-${res}`;

// Kling reads the first sentence hardest: lead with ONE physical action (subject + action + direction),
// then the look, then the limits. "Keep everything unchanged" kills motion, so only the style is locked.
function stopMotionPrompt(s) {
  const action = (s.motion || "the main paper cut-out slides in from the left and settles in the centre").trim().replace(/\.$/, "");
  return [
    `${action[0].toUpperCase()}${action.slice(1)}.`,
    "The movement is big and easy to see from the first second to the last: real paper cut-outs slide, hop, unfold, blow away or get torn, nudged a little between frames as if by an unseen animator.",
    "Handmade paper-craft stop-motion animated on twos, low frame rate, slightly jerky stepped moves, each piece casting a soft paper shadow; the other scraps twitch a little from frame to frame.",
    "Keep the same paper collage style, colours and cut-out pieces as the image. Overhead camera, locked off.",
    "Every piece keeps its shape and colour while it moves (a coin stays a coin). No morphing or melting, no 3D render look, no smooth CGI motion, no new text. No hands, fingers or people ever enter the frame.",
  ].join(" ");
}

// A strip of 7 frames across the clip, to check at a glance that the named action really happens.
// (A whole-frame motion number can't tell: small paper pieces moving on a still collage score like a still.)
function motionStrip(file) {
  const out = file.replace(/\.mp4$/, "_motion.jpg");
  const n = Math.max(1, Math.round((dur(file) * 24) / 7));
  spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-vf", `select='not(mod(n\\,${n}))',scale=320:-1,tile=7x1`, "-frames:v", "1", out]);
  return fs.existsSync(out) ? out : null;
}

function table() {
  console.log(`\n${M.label} ${res} via ${provider} (${conn[provider]})  ~$${M.perSec[provider][res].toFixed(3)}/s`);
  for (const s of scenes) console.log(`  ${s.id}  ${String(s.secs).padStart(2)} s  ~$${price(s).toFixed(2)}${jobs[jobKey(s)] ? `   [already ${jobs[jobKey(s)].state}]` : ""}`);
  console.log(`  total ~$${total.toFixed(2)} (list price; your account may differ)\n`);
}

// ---------- upload / submit / poll ----------
const falH = () => ({ Authorization: `Key ${process.env.FAL_KEY}`, "Content-Type": "application/json" });
const pikaH = (x = {}) => ({ "X-API-Key": process.env.PIKA_API_KEY, "Content-Type": "application/json", ...x });
async function upload(f) {
  const bytes = fs.readFileSync(f), ct = "image/png";
  if (provider === "fal" && conn.fal === "cli") {
    const r = runCli(gm, ["upload", f, "--json"], { timeout: 180000 });
    const m = (r.out.match(/https:\/\/[^"\s]+/) || [])[0];
    if (r.code !== 0 || !m) throw new Error(`genmedia upload failed: ${(r.err || r.out).slice(0, 300)}`);
    return m;
  }
  if (provider === "fal") {
    const j = await call("https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3", { method: "POST", headers: falH(), body: JSON.stringify({ content_type: ct, file_name: path.basename(f) }) });
    const r = await fetch(j.upload_url, { method: "PUT", headers: { "Content-Type": ct }, body: bytes });
    if (!r.ok) throw new Error(`fal upload failed (${r.status})`);
    return j.file_url;
  }
  const j = await call("https://api.dev.pika.art/v1/media/uploads", { method: "POST", headers: pikaH(), body: JSON.stringify({ content_type: ct, size_bytes: bytes.length }) });
  const r = await fetch(j.upload_url, { method: j.method || "PUT", headers: j.headers || { "Content-Type": ct }, body: bytes });
  if (!r.ok) throw new Error(`Pika upload failed (${r.status})`);
  return j.url;
}
function body(s, url) {
  const prompt = stopMotionPrompt(s);
  return provider === "fal" ? { prompt, start_image_url: url, duration: s.secs, resolution: res } : { prompt, image_url: url, duration: s.secs, resolution: res };
}
async function submit(s) {
  if (!fs.existsSync(s.frame)) throw new Error(`frame missing: ${s.frame} (run gen_frames.mjs)`);
  const url = await upload(s.frame);
  const b = body(s, url);
  const endpoint = M[provider];
  if (provider === "fal" && conn.fal === "cli") {
    const args = ["run", endpoint, "--async", "--json"];
    for (const [k, v] of Object.entries(b)) args.push(`--${k}`, String(v));
    const r = runCli(gm, args, { timeout: 180000 });
    const id = (r.out.match(/"request_id"\s*:\s*"([^"]+)"/) || [])[1];
    if (r.code !== 0 || !id) throw new Error((r.err || r.out).slice(0, 400));
    return { route: "fal-cli", endpoint, request_id: id };
  }
  if (provider === "fal") {
    const j = await call(`https://queue.fal.run/${endpoint}`, { method: "POST", headers: falH(), body: JSON.stringify(b) });
    return { route: "fal-api", endpoint, request_id: j.request_id, status_url: j.status_url, response_url: j.response_url };
  }
  const idem = crypto.createHash("sha256").update(jobKey(s) + JSON.stringify(b)).digest("hex").slice(0, 32);
  const j = await call(`https://api.dev.pika.art/v1/media/${endpoint}`, { method: "POST", headers: pikaH({ "Idempotency-Key": idem }), body: JSON.stringify(b) });
  return { route: "pika-api", endpoint, request_id: j.id };
}
async function poll(job) {
  try {
    if (job.route === "fal-cli") {
      const r = runCli(gm, ["status", job.endpoint, job.request_id, "--json"], { timeout: 60000 });
      if (/COMPLETED/i.test(r.out)) {
        const d = runCli(gm, ["status", job.endpoint, job.request_id, "--result", "--json"], { timeout: 120000 });
        const m = (d.out.match(/"url"\s*:\s*"(https:[^"]+\.(?:mp4|mov)[^"]*)"/) || [])[1];
        return m ? { state: "done", url: m } : { state: "failed", note: d.out.slice(0, 300) };
      }
      if (/FAILED|ERROR/i.test(r.out) && !/IN_QUEUE|IN_PROGRESS/.test(r.out)) return { state: "failed", note: r.out.slice(0, 300) };
      return { state: "pending" };
    }
    if (job.route === "fal-api") {
      const s = await call(job.status_url, { headers: falH() });
      if (s.status === "COMPLETED") {
        const out = await call(job.response_url, { headers: falH() });
        return out.video?.url ? { state: "done", url: out.video.url, draft_id: out.draft_id } : { state: "failed", note: JSON.stringify(out).slice(0, 300) };
      }
      return { state: "pending" };
    }
    const s = await call(`https://api.dev.pika.art/v1/media/jobs/${job.request_id}`, { headers: pikaH() });
    if (s.status === "completed") return { state: "done", url: s.output?.video?.url, cost: s.billing?.charge_micro_usd != null ? s.billing.charge_micro_usd / 1e6 : null };
    if (["failed", "cancelled"].includes(s.status)) return { state: "failed", note: JSON.stringify(s.error || s.status).slice(0, 300) };
    return { state: "pending" };
  } catch (e) {
    if (e.status && e.status < 500 && e.status !== 429) return { state: "failed", note: e.message.slice(0, 300) };
    return { state: "pending" };
  }
}
async function collect() {
  const open = scenes.filter((s) => jobs[jobKey(s)] && jobs[jobKey(s)].state === "pending");
  if (!open.length) { console.log("no open jobs"); return; }
  console.log(`waiting for ${open.length} clip(s)... (safe to stop and run \`status\` later; nothing is resubmitted)`);
  const t0 = Date.now();
  while (open.some((s) => jobs[jobKey(s)].state === "pending")) {
    for (const s of open) {
      const j = jobs[jobKey(s)];
      if (j.state !== "pending") continue;
      const r = await poll(j);
      if (r.state === "done") {
        const out = path.join(clipsDir, `${s.id}.mp4`);
        await download(r.url, out);
        Object.assign(j, { state: "done", file: out, url: r.url, draft_id: r.draft_id, cost: r.cost });
        const strip = motionStrip(out);
        console.log(`  ${s.id} done -> ${out}${strip ? `\n       look at ${strip}: does "${(s.motion || "").slice(0, 60)}..." happen? If not, rewrite the motion line and re-run --only ${s.id} --redo ${s.id}` : ""}`);
      } else if (r.state === "failed") { Object.assign(j, { state: "failed", note: r.note }); console.log(`  ${s.id} FAILED: ${r.note}`); }
      save();
    }
    if (open.some((s) => jobs[jobKey(s)].state === "pending")) {
      if (Date.now() - t0 > 40 * 60000) { console.log("still running after 40 min; run `status` again later"); return; }
      await new Promise((r) => setTimeout(r, 15000));
    }
  }
}

// ---------- commands ----------
if (cmd === "price") { table(); process.exit(0); }
if (cmd === "status") { await collect(); process.exit(0); }
if (cmd !== "run") die(`unknown command "${cmd}" (price | run | status)`);
table();
{ // the narration must have passed the shared voice check (or been accepted by ear) before paying for animation
  const g = spawnSync(process.execPath, [fileURLToPath(new URL("./voicecheck/vc.mjs", import.meta.url)), "gate", "--audio", P(proj, "voice")], { encoding: "utf8" });
  console.log(`voice check: ${(g.stdout || g.stderr || "").trim()}`);
  if (g.status !== 0 && A.yes && !A["skip-voice-check"]) die("check the narration first (voice.mjs runs the check), or add --skip-voice-check if the user listened and wants it as it is");
}
if (!A.yes) { console.log("Nothing was sent. Add --yes to submit at this price."); process.exit(0); }
const redo = A.redo ? String(A.redo).split(",") : [];
for (const s of scenes) {
  const k = jobKey(s);
  if (jobs[k] && !(redo.includes(s.id) || jobs[k].state === "failed")) { console.log(`  ${s.id}: already submitted (${jobs[k].state}), skipping`); continue; }
  try {
    jobs[k] = { ...(await submit(s)), state: "pending", scene: s.id, secs: s.secs, est: +price(s).toFixed(3), at: new Date().toISOString() };
    console.log(`  ${s.id}: submitted (${jobs[k].request_id})`);
  } catch (e) { console.log(`  ${s.id}: submit failed: ${e.message}`); }
  save();
}
if (A.wait) await collect();
else console.log("Submitted. Run `node scripts/animate.mjs status --project ...` to wait and download.");
