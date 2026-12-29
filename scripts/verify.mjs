#!/usr/bin/env node
// Frame-by-frame QA of the finished explainer with Gemini (GEMINI_API_KEY). No packages needed.
//
//   node verify.mjs --project project.json [--video build/x.mp4] [--fps 4] [--model gemini-helium]
//
// Checks: scene order against the script, narration vs captions (word by word), caption reading order
// for right-to-left languages, AI artifacts, stop-motion feel, paper dissolves, voice clarity over the music.
// It is a second pair of eyes: also look at a frame sheet yourself (contact_sheet.sh clips ...).
import fs from "node:fs";
import path from "node:path";
import { parseArgs, die, loadProject, P } from "./lib.mjs";

const A = parseArgs();
const proj = loadProject(A.project);
const video = path.resolve(A.video || P(proj, `${proj.slug || "papercuts"}.mp4`));
if (!fs.existsSync(video)) die(`video not found: ${video}`);
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) die("GEMINI_API_KEY is not set (free key: https://aistudio.google.com/apikey)");
const BASE = "https://generativelanguage.googleapis.com";
const bytes = fs.readFileSync(video);

const start = await fetch(`${BASE}/upload/v1beta/files`, {
  method: "POST",
  headers: { "x-goog-api-key": KEY, "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start", "X-Goog-Upload-Header-Content-Length": String(bytes.length), "X-Goog-Upload-Header-Content-Type": "video/mp4", "Content-Type": "application/json" },
  body: JSON.stringify({ file: { display_name: path.basename(video) } }),
});
const upUrl = start.headers.get("x-goog-upload-url");
if (!upUrl) die(`upload start failed: ${start.status} ${(await start.text()).slice(0, 300)}`);
const up = await (await fetch(upUrl, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: bytes })).json();
let file = up.file;
while (file.state === "PROCESSING") { await new Promise((r) => setTimeout(r, 4000)); file = await (await fetch(`${BASE}/v1beta/${file.name}`, { headers: { "x-goog-api-key": KEY } })).json(); }
if (file.state !== "ACTIVE") die(`Gemini could not process the video: ${JSON.stringify(file).slice(0, 300)}`);

const script = proj.scenes.map((s, i) => `${i + 1}. [${s.id}] narration: "${s.say}"${s.label ? ` | label in image: "${s.label}"` : ""} | picture: ${s.prompt}`).join("\n");
const rtl = /^(he|ar|fa|ur|yi)/i.test(proj.lang) ? "The captions are in a right-to-left language: check every caption reads in the correct right-to-left word order and matches the spoken words." : "";
const prompt = `You are a strict QA reviewer doing a frame-by-frame pass on "${proj.title || "an explainer"}", a handmade paper-collage stop-motion explainer with voice-over and burned-in captions (language: ${proj.lang}).
The script, scene by scene:
${script}

Report with MM:SS.s timestamps:
1) ORDER: are all scenes present, in order, each matching its picture description?
2) NARRATION: transcribe what the narrator says. Any word missing, added, mispronounced or cut off?
3) SYNC: does each scene change land with its narration line (picture changes as the new line starts, not seconds late)?
4) CAPTIONS: transcribe every caption. Do they match the spoken words and appear while those words are spoken? ${rtl}
5) TEXT IN PICTURE: any garbled letters or unwanted text baked into the collage?
6) ARTIFACTS: morphing, melting, flicker, warped shapes, hands or faces appearing — with timestamps.
7) LOOK: does the motion read as stepped stop-motion paper (not smooth CG)? Paper dissolves between scenes?
8) AUDIO: is the voice clear above the music at all times? Music ducked under speech? Clean start and end?
Finish with: READY? (yes/no), a numbered list of concrete defects with timestamps, and the single highest-priority fix.`;

const resp = await fetch(`${BASE}/v1beta/models/${A.model || "gemini-helium"}:generateContent`, {
  method: "POST", headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ contents: [{ role: "user", parts: [{ fileData: { fileUri: file.uri, mimeType: "video/mp4" }, videoMetadata: { fps: Number(A.fps || 4) } }, { text: prompt }] }] }),
});
const j = await resp.json();
await fetch(`${BASE}/v1beta/${file.name}`, { method: "DELETE", headers: { "x-goog-api-key": KEY } });
if (!resp.ok) die(`Gemini error ${resp.status}: ${JSON.stringify(j).slice(0, 400)}`);
const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
const out = P(proj, "qa_report.md");
fs.writeFileSync(out, text);
console.log(text + `\n\n(saved to ${out})`);
