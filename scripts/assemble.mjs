#!/usr/bin/env node
// Cut the explainer: scenes timed to the narration, stepped stop-motion frame rate, paper dissolves,
// blank-paper bookends, burned-in paper captions, voice-over with the music ducked under it, paper foley.
//
//   node assemble.mjs --project project.json [--stills] [--no-captions] [--out file.mp4]
//
// --stills   build an animatic from the still frames (free): check timing, captions and mix before paying
//            for animation.
// Inputs (all under build/): timing.json, voice/narration.*, clips/<id>.mp4 (or frames/<id>.png with --stills),
// captions/captions.json, audio/music.mp3, audio/foley.mp3.
// Clips made elsewhere: put them in build/clips/<id>.mp4, or list them in project "clips": {"s1": "path"}.
//
// project.json "edit" block (all optional):
//   { "stepFps": 12, "fps": 24, "fade": 0.3, "paper": "0xEBE7DF", "musicVol": 0.55, "foleyVol": 0.14,
//     "duck": true, "loudness": -16, "logo": null, "logoWidth": 140, "crf": 18 }
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { parseArgs, die, loadProject, P, sh, dur, sizeFor } from "./lib.mjs";

const A = parseArgs();
const proj = loadProject(A.project);
const E = { stepFps: 12, fps: 24, fade: 0.3, paper: "0xEBE7DF", musicVol: 0.55, foleyVol: 0.14, duck: true, loudness: -16, logo: null, logoWidth: 140, crf: 18, ...(proj.edit || {}) };
const { W, H } = sizeFor(proj.aspect);
const tf = P(proj, "timing.json");
if (!fs.existsSync(tf)) die("no build/timing.json. Run voice.mjs first: the narration sets the scene lengths.");
const T = JSON.parse(fs.readFileSync(tf, "utf8"));
const work = P(proj, ".work");
fs.mkdirSync(work, { recursive: true });
const run = (c) => execSync(c + " -loglevel error", { stdio: ["ignore", "inherit", "inherit"] });
const q = (f) => `"${f.replace(/\\/g, "/")}"`;
const fit = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`;

// 1) one segment per scene, exactly as long as the narration says
const segs = [];
// Scene option "cut": "hard" = a straight cut into this scene (no dissolve on either side). Use it for the
// payoff, so the strongest moment is also the strongest visual change. With no intro, scene 1 opens on
// motion instead of fading up from blank paper.
const sceneOpt = Object.fromEntries((proj.scenes || []).map((x) => [x.id, x]));
T.scenes.forEach((s, i) => {
  const next = T.scenes[i + 1];
  s.fadeIn = !(i === 0 && T.intro <= 0) && sceneOpt[s.id]?.cut !== "hard";
  s.fadeOut = !(next && sceneOpt[next.id]?.cut === "hard");
});
for (const s of T.scenes) {
  const len = s.length;
  const clip = proj.clips?.[s.id] ? path.resolve(proj._dir, proj.clips[s.id]) : P(proj, "clips", `${s.id}.mp4`);
  const still = P(proj, "frames", `${s.id}.png`);
  const seg = path.join(work, `seg_${s.id}.mp4`);
  const fades = [s.fadeIn && `fade=t=in:st=0:d=${E.fade}:c=${E.paper}`, s.fadeOut && `fade=t=out:st=${(len - E.fade).toFixed(3)}:d=${E.fade}:c=${E.paper}`].filter(Boolean).join(",") || "null";
  if (!A.stills && fs.existsSync(clip)) {
    const cd = dur(clip);
    const pad = cd < len ? `,tpad=stop_mode=clone:stop_duration=${(len - cd + 0.1).toFixed(2)}` : "";
    if (cd < len - 0.05) console.log(`  ${s.id}: clip is ${cd.toFixed(2)} s for a ${len.toFixed(2)} s scene, holding the last frame`);
    // stepped frame rate: sample at stepFps, then hold each frame (stop-motion "on twos")
    run(`ffmpeg -y -i ${q(clip)} -vf "${fit}${pad},fps=${E.stepFps},fps=${E.fps},trim=0:${len.toFixed(3)},setpts=PTS-STARTPTS,${fades},format=yuv420p" -an -c:v libx264 -crf ${E.crf} -r ${E.fps} ${q(seg)}`);
  } else if (fs.existsSync(still)) {
    if (!A.stills) console.log(`  ${s.id}: no clip yet, using the still frame`);
    const n = Math.ceil(len * E.stepFps);
    run(`ffmpeg -y -loop 1 -i ${q(still)} -vf "${fit},zoompan=z='1+0.0015*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${n}:s=${W}x${H}:fps=${E.stepFps},fps=${E.fps},trim=0:${len.toFixed(3)},setpts=PTS-STARTPTS,${fades},format=yuv420p" -an -c:v libx264 -crf ${E.crf} -r ${E.fps} ${q(seg)}`);
  } else die(`scene ${s.id} has no clip and no frame`);
  segs.push(seg);
}

// 2) blank-paper bookends and the montage
const paper = (sec, name) => { const p = path.join(work, name); run(`ffmpeg -y -f lavfi -i color=c=${E.paper}:s=${W}x${H}:d=${sec}:r=${E.fps} -vf format=yuv420p -c:v libx264 -crf ${E.crf} ${q(p)}`); return p; };
const list = path.join(work, "concat.txt");
fs.writeFileSync(list, [...(T.intro > 0 ? [paper(T.intro, "intro.mp4")] : []), ...segs, ...(T.outro > 0 ? [paper(T.outro, "outro.mp4")] : [])].map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"));
const montage = path.join(work, "montage.mp4");
run(`ffmpeg -y -f concat -safe 0 -i ${q(list)} -c:v libx264 -crf ${E.crf} -r ${E.fps} -pix_fmt yuv420p ${q(montage)}`);
const L = dur(montage);

// 3) captions, logo and the mix in one pass
const inputs = [`-i ${q(montage)}`];
const fc = [];
let v = "0:v", idx = 1;
const capFile = P(proj, "captions", "captions.json");
const capsOn = proj.captions?.on !== false && !A["no-captions"];
if (capsOn) {
  if (!fs.existsSync(capFile)) die("captions are on but build/captions/captions.json is missing. Run captions.py, or pass --no-captions.");
  const caps = JSON.parse(fs.readFileSync(capFile, "utf8"));
  for (const c of caps) {
    inputs.push(`-i ${q(c.file)}`);
    fc.push(`[${v}][${idx}:v]overlay=0:0:enable='between(t,${c.start},${c.end})'[c${idx}]`);
    v = `c${idx}`; idx++;
  }
}
if (E.logo) {
  inputs.push(`-i ${q(path.resolve(proj._dir, E.logo))}`);
  fc.push(`[${idx}:v]scale=${E.logoWidth}:-1[lg]`, `[${v}][lg]overlay=W-w-30:H-h-26[lgo]`);
  v = "lgo"; idx++;
}
const voice = T.audio && fs.existsSync(T.audio) ? T.audio : null;
const music = proj.music?.file ? path.resolve(proj._dir, proj.music.file) : P(proj, "audio", "music.mp3");
const foley = P(proj, "audio", "foley.mp3");
const aIn = {};
for (const [k, f] of [["voice", voice], ["music", proj.music === false ? null : music], ["foley", proj.foley === false ? null : foley]]) {
  if (f && fs.existsSync(f)) { inputs.push(`-i ${q(f)}`); aIn[k] = idx++; }
}
const ms = Math.round(T.voiceOffset * 1000);
const mixIn = [];
if (aIn.voice !== undefined) {
  fc.push(`[${aIn.voice}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms},apad[vo]`);
  if (aIn.music !== undefined && E.duck) fc.push(`[vo]asplit=2[vox][key]`); else fc.push(`[vo]anull[vox]`);
  mixIn.push("[vox]");
}
if (aIn.music !== undefined) {
  fc.push(`[${aIn.music}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${E.musicVol},aloop=loop=-1:size=2e9[mu0]`);
  if (aIn.voice !== undefined && E.duck) fc.push(`[mu0][key]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350:makeup=1[mu]`); else fc.push(`[mu0]anull[mu]`);
  mixIn.push("[mu]");
}
if (aIn.foley !== undefined) { fc.push(`[${aIn.foley}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${E.foleyVol}[fo]`); mixIn.push("[fo]"); }
let aMap = "";
if (mixIn.length) {
  fc.push(`${mixIn.join("")}amix=inputs=${mixIn.length}:duration=longest:normalize=0,atrim=0:${L.toFixed(3)},afade=t=in:st=0:d=0.3,afade=t=out:st=${(L - 1).toFixed(3)}:d=1,loudnorm=I=${E.loudness}:TP=-1.5:LRA=11,aresample=48000[aout]`);
  aMap = `-map "[aout]" -c:a aac -b:a 192k`;
}
const out = A.out ? path.resolve(A.out) : P(proj, `${proj.slug || "papercuts"}${A.stills ? "_animatic" : ""}.mp4`);
const fcFile = path.join(work, "filter.txt");
fs.writeFileSync(fcFile, fc.join(";\n") || "null");
const vMap = fc.length && v !== "0:v" ? `-map "[${v}]"` : "-map 0:v";
run(`ffmpeg -y ${inputs.join(" ")} -filter_complex_script ${q(fcFile)} ${vMap} ${aMap} -t ${L.toFixed(3)} -c:v libx264 -crf ${E.crf} -pix_fmt yuv420p -r ${E.fps} -movflags +faststart ${q(out)}`);
console.log(`done -> ${out}  (${dur(out).toFixed(2)} s, ${T.scenes.length} scenes, voice: ${aIn.voice !== undefined ? "yes" : "NO"}, music: ${aIn.music !== undefined ? "ducked" : "none"}, captions: ${capsOn ? "yes" : "no"})`);
