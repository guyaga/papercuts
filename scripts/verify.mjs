#!/usr/bin/env node
// Frame-by-frame QA of a finished papercuts video with Gemini (ai-video-analyzer style).
// Checks scene order, exact caption spelling, AI artifacts, paper dissolves, audio, pacing.
//
// Usage:
//   node verify.mjs --video out.mp4 --title "How to Keep a Plant Alive" \
//     --frames "1 title 'HOW TO KEEP A PLANT ALIVE'; 2 'GIVE IT LIGHT'; ... ; 10 sign-off" [--fps 4]
//
// Needs GEMINI_API_KEY. Requires @google/genai (installed for the ai-video-analyzer skill).

import { GoogleGenAI } from "@google/genai";

function arg(name, def) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : def;
}
const video = arg("video");
const title = arg("title", "a handmade cut-and-paste collage stop-motion video");
const frames = arg("frames", "");
const fps = parseInt(arg("fps", "4"), 10);
if (!video) { console.error("ERROR: --video required"); process.exit(1); }
if (!process.env.GEMINI_API_KEY) { console.error("ERROR: GEMINI_API_KEY not set"); process.exit(1); }

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const up = await ai.files.upload({ file: video, config: { mimeType: "video/mp4" } });
let file = await ai.files.get({ name: up.name });
while (file.state === "PROCESSING") { await new Promise((r) => setTimeout(r, 5000)); file = await ai.files.get({ name: up.name }); }
if (file.state === "FAILED") throw new Error("processing failed");

const prompt = `You are a meticulous QA reviewer doing a FRAME-BY-FRAME pass on "${title}", a handmade cut-and-paste collage stop-motion video. Intended frames in order: ${frames}

Go scene by scene with MM:SS ranges and report PRECISELY:
1) ORDER: are all intended frames present and in order? Any missing/duplicated/out-of-order?
2) TEXT: transcribe EXACTLY the headline on each card; flag ANY misspelling, garbled letters, wrong numbers, or warped/illegible text.
3) DOUBLE-FRAME: does any scene show its composition fully formed, then tear apart, then rebuild the SAME thing (reads as "happening twice")? Give timestamps.
4) ARTIFACTS: morphing/melting/warping/flicker/ghosting, extra fingers on hands, AI glitches — with timestamps.
5) TRANSITIONS: does each scene start and end on blank off-white paper (paper dissolves)? If a logo is present bottom-right, is it stable?
6) AUDIO: continuous music + paper foley, any glitch, clean end?
7) PACING: any scene too short to read.
Finish with: PERFECT? (yes/no), a numbered list of every concrete defect with timestamp, and the single highest-priority fix. Be strict.`;

const resp = await ai.models.generateContent({
  model: "gemini-3.1-pro-preview",
  contents: [{ role: "user", parts: [{ fileData: { fileUri: file.uri, mimeType: file.mimeType }, videoMetadata: { fps } }, { text: prompt }] }],
});
console.log(resp.text);
await ai.files.delete({ name: file.name });
