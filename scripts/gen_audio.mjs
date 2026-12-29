#!/usr/bin/env node
// Music bed and paper foley, sized to the video (ElevenLabs Music, model music_v2_5, instrumental).
//
//   node gen_audio.mjs --project project.json [--only music|foley] [--force]
//
// Length comes from build/timing.json. Prompts come from project.json:
//   "music": { "prompt": "warm acoustic explainer bed, no vocals" }     (set "music": false for none)
//   "foley": true | false | "custom foley prompt"
// Uses the ElevenLabs CLI when it is signed in, else ELEVENLABS_API_KEY (or the old ELEVEN_API_KEY).
// No ElevenLabs? Drop your own music file in and set "music": { "file": "my_track.mp3" } (and "foley": false).
// /v1/music is used for foley too: sound effects cap at about 22 s, music does not.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseArgs, die, loadProject, P, elevenCli, runCli } from "./lib.mjs";

const A = parseArgs();
const proj = loadProject(A.project);
const timing = JSON.parse(fs.readFileSync(P(proj, "timing.json"), "utf8"));
const ms = Math.max(10000, Math.ceil((timing.total + 0.5) * 1000));
const outDir = P(proj, "audio");
fs.mkdirSync(outDir, { recursive: true });

const jobs = [];
if (proj.music !== false && !proj.music?.file && A.only !== "foley")
  jobs.push({ name: "music", prompt: `${proj.music?.prompt || "Light, warm acoustic explainer bed, gentle and curious"}. Instrumental only, no vocals. Keep it sparse in the mid frequencies so a narrator sits clearly on top. Clear phrase structure, a soft ending.` });
if (proj.foley !== false && A.only !== "music")
  jobs.push({ name: "foley", prompt: typeof proj.foley === "string" ? proj.foley : "Continuous gentle paper handling foley only: soft paper rustles, small scissor snips, light taps of paper pieces being placed, occasional tape pulls. No music, no voice, no melody." });

const cli = elevenCli();
const cliOk = cli && (/"logged_in"\s*:\s*true/.test(runCli(cli, ["auth", "status", "--format", "json"], { timeout: 30000 }).out) || process.env.ELEVENLABS_API_KEY);

for (const j of jobs) {
  const out = path.join(outDir, `${j.name}.mp3`);
  if (fs.existsSync(out) && !A.force) { console.log(`skip ${j.name} (exists)`); continue; }
  let ok = false;
  if (cliOk) {
    // The request goes in as a JSON body on stdin: the CLI's per-field flags demand the structured music_prompt.
    const body = JSON.stringify({ prompt: j.prompt, model_id: "music_v2_5", music_length_ms: ms, force_instrumental: true });
    const r = spawnSync(cli.cmd, [...cli.pre, "music", "compose", "--json", "-", "--output-format", "mp3_44100_128", "-o", out], { input: body, encoding: "utf8", timeout: 600000 });
    if (r.status === 0 && fs.existsSync(out) && fs.statSync(out).size > 10000) ok = true;
    else console.log(`  CLI did not return audio for ${j.name} (${String(r.stderr || r.stdout || "").slice(0, 160)}), trying the API`);
  }
  if (!ok) {
    if (!process.env.ELEVENLABS_API_KEY) die("ElevenLabs is not connected (needed for music and foley). Run `elevenlabs auth login`, set ELEVENLABS_API_KEY, or set \"music\": {\"file\": ...} and \"foley\": false.");
    const r = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", {
      method: "POST", headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: j.prompt, model_id: "music_v2_5", music_length_ms: ms, force_instrumental: true }), signal: AbortSignal.timeout(600000),
    });
    if (!r.ok) die(`ElevenLabs music failed: ${r.status} ${(await r.text()).slice(0, 300)}`);
    fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  }
  console.log(`saved ${j.name} -> ${out} (${(ms / 1000).toFixed(1)} s)`);
}
