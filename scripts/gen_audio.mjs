#!/usr/bin/env node
// Generate a music bed OR a paper-foley bed sized to the video length (ElevenLabs /v1/music).
// Using /v1/music for BOTH (instead of /v1/sound-generation) avoids the ~22s SFX cap and
// lets the bed match any length.
//
// Usage:
//   node gen_audio.mjs <label> "<prompt>" <ms> <out.mp3>
//   node gen_audio.mjs music "Warm optimistic acoustic bed, no vocals" 44000 output/theme.mp3
//   node gen_audio.mjs foley "Continuous gentle paper handling foley: rustles, soft scissor cuts, taps. No music." 44000 output/foley.mp3
//
// Needs ELEVEN_API_KEY in the environment.

import * as fs from "node:fs";

const [, , label = "music", prompt, msStr, out] = process.argv;
if (!prompt || !msStr || !out) {
  console.error('Usage: node gen_audio.mjs <label> "<prompt>" <ms> <out.mp3>');
  process.exit(1);
}
const ms = parseInt(msStr, 10);
if (!process.env.ELEVEN_API_KEY) { console.error("ERROR: ELEVEN_API_KEY not set"); process.exit(1); }

const resp = await fetch("https://api.elevenlabs.io/v1/music", {
  method: "POST",
  headers: { "xi-api-key": process.env.ELEVEN_API_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ prompt, music_length_ms: ms }),
});
if (!resp.ok) { console.error("ERROR", resp.status, await resp.text()); process.exit(1); }
fs.writeFileSync(out, Buffer.from(await resp.arrayBuffer()));
console.log(`saved ${label} -> ${out} (${ms}ms)`);
