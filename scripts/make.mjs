#!/usr/bin/env node
// The whole pipeline in order. Every step skips work that already exists, so it is safe to run again.
//
//   node make.mjs --project project.json                 voice, frames, captions, music, animatic, then the animation PRICE
//   node make.mjs --project project.json --animate --yes  ...and animate, wait, and cut the final video
//
// Extra flags pass through: --quality medium (frames), --model / --resolution / --provider (animation),
// --engine gemini (voice), --no-captions.
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { parseArgs, die, loadProject, P } from "./lib.mjs";

const A = parseArgs();
const proj = loadProject(A.project);
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const pj = proj._file;
const node = (script, ...args) => {
  console.log(`\n=== ${script} ${args.filter((a) => !String(a).includes(path.sep)).join(" ")}`);
  const r = spawnSync(process.execPath, [path.join(here, script), "--project", pj, ...args.map(String)], { stdio: "inherit" });
  if (r.status !== 0) die(`${script} failed. Fix the message above and run make.mjs again (finished steps are skipped).`);
};
const pass = (...keys) => keys.flatMap((k) => (A[k] !== undefined ? (A[k] === true ? [`--${k}`] : [`--${k}`, A[k]]) : []));
const py = ["python", "python3", "py"].find((p) => spawnSync(p, ["--version"]).status === 0);

node("voice.mjs", ...pass("engine"));
node("gen_frames.mjs", ...pass("quality"));
const frames = proj.scenes.map((s) => path.join(P(proj, "frames"), `${s.id}.png`));
spawnSync("bash", [path.join(here, "contact_sheet.sh").replace(/\\/g, "/"), "images", path.join(P(proj, "frames"), "sheet.jpg"), "2", ...frames], { stdio: "inherit" });
if (proj.captions?.on !== false && !A["no-captions"]) {
  if (!py) die("Python is needed for captions (or pass --no-captions).");
  console.log("\n=== captions.py");
  if (spawnSync(py, [path.join(here, "captions.py"), "--project", pj], { stdio: "inherit" }).status !== 0) die("captions failed");
}
if (proj.music !== false || proj.foley !== false) node("gen_audio.mjs");
node("assemble.mjs", "--stills", ...pass("no-captions"));
if (!A.animate) {
  node("animate.mjs", "price", ...pass("model", "resolution", "provider"));
  console.log(`\nAnimatic ready: ${P(proj, `${proj.slug || "papercuts"}_animatic.mp4`)}\nWatch it. When timing, captions and mix are right, animate with: --animate --yes`);
  process.exit(0);
}
node("animate.mjs", "run", "--wait", ...pass("yes", "model", "resolution", "provider"));
const missing = proj.scenes.filter((s) => !fs.existsSync(P(proj, "clips", `${s.id}.mp4`)));
if (missing.length) die(`clips missing for ${missing.map((s) => s.id).join(", ")}. Run: node scripts/animate.mjs status --project ${pj}`);
node("assemble.mjs", ...pass("no-captions"));
console.log(`\nNext: check it.\n  bash ${path.join(here, "contact_sheet.sh").replace(/\\/g, "/")} video ${P(proj, "sheet.jpg")} 6 1 ${P(proj, `${proj.slug || "papercuts"}.mp4`)}\n  node ${path.join(here, "verify.mjs")} --project ${pj}`);
