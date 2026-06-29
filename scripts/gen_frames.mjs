#!/usr/bin/env node
// Batch-generate collage scene images for a papercuts video from a frames.json.
// Usage:
//   node gen_frames.mjs --frames frames.json --out DIR [--ref styleref.png]
//        [--size 1536x864] [--quality high] [--concurrency 4] [--palette finance|<text>]
//
// frames.json shape:
//   { "title": "...", "slug": "...", "palette": "finance",
//     "frames": [ { "id": "f1", "caption": "COMPOUND INTEREST", "prompt": "TITLE CARD: ..." }, ... ] }
//
// Each image prompt = STYLE preamble + palette + frame.prompt. Generation runs in parallel
// batches via the gpt2-image skill (locked to gpt-image-2). Re-running skips images that
// already exist unless --force is passed.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const pexec = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.join(here, "..");
// Prefer the bundled gpt-image-2 runner; fall back to a sibling gpt2-image skill if present.
const LOCAL_GEN = path.join(skillRoot, "generate.mjs");
const SIBLING_GEN = path.join(skillRoot, "..", "gpt2-image", "generate.mjs");
const GEN = fs.existsSync(LOCAL_GEN) ? LOCAL_GEN : SIBLING_GEN;

function arg(name, def) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : def;
}
const has = (name) => process.argv.includes("--" + name);

const framesPath = arg("frames");
if (!framesPath) { console.error("ERROR: --frames frames.json is required"); process.exit(1); }
const outDir = arg("out", path.dirname(framesPath));
const ref = arg("ref", path.join(skillRoot, "assets", "style_ref.png"));
const size = arg("size", "1536x864");
const quality = arg("quality", "high");
const concurrency = parseInt(arg("concurrency", "4"), 10);
const force = has("force");

const spec = JSON.parse(fs.readFileSync(framesPath, "utf8"));
const STYLE = fs.readFileSync(path.join(skillRoot, "assets", "style.txt"), "utf8").trim();
const palettes = JSON.parse(fs.readFileSync(path.join(skillRoot, "assets", "palettes.json"), "utf8"));
const palArg = arg("palette", spec.palette || "neutral");
const paletteText = palettes[palArg] || palArg; // allow a preset key OR raw palette text

fs.mkdirSync(outDir, { recursive: true });

const jobs = spec.frames.map((f) => {
  const out = path.join(outDir, `${f.id}.png`);
  const prompt = `${STYLE}\n${paletteText}\n${f.prompt}`;
  return { id: f.id, out, prompt };
});

async function run(job) {
  if (!force && fs.existsSync(job.out)) { return `skip ${job.id} (exists)`; }
  try {
    await pexec("node", [GEN, "--prompt", job.prompt, "--ref", ref, "--size", size, "--quality", quality, "--output", job.out], { maxBuffer: 1e8 });
    return fs.existsSync(job.out) ? `ok   ${job.id}` : `FAIL ${job.id} (no output)`;
  } catch (e) {
    return `FAIL ${job.id}: ${(e.stderr || e.message || "").toString().slice(-160)}`;
  }
}

for (let i = 0; i < jobs.length; i += concurrency) {
  const batch = jobs.slice(i, i + concurrency);
  const res = await Promise.all(batch.map(run));
  res.forEach((r) => console.log(r));
}
console.log(`done -> ${outDir}`);
