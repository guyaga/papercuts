// Shared helpers for the papercuts scripts. No packages needed. Node 18+.
// Keys can live in the environment, in a .env next to the skill, or in a .env in the current folder.
// The environment always wins. Key values are never printed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIN = process.platform === "win32";

export function loadEnv() {
  for (const f of [path.join(SKILL_DIR, ".env"), path.join(process.cwd(), ".env")]) {
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]]) continue;
      const v = m[2].replace(/^["']|["']$/g, "");
      if (v && !/your-|here$/i.test(v)) process.env[m[1]] = v;
    }
  }
  // ElevenLabs renamed its variable. Keep reading the old name.
  if (!process.env.ELEVENLABS_API_KEY && process.env.ELEVEN_API_KEY) process.env.ELEVENLABS_API_KEY = process.env.ELEVEN_API_KEY;
}
loadEnv();

// Simple --flag value parser. Repeated flags become arrays; bare flags become true.
export function parseArgs(argv = process.argv.slice(2)) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t.startsWith("--")) { a._.push(t); continue; }
    const k = t.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    a[k] = a[k] === undefined ? v : [].concat(a[k], v);
  }
  return a;
}

export function die(msg) { console.error(`\n[papercuts] ${msg}\n`); process.exit(1); }

// Find a CLI. Returns { cmd, pre } so it can run without a shell (safe for Hebrew and quotes).
export function findCli(name, extra = []) {
  const tries = [];
  const r = spawnSync(WIN ? "where" : "which", [name], { encoding: "utf8" });
  if (r.status === 0) tries.push(...r.stdout.split(/\r?\n/).filter(Boolean));
  tries.push(...extra);
  for (const p of tries) {
    if (!fs.existsSync(p)) continue;
    if (WIN && /\.cmd$/i.test(p)) {
      const txt = fs.readFileSync(p, "utf8");
      const m = txt.match(/"%dp0%\\([^"]+\.js)"/);
      if (m) return { cmd: process.execPath, pre: [path.join(path.dirname(p), m[1])], path: p };
      continue;
    }
    if (WIN && !/\.(exe|com)$/i.test(p) && (fs.existsSync(p + ".cmd") || fs.existsSync(p + ".exe"))) continue;
    return { cmd: p, pre: [], path: p };
  }
  return null;
}
export function runCli(cli, args, opts = {}) {
  const r = spawnSync(cli.cmd, [...cli.pre, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: opts.timeout || 180000, input: opts.input, env: { ...process.env, ...(opts.env || {}) } });
  return { code: r.status, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() || (r.error ? String(r.error.message) : "") };
}

export const genmediaCli = () => findCli("genmedia", [
  path.join(process.env.LOCALAPPDATA || "", "genmedia", "bin", "genmedia.exe"),
  path.join(os.homedir(), ".genmedia", "bin", "genmedia"),
  path.join(os.homedir(), ".local", "bin", "genmedia"),
]);
export const elevenCli = () => findCli("elevenlabs");

export function genmediaHasKey() {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".genmedia", "config.json"), "utf8"));
    return Object.entries(c).some(([k, v]) => /key/i.test(k) && v && typeof v === "string");
  } catch { return false; }
}

export async function call(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeoutMs || 180000) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { raw: t }; }
  if (!r.ok) { const e = new Error(`${r.status} ${t.slice(0, 500)}`); e.status = r.status; throw e; }
  return j;
}

export async function download(url, out) {
  const r = await fetch(url, { signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw new Error(`download failed ${r.status}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  return out;
}

export const sh = (c) => execSync(c, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }).toString().trim();
export const dur = (f) => parseFloat(sh(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${f}"`));

// ---------- the project file ----------
// project.json is the single source of truth: script beats, frames, voice, animation, output.
export function loadProject(p) {
  if (!p) die("give --project project.json");
  if (!fs.existsSync(p)) die(`project file not found: ${p}`);
  const proj = JSON.parse(fs.readFileSync(p, "utf8"));
  proj._file = path.resolve(p);
  proj._dir = path.dirname(proj._file);
  proj.lang = proj.lang || "en";
  proj.aspect = proj.aspect || "16:9";
  proj.out = path.resolve(proj._dir, proj.outDir || "build");
  if (!Array.isArray(proj.scenes) || !proj.scenes.length) die("project.json needs a scenes[] list");
  proj.scenes.forEach((s, i) => { s.id = s.id || `s${i + 1}`; });
  return proj;
}
export const P = (proj, ...parts) => path.join(proj.out, ...parts);
export const sizeFor = (aspect) => (aspect === "9:16" ? { img: "864x1536", W: 720, H: 1280 } : { img: "1536x864", W: 1280, H: 720 });
export const isRTL = (lang) => /^(he|ar|fa|ur|yi)/i.test(lang || "");
