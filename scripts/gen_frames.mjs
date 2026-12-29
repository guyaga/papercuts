#!/usr/bin/env node
// Make one paper-collage frame per scene with GPT Image 2.5 (OpenAI API, OPENAI_API_KEY).
//
//   node gen_frames.mjs --project project.json [--quality low|medium|high] [--only s2,s3] [--force]
//                       [--ref my_style.png] [--model gpt-image-2.5-sunburst|gpt-image-2.5-flare]
//
// Each prompt = assets/style.txt + palette + the scene's "prompt". The style reference image
// (assets/style_ref.png, or --ref / project "styleRef") keeps every frame in one look.
// Text in the picture: by default NONE (captions carry the words, and video models garble baked text).
// Give a scene a "label" to bake one short English label in, and check its spelling on the sheet.
// Output: build/frames/<id>.png. Existing frames are skipped unless --force.
import fs from "node:fs";
import path from "node:path";
import { parseArgs, die, loadProject, P, SKILL_DIR, sizeFor } from "./lib.mjs";

const A = parseArgs();
const proj = loadProject(A.project);
if (!process.env.OPENAI_API_KEY) die("OPENAI_API_KEY is not set. Add it to your environment or to a .env file (see README).");
const model = A.model || proj.imageModel || "gpt-image-2.5-sunburst";
const quality = A.quality || proj.imageQuality || "high";
const { img: size } = sizeFor(proj.aspect);
const ref = path.resolve(proj._dir, A.ref || proj.styleRef || path.join(SKILL_DIR, "assets", "style_ref.png"));
if (!fs.existsSync(ref)) die(`style reference not found: ${ref}`);
const STYLE = fs.readFileSync(path.join(SKILL_DIR, "assets", "style.txt"), "utf8").trim().replace("16:9 composition.", `${proj.aspect} composition.`);
const palettes = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, "assets", "palettes.json"), "utf8"));
const paletteText = palettes[proj.palette || "neutral"] || proj.palette;
const only = A.only ? String(A.only).split(",") : null;
const outDir = P(proj, "frames");
fs.mkdirSync(outDir, { recursive: true });
const capsOn = proj.captions?.on !== false;

function promptFor(s) {
  const parts = [STYLE, paletteText, s.prompt];
  if (s.label) parts.push(`The only text in the image is one torn kraft label reading "${s.label}", EXACT spelling.`);
  else parts.push("Absolutely no text, letters, numbers or words anywhere in the image.");
  if (capsOn) parts.push(proj.aspect === "9:16" ? "Keep the lower quarter of the frame calm, mostly plain paper (a caption goes there)." : "Keep the bottom fifth of the frame calm, mostly plain paper (a caption goes there).");
  parts.push("Use the reference image ONLY for the paper-collage technique, textures and finish, never for its subject or its text. No close-up hands, no real people, no logos.");
  return parts.join("\n");
}

async function gen(s) {
  const out = path.join(outDir, `${s.id}.png`);
  if (fs.existsSync(out) && !A.force) return `skip ${s.id} (exists)`;
  const fd = new FormData();
  fd.append("model", model);
  fd.append("prompt", promptFor(s));
  fd.append("size", size);
  fd.append("quality", quality);
  fd.append("image[]", new Blob([fs.readFileSync(ref)], { type: "image/png" }), path.basename(ref));
  const r = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: fd, signal: AbortSignal.timeout(600000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return `FAIL ${s.id}: ${r.status} ${JSON.stringify(j.error || j).slice(0, 200)}${/quota|billing/i.test(JSON.stringify(j)) ? "  (no API credit: add credit, or see references/animation-routes.md for the Codex route)" : ""}`;
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) return `FAIL ${s.id}: no image returned`;
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  const u = j.usage; const cost = u ? estimate(u) : null;
  return `ok   ${s.id} -> ${out}${cost ? `  (~$${cost.toFixed(3)})` : ""}`;
}
// Rough list-price estimate from token usage (image output dominates). Shown for budgeting only.
function estimate(u) {
  const outTok = u.output_tokens || 0, inTok = u.input_tokens || 0;
  return outTok * 30e-6 + inTok * 8e-6;
}

const todo = proj.scenes.filter((s) => !only || only.includes(s.id));
console.log(`frames: ${todo.length} x ${model} ${size} quality=${quality}`);
const conc = parseInt(A.concurrency || "4", 10);
for (let i = 0; i < todo.length; i += conc) (await Promise.all(todo.slice(i, i + conc).map(gen))).forEach((l) => console.log(l));
console.log(`done -> ${outDir}\nNext: check them on a sheet before animating:\n  bash ${path.join(SKILL_DIR, "scripts", "contact_sheet.sh").replace(/\\/g, "/")} images ${path.join(outDir, "sheet.jpg")} 2 ${todo.map((s) => path.join(outDir, s.id + ".png")).join(" ")}`);
