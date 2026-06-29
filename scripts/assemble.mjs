#!/usr/bin/env node
// Assemble a papercuts video from ordered clips: paper-dissolve each clip, add blank-paper
// bookends, optional logo overlay, then mux music + foley with a length-matched fade.
//
// Usage:  node assemble.mjs --manifest build.json
//
// build.json:
// {
//   "clips":   ["raw/a.mp4", "raw/b.mp4", ...],   // REQUIRED, in final scene order (relative or absolute)
//   "out":     "output/video.mp4",                // REQUIRED
//   "trims":   [0, 0.13, 0, ...],                 // optional per-clip START trim (sec)
//   "paper":   "0xEBE7DF",                         // off-white dissolve/bookend color
//   "intro":   0.4, "outro": 1.6, "fade": 0.4,     // bookend + per-clip dissolve durations (sec)
//   "music":   "output/theme.mp3", "musicVol": 0.95,
//   "foley":   "output/foley.mp3", "foleyVol": 0.15,
//   "logo":    null, "logoWidth": 150,             // optional PNG bottom-right
//   "fadeInAudio": 0.6, "fadeOutAudio": 1.0,
//   "fps": 24, "crf": 18
// }
//
// All paths are resolved to absolute internally, so the manifest works from any working directory.
// ffmpeg/ffprobe are taken from the FFMPEG / FFPROBE env vars if set, else from PATH.
import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FFPROBE = process.env.FFPROBE || "ffprobe";
const q = (p) => `"${p}"`; // quote a path for the shell

const i = process.argv.indexOf("--manifest");
if (i < 0) { console.error("ERROR: --manifest build.json required"); process.exit(1); }
const manifestPath = path.resolve(process.argv[i + 1]);
const m = {
  paper: "0xEBE7DF", intro: 0.4, outro: 1.6, fade: 0.4,
  musicVol: 0.95, foleyVol: 0.15, logo: null, logoWidth: 150,
  fadeInAudio: 0.6, fadeOutAudio: 1.0, fps: 24, crf: 18, trims: [],
  ...JSON.parse(fs.readFileSync(manifestPath, "utf8")),
};
if (!m.clips || !m.clips.length || !m.out) { console.error("ERROR: clips[] and out required"); process.exit(1); }

// Resolve every path to absolute (relative ones are taken from the manifest's directory).
const base = path.dirname(manifestPath);
const abs = (p) => (p ? (path.isAbsolute(p) ? p : path.resolve(base, p)) : p);
m.clips = m.clips.map(abs);
m.out = abs(m.out);
m.music = abs(m.music);
m.foley = abs(m.foley);
m.logo = abs(m.logo);

const sh = (c) => execSync(c, { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const probe = (f, s) => sh(`${FFPROBE} -v error -select_streams v:0 -show_entries ${s} -of csv=p=0 ${q(f)}`);
const dur = (f) => parseFloat(sh(`${FFPROBE} -v error -show_entries format=duration -of csv=p=0 ${q(f)}`));

const work = path.join(path.dirname(m.out), ".papercuts_work");
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(path.dirname(m.out), { recursive: true });

// dimensions from the first clip
const [W, H] = probe(m.clips[0], "stream=width,height").split(",").map(Number);

// 1) per-clip paper-dissolve segments (+ optional start trim)
const segs = [];
m.clips.forEach((clip, idx) => {
  const trim = m.trims[idx] || 0;
  const cd = dur(clip);
  const segLen = cd - trim;
  const foutSt = (segLen - m.fade).toFixed(3);
  const seg = path.join(work, `seg_${String(idx).padStart(2, "0")}.mp4`);
  execSync(`${FFMPEG} -y -ss ${trim} -i ${q(clip)} -vf "fade=t=in:st=0:d=${m.fade}:c=${m.paper},fade=t=out:st=${foutSt}:d=${m.fade}:c=${m.paper},format=yuv420p,setsar=1" -an -c:v libx264 -r ${m.fps} -pix_fmt yuv420p -crf ${m.crf} ${q(seg)} -loglevel error`, { stdio: "inherit" });
  segs.push(seg);
});

// 2) bookends (blank paper)
const mkPaper = (sec, name) => {
  const p = path.join(work, name);
  execSync(`${FFMPEG} -y -f lavfi -i color=c=${m.paper}:s=${W}x${H}:d=${sec} -vf "format=yuv420p,setsar=1" -r ${m.fps} -c:v libx264 -pix_fmt yuv420p -crf ${m.crf} ${q(p)} -loglevel error`, { stdio: "inherit" });
  return p;
};
const intro = mkPaper(m.intro, "intro.mp4");
const outro = mkPaper(m.outro, "outro.mp4");

// 3) concat (absolute paths so ffmpeg resolves them regardless of the list file's location)
const list = path.join(work, "concat.txt");
fs.writeFileSync(list, [intro, ...segs, outro].map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"));
const montage = path.join(work, "montage.mp4");
execSync(`${FFMPEG} -y -f concat -safe 0 -i ${q(list)} -c:v libx264 -pix_fmt yuv420p -crf ${m.crf} -r ${m.fps} ${q(montage)} -loglevel error`, { stdio: "inherit" });
const L = dur(montage);

// 4) overlay logo + mux audio, length-matched
const inputs = [`-i ${q(montage)}`];
let vlabel = "0:v", idxIn = 1, logoIdx = -1, musicIdx = -1, foleyIdx = -1;
if (m.logo) { inputs.push(`-i ${q(m.logo)}`); logoIdx = idxIn++; }
if (m.music) { inputs.push(`-i ${q(m.music)}`); musicIdx = idxIn++; }
if (m.foley) { inputs.push(`-i ${q(m.foley)}`); foleyIdx = idxIn++; }

const fc = [];
if (logoIdx >= 0) {
  fc.push(`[${logoIdx}:v]scale=${m.logoWidth}:-1[lg]`);
  fc.push(`[0:v][lg]overlay=W-w-34:H-h-28:format=auto[v]`);
  vlabel = "[v]";
}
let alabel = null;
const aFadeOut = (L - m.fadeOutAudio).toFixed(3);
if (musicIdx >= 0 && foleyIdx >= 0) {
  fc.push(`[${musicIdx}:a]volume=${m.musicVol}[mm]`);
  fc.push(`[${foleyIdx}:a]volume=${m.foleyVol}[ff]`);
  fc.push(`[mm][ff]amix=inputs=2:duration=first:normalize=0,afade=t=in:st=0:d=${m.fadeInAudio},afade=t=out:st=${aFadeOut}:d=${m.fadeOutAudio},alimiter=limit=0.96[a]`);
  alabel = "[a]";
} else if (musicIdx >= 0) {
  fc.push(`[${musicIdx}:a]volume=${m.musicVol},afade=t=in:st=0:d=${m.fadeInAudio},afade=t=out:st=${aFadeOut}:d=${m.fadeOutAudio},alimiter=limit=0.96[a]`);
  alabel = "[a]";
}

const maps = alabel ? `-map ${q(vlabel)} -map ${q(alabel)}` : `-map ${q(vlabel)}`;
const audioOut = alabel ? `-c:a aac -b:a 192k` : "";
const filter = fc.length ? `-filter_complex "${fc.join(";")}"` : "";
execSync(`${FFMPEG} -y ${inputs.join(" ")} ${filter} ${maps} -t ${L} -c:v libx264 -pix_fmt yuv420p -crf ${m.crf} ${audioOut} ${q(m.out)} -loglevel error`, { stdio: "inherit" });

console.log(`done -> ${m.out}  (${dur(m.out).toFixed(2)}s, ${m.clips.length} scenes)`);
