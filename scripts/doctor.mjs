#!/usr/bin/env node
// What is installed and connected, and what to do next. Free: no generation, only tiny account checks.
//
//   node doctor.mjs            (add --offline to skip the network checks)
import { spawnSync } from "node:child_process";
import { parseArgs, elevenCli, genmediaCli, genmediaHasKey, runCli } from "./lib.mjs";

const A = parseArgs();
const ok = (b) => (b ? "OK  " : "--  ");
const has = (c, args = ["-version"]) => spawnSync(c, args, { encoding: "utf8" }).status === 0;
const lines = [], next = [];
const add = (good, what, fix) => { lines.push(`${ok(good)}${what}`); if (!good && fix) next.push(fix); };

const nodeMajor = parseInt(process.versions.node, 10);
add(nodeMajor >= 18, `Node ${process.versions.node}`, "Install Node 18 or newer: https://nodejs.org");
add(has("ffmpeg") && has("ffprobe"), "ffmpeg + ffprobe", "Install ffmpeg (Windows: winget install Gyan.FFmpeg, Mac: brew install ffmpeg) and reopen the terminal.");
const py = ["python", "python3", "py"].find((p) => has(p, ["--version"]));
const pyMods = py && spawnSync(py, ["-c", "import PIL, bidi"], { encoding: "utf8" }).status === 0;
add(!!pyMods, "Python + Pillow + python-bidi (captions)", py ? `Run: ${py} -m pip install pillow python-bidi` : "Install Python 3 (https://python.org), then: pip install pillow python-bidi");

// Images
add(!!process.env.OPENAI_API_KEY, "Images: OPENAI_API_KEY (GPT Image 2.5)", "Images: create a key at https://platform.openai.com/api-keys and set OPENAI_API_KEY (environment or a .env file next to project.json).");

// Voice
const el = elevenCli();
let elLogged = false;
if (el) elLogged = /"logged_in"\s*:\s*true/.test(runCli(el, ["auth", "status", "--format", "json"], { timeout: 30000 }).out);
const elKey = !!process.env.ELEVENLABS_API_KEY;
const voiceEleven = elLogged || elKey;
add(voiceEleven, `Voice: ElevenLabs ${el ? `CLI installed${elLogged ? " and signed in" : ", not signed in"}` : "CLI not installed"}${elKey ? ", API key set" : ""}`,
  "Voice (best, Eleven v4): npm i -g @elevenlabs/cli  then  elevenlabs auth login   (or set ELEVENLABS_API_KEY)");
add(!!process.env.GEMINI_API_KEY, "Voice fallback + QA: GEMINI_API_KEY (Gemini 3.8 Flash TTS, free tier)", "Voice fallback and QA: free key at https://aistudio.google.com/apikey, set GEMINI_API_KEY");

// Animation
const gm = genmediaCli();
const gmKey = gm && genmediaHasKey();
const fal = !!(gmKey || process.env.FAL_KEY);
add(fal, `Animation: fal ${gm ? `genmedia CLI installed${gmKey ? " and set up" : ", not set up"}` : "genmedia CLI not installed"}${process.env.FAL_KEY ? ", FAL_KEY set" : ""}`,
  "Animation via fal (Kling 4.5): Windows: irm https://genmedia.sh/install.ps1 | iex   Mac/Linux: curl -fsSL https://genmedia.sh/install | sh   then: genmedia setup   (or set FAL_KEY from https://fal.ai/dashboard/keys)");
add(!!process.env.PIKA_API_KEY, "Animation: Pika API key (PIKA_API_KEY, Kling 4.5 at the same price)", fal ? null : "Or animation via Pika: get a key at https://dev.pika.art and set PIKA_API_KEY");

if (!A.offline) {
  const checks = [];
  if (process.env.PIKA_API_KEY) checks.push(fetch("https://api.dev.pika.art/billing/balance", { headers: { "X-API-Key": process.env.PIKA_API_KEY } }).then(async (r) => lines.push(`     Pika: ${r.ok ? `balance $${(((await r.json()).balance_micro_usd || 0) / 1e6).toFixed(2)}` : `key refused (${r.status})`}`)).catch(() => {}));
  if (process.env.ELEVENLABS_API_KEY) checks.push(fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY } }).then(async (r) => { if (r.ok) { const j = await r.json(); lines.push(`     ElevenLabs: ${j.tier} plan, ${Math.max(0, j.character_limit - j.character_count)} characters left`); } else lines.push(`     ElevenLabs: key refused (${r.status})`); }).catch(() => {}));
  await Promise.all(checks);
}

console.log("\npapercuts doctor\n" + lines.join("\n"));
const canVoice = voiceEleven || !!process.env.GEMINI_API_KEY;
const canAnimate = fal || !!process.env.PIKA_API_KEY;
console.log("\nWhat you can make now:");
console.log(`  ${ok(canVoice && process.env.OPENAI_API_KEY && pyMods)}a narrated animatic from still frames (voice + images)`);
console.log(`  ${ok(canVoice && process.env.OPENAI_API_KEY && canAnimate && pyMods)}the full animated explainer`);
if (next.length) console.log("\nNext steps:\n" + [...new Set(next)].map((n, i) => `  ${i + 1}. ${n}`).join("\n"));
else console.log("\nAll set. Ask Claude: \"make a 25 second paper-cut explainer about <topic>\".");
console.log("");
