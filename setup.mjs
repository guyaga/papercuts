#!/usr/bin/env node
// Cross-platform doctor for the papercuts skill.
// Checks every key + tool and prints the exact fix for your OS for anything missing.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { homedir } from "node:os";

const OS = process.platform === "darwin" ? "mac" : process.platform === "win32" ? "win" : "linux";
const C = { g: "\x1b[32m", r: "\x1b[31m", y: "\x1b[33m", d: "\x1b[2m", b: "\x1b[1m", x: "\x1b[0m" };
const ok = (s) => console.log(`${C.g}✓${C.x} ${s}`);
const bad = (s) => console.log(`${C.r}✗${C.x} ${s}`);
const warn = (s) => console.log(`${C.y}•${C.x} ${s}`);
const hint = (lines) => lines.forEach((l) => console.log(`    ${C.d}${l}${C.x}`));

function runnable(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", windowsHide: true });
  return r.status === 0 || /version/i.test((r.stdout || "") + (r.stderr || ""));
}
const setVar = (name, val) =>
  OS === "win" ? [`$env:${name}="${val}"`, `setx ${name} "${val}"   # persist, then reopen the terminal`]
               : [`export ${name}=${val}   # add to ~/.zshrc or ~/.bashrc to persist`];

console.log(`\n${C.b}papercuts — setup doctor${C.x}  ${C.d}(${OS})${C.x}\n`);
let blocking = 0;

// Node 18+ (global fetch)
const major = parseInt(process.versions.node.split(".")[0], 10);
if (major >= 18) ok(`Node ${process.versions.node}`);
else { blocking++; bad(`Node ≥ 18 required (have ${process.versions.node})`); hint(["Install Node 18+ from nodejs.org or via nvm."]); }

// OpenAI (gpt-image-2, org-verified) — collage scene images
if (process.env.OPENAI_API_KEY) ok("OPENAI_API_KEY set (gpt-image-2 frames)");
else { blocking++; bad("OPENAI_API_KEY not set (collage scene images)"); hint(setVar("OPENAI_API_KEY", "sk-...")); hint(["Your OpenAI org must be VERIFIED for gpt-image-2 — see the GPT Image 2 bonus."]); }

// gpt2-image skill present (provides the gpt-image-2 runner)
const gpt2 = path.join(homedir(), ".claude", "skills", "gpt2-image", "generate.mjs");
if (fs.existsSync(gpt2)) ok("gpt2-image skill found (frame generation)");
else { blocking++; bad("gpt2-image skill not installed (needed to generate the collage frames)"); hint(["Install the GPT Image 2 bonus: git clone https://github.com/guyaga/gpt2-image ~/.claude/skills/gpt2-image"]); }

// Runware (Seedance 2.0) — the animation step
if (process.env.RUNWARE_API_KEY) ok("RUNWARE_API_KEY set (Seedance 2.0 animation)");
else { blocking++; bad("RUNWARE_API_KEY not set (Seedance animation)"); hint(setVar("RUNWARE_API_KEY", "...")); hint(["Get one at https://runware.ai — instant signup, pay-per-use (~$0.13–0.16 per scene-second)."]); }

// ElevenLabs — music + foley
if (process.env.ELEVEN_API_KEY) ok("ELEVEN_API_KEY set (music + paper foley)");
else { blocking++; bad("ELEVEN_API_KEY not set (music + foley)"); hint(setVar("ELEVEN_API_KEY", "...")); hint(["Key: elevenlabs.io → Profile → API key (same key as the Audio skill)."]); }

// ffmpeg + ffprobe
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const ffprobe = process.env.FFPROBE || "ffprobe";
if (runnable(ffmpeg, ["-version"]) && runnable(ffprobe, ["-version"])) ok("ffmpeg + ffprobe");
else {
  blocking++; bad("ffmpeg / ffprobe not found on PATH");
  hint(OS === "mac" ? ["brew install ffmpeg"]
     : OS === "win" ? ["winget install Gyan.FFmpeg   (reopen the terminal)", "or set FFMPEG / FFPROBE env vars to the full .exe paths"]
     : ["sudo apt install ffmpeg"]);
}

// Gemini (optional QA)
if (process.env.GEMINI_API_KEY) ok("GEMINI_API_KEY set (optional final QA)");
else warn("GEMINI_API_KEY not set — the optional QA pass (verify.mjs) will be skipped");

console.log("");
if (blocking === 0) console.log(`${C.g}${C.b}All set.${C.x} Ask Claude: "use the papercuts skill to make a 40s collage explainer about …"`);
else console.log(`${C.y}${C.b}${blocking} thing(s) to fix above.${C.x} Then run ${C.b}node setup.mjs${C.x} again.`);
console.log("");
process.exit(blocking === 0 ? 0 : 1);
