#!/usr/bin/env node
// Voice-over for a papercuts explainer, plus the timing every later step follows.
//
//   node voice.mjs --project project.json [--engine auto|eleven|gemini] [--force]
//   node voice.mjs --project project.json --retime     rebuild timing/captions from the saved recording (free)
//   After voicing, the shared voice check (scripts/voicecheck) listens back: written / heard / fix, one retake of the
//   narration if it fails, polish, and exit 2 if it still fails. --no-check skips it. animate.mjs refuses unchecked audio.
//
// Writes  build/voice/narration.(mp3|wav)  and  build/timing.json:
//   scenes[]   start/end of every scene in final-video seconds (scene length follows the narration)
//   captions[] short caption chunks with their own start/end, for burned-in captions
//
// Engines
//   eleven  Eleven v4 with /with-timestamps (character timing). Uses the official ElevenLabs CLI when it
//           is installed and signed in (`elevenlabs auth login`), else the API with ELEVENLABS_API_KEY
//           (the old ELEVEN_API_KEY also works). Hebrew needs eleven_v4.
//   gemini  Gemini 3.8 Flash TTS with GEMINI_API_KEY. No subscription needed (free tier exists).
//           One request per scene, so timing comes from each scene's measured length.
//   auto    eleven if connected, else gemini.
//
// project.json "voice" block (all optional):
//   { "engine": "auto", "voice_id": "JBFqnCBsd6RMkjVDRZzb", "stability": 0.5, "similarity": 0.8,
//     "gemini_voice": "Charon", "gemini_model": "gemini-3.8-flash-tts", "style": "warm, clear explainer narrator",
//     "gap": 0.45 }
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs, die, loadProject, P, elevenCli, runCli, call, sh, dur } from "./lib.mjs";

const A = parseArgs();
const proj = loadProject(A.project);
const V = { engine: "auto", voice_id: "JBFqnCBsd6RMkjVDRZzb", stability: 0.5, similarity: 0.8, gemini_voice: "Charon", gemini_model: "gemini-3.8-flash-tts", style: "warm, clear, friendly explainer narrator, natural pace", gap: 0.45, ...(proj.voice || {}) };
const engineArg = A.engine || V.engine;
const INTRO = proj.intro ?? 0;             // blank paper before scene 1 (seconds); 0 = open on motion
const LEAD = proj.voiceLead ?? 0.25;       // first frame is seen this long before the first word
const TAIL = proj.tail ?? 1.0;             // last scene holds this long after the last word (2.0 lets a payoff land)
const outDir = P(proj, "voice");
fs.mkdirSync(outDir, { recursive: true });

const TAG = /\[[^\]]*\]/g;                 // Eleven v4 audio tags like [warm] are performed, never captioned
const clean = (t) => t.replace(TAG, " ").replace(/\s+/g, " ").trim();
const scenes = proj.scenes.map((s) => ({ id: s.id, say: (s.say || "").trim() }));
if (scenes.some((s) => !s.say)) die("every scene needs a \"say\" line (the narration for that beat)");

const timingFile = P(proj, "timing.json");
if (fs.existsSync(timingFile) && !A.force && !A.retime) { console.log(`exists: ${timingFile} (use --force to redo)`); process.exit(0); }

function elevenConnected() {
  const cli = elevenCli();
  if (cli) {
    const st = runCli(cli, ["auth", "status", "--format", "json"], { timeout: 30000 });
    // Signed in with `elevenlabs auth login`, or the CLI can use ELEVENLABS_API_KEY from the environment.
    if (/"logged_in"\s*:\s*true/.test(st.out) || process.env.ELEVENLABS_API_KEY) return { cli };
  }
  return process.env.ELEVENLABS_API_KEY ? { cli: null } : null;
}

// ---------------------------------------------------------------- Eleven v4 + timestamps
async function eleven(conn) {
  // One request for the whole script keeps the delivery continuous; beats are joined by a paragraph break.
  const SEP = "\n\n";
  let full = "", offs = [];
  for (const s of scenes) { if (full) full += SEP; offs.push([full.length, full.length + s.say.length]); full += s.say; }
  const body = { text: full, model_id: "eleven_v4", voice_settings: { stability: V.stability, similarity_boost: V.similarity } };
  if (proj.lang) body.language_code = proj.lang.slice(0, 2);
  let res = null, route = "";
  const saved = path.join(outDir, "alignment.json"), savedAudio = path.join(outDir, "narration.mp3");
  if (A.retime) {
    // Rebuild timing and captions from the last recording, without a new (paid) request.
    if (!fs.existsSync(saved) || !fs.existsSync(savedAudio)) die("--retime needs an earlier ElevenLabs run (build/voice/alignment.json)");
    const j = JSON.parse(fs.readFileSync(saved, "utf8"));
    if (j.text !== full) die("--retime: the script changed since the recording. Run with --force to record again.");
    res = { alignment: j.alignment, retimed: true }; route = "ElevenLabs (saved recording)";
  }
  if (!res && conn.cli) {
    const args = ["text-to-speech", "convert_with_timestamps", "--voice-id", V.voice_id, "--text", full, "--model-id", "eleven_v4",
      "--output-format", "mp3_44100_128", "--voice-settings.stability", String(V.stability), "--voice-settings.similarity-boost", String(V.similarity), "--format", "json"];
    if (body.language_code) args.push("--language-code", body.language_code);
    const r = runCli(conn.cli, args, { timeout: 300000 });
    try { res = JSON.parse(r.out); route = "elevenlabs CLI"; } catch { console.log(`  ElevenLabs CLI did not answer (${(r.err || r.out).slice(0, 160)}), trying the API`); }
  }
  if (!res) {
    if (!process.env.ELEVENLABS_API_KEY) die("ElevenLabs is not connected. Run `elevenlabs auth login`, or set ELEVENLABS_API_KEY, or use --engine gemini.");
    res = await call(`https://api.elevenlabs.io/v1/text-to-speech/${V.voice_id}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST", headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body), timeoutMs: 300000,
    });
    route = "ElevenLabs API";
  }
  const b64 = res.audio_base64 || res.audioBase64;
  const al = res.alignment || res.normalized_alignment;
  if ((!b64 && !res.retimed) || !al) die(`ElevenLabs returned no audio or no timing: ${JSON.stringify(res).slice(0, 300)}`);
  const audio = savedAudio;
  if (!res.retimed) { fs.writeFileSync(saved, JSON.stringify({ text: full, alignment: al })); fs.writeFileSync(audio, Buffer.from(b64, "base64")); }
  const st = al.character_start_times_seconds, en = al.character_end_times_seconds;
  if ((al.characters || []).length !== full.length) console.log(`  note: timing has ${al.characters.length} characters for ${full.length} in the script; mapping by position`);
  const at = (i, arr) => arr[Math.min(Math.max(i, 0), arr.length - 1)];
  // Per scene: first/last spoken (non-space, non-tag) character.
  // Timing is taken from letters and digits only: pauses sit on punctuation and line breaks.
  const L = /[\p{L}\p{N}]/u;
  const firstL = (a, b) => { for (let i = a; i < b; i++) if (L.test(full[i])) return i; return a; };
  const lastL = (a, b) => { for (let i = b - 1; i >= a; i--) if (L.test(full[i])) return i; return b - 1; };
  const spans = offs.map(([a, b]) => {
    const txt = full.slice(a, b), mask = txt.replace(TAG, (m) => " ".repeat(m.length));
    return { a, b, mask, s: at(firstL(a, b), st), e: at(lastL(a, b), en) };
  });
  // Word timing for captions.
  const words = spans.map(({ a, mask }) => {
    const out = []; const re = /\S+/g; let m;
    while ((m = re.exec(mask))) { const i0 = a + m.index, i1 = i0 + m[0].length; out.push({ w: m[0], s: at(firstL(i0, i1), st), e: at(lastL(i0, i1), en) }); }
    return out;
  });
  return { audio, route, spans, words };
}

// ---------------------------------------------------------------- Gemini TTS (fallback)
async function gemini() {
  if (!process.env.GEMINI_API_KEY) die("No voice engine connected. Set ELEVENLABS_API_KEY (or `elevenlabs auth login`) or GEMINI_API_KEY.");
  const parts = [];
  for (const [i, s] of scenes.entries()) {
    const body = {
      model: V.gemini_model,
      input: [{ type: "user_input", content: [{ type: "text", text: clean(s.say), annotations: [{ type: "speech_metadata", style: V.style }] }] }],
      response_format: { type: "audio", mime_type: "audio/wav", sample_rate: 24000 },
      generation_config: { speech_config: [{ voice: V.gemini_voice }] },
    };
    const res = await call("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST", headers: { "x-goog-api-key": process.env.GEMINI_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body), timeoutMs: 300000,
    });
    let b64 = res.output_audio?.data;
    if (!b64) for (const blk of [...(res.outputs || res.output || []), ...(res.steps || []).flatMap((x) => x.content || [])]) if (blk?.data) { b64 = blk.data; break; }
    if (!b64) die(`Gemini returned no audio: ${JSON.stringify(res).slice(0, 300)}`);
    const f = path.join(outDir, `part_${i}.wav`);
    fs.writeFileSync(f, Buffer.from(b64, "base64"));
    // trim leading/trailing silence so the timing is the speech itself
    const t = path.join(outDir, `part_${i}_t.wav`);
    sh(`ffmpeg -y -loglevel error -i "${f}" -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse" -ar 44100 -ac 1 "${t}"`);
    parts.push(t);
    console.log(`  scene ${s.id}: ${dur(t).toFixed(2)} s`);
  }
  const gap = path.join(outDir, "gap.wav");
  sh(`ffmpeg -y -loglevel error -f lavfi -i anullsrc=r=44100:cl=mono -t ${V.gap} "${gap}"`);
  const list = path.join(outDir, "concat.txt");
  fs.writeFileSync(list, parts.flatMap((p, i) => (i ? [gap, p] : [p])).map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));
  const audio = path.join(outDir, "narration.wav");
  sh(`ffmpeg -y -loglevel error -f concat -safe 0 -i "${list}" -c copy "${audio}"`);
  let t = 0; const spans = [], words = [];
  for (const [i, p] of parts.entries()) {
    const d = dur(p); spans.push({ s: t, e: t + d });
    // No word timing from Gemini: spread words over the scene by character count.
    const ws = clean(scenes[i].say).split(/\s+/); const total = ws.reduce((n, w) => n + w.length + 1, 0); let c = 0;
    words.push(ws.map((w) => { const s0 = t + (c / total) * d; c += w.length + 1; return { w, s: s0, e: t + (c / total) * d }; }));
    t += d + V.gap;
  }
  return { audio, route: `Gemini TTS (${V.gemini_model})`, spans, words };
}

// ---------------------------------------------------------------- run
let conn = null;
if (engineArg !== "gemini") conn = elevenConnected();
if (engineArg === "eleven" && !conn) die("ElevenLabs is not connected. Run `elevenlabs auth login` or set ELEVENLABS_API_KEY.");
const r = conn ? await eleven(conn) : await gemini();
const off = INTRO + LEAD;

// Scene windows: each cut lands just before the next line starts (up to 0.3 s early, never before the last word ends).
const sc = r.spans.map((sp, i) => ({ id: scenes[i].id, speechStart: +(sp.s + off).toFixed(3), speechEnd: +(sp.e + off).toFixed(3) }));
sc.forEach((s, i) => {
  s.start = i === 0 ? INTRO : +(s.speechStart - Math.min(0.3, (s.speechStart - sc[i - 1].speechEnd) / 2)).toFixed(3);
});
sc.forEach((s, i) => { s.end = i < sc.length - 1 ? sc[i + 1].start : +(s.speechEnd + TAIL).toFixed(3); s.length = +(s.end - s.start).toFixed(3); });

// Caption chunks: split at punctuation into clauses, then each clause into balanced chunks of at most
// maxWords words / maxChars characters, never across a scene. Balanced chunks avoid one-word orphans.
const MAXW = proj.captions?.maxWords || 5, MAXC = proj.captions?.maxChars || 28;
const captions = [];
r.words.forEach((ws, i) => {
  const clauses = []; let cur = [];
  for (const w of ws) { cur.push(w); if (/[.,!?;:\u05c3]$/.test(w.w)) { clauses.push(cur); cur = []; } }
  if (cur.length) clauses.push(cur);
  // glue a one-word clause onto its neighbour when it fits
  const fits = (c) => c.length <= MAXW && c.map((x) => x.w).join(" ").length <= MAXC;
  for (let k = 0; k < clauses.length; k++) {
    if (clauses[k].length !== 1 || clauses.length < 2) continue;
    if (k + 1 < clauses.length && fits([...clauses[k], ...clauses[k + 1]])) clauses.splice(k, 2, [...clauses[k], ...clauses[k + 1]]);
    else if (k > 0 && fits([...clauses[k - 1], ...clauses[k]])) { clauses.splice(k - 1, 2, [...clauses[k - 1], ...clauses[k]]); k--; }
  }
  for (const cl of clauses) {
    const chars = cl.map((x) => x.w).join(" ").length;
    const n = Math.max(Math.ceil(cl.length / MAXW), Math.ceil(chars / MAXC));
    const per = Math.ceil(cl.length / n);
    for (let k = 0; k < cl.length; k += per) {
      const c = cl.slice(k, k + per);
      captions.push({ scene: sc[i].id, text: c.map((x) => x.w).join(" "), start: +(c[0].s + off).toFixed(3), end: +(c[c.length - 1].e + off).toFixed(3) });
    }
  }
});
// Hold each caption until the next one starts (inside its scene), so they never flicker off mid-line.
// The first caption of a scene appears with the picture (not after it), so short openers stay readable.
captions.forEach((c, k) => { if (k === 0 || captions[k - 1].scene !== c.scene) c.start = +Math.min(c.start, sc.find((s) => s.id === c.scene).start + 0.3).toFixed(3); });
// Every caption stays up at least 0.9 s: a very short chunk delays the next one a little (never past its own words).
captions.forEach((c, k) => { const n = captions[k + 1]; if (n && n.scene === c.scene && n.start - c.start < 0.9) n.start = +Math.max(n.start, Math.min(c.start + 0.9, n.end - 0.6)).toFixed(3); });
captions.forEach((c, k) => { const n = captions[k + 1]; const sEnd = sc.find((s) => s.id === c.scene).end - 0.15; c.end = +(n && n.scene === c.scene ? n.start : Math.min(c.end + 0.6, sEnd)).toFixed(3); });

const voiceLen = dur(r.audio);
const total = +(sc[sc.length - 1].end + (proj.outro ?? 1.2)).toFixed(3);
const timing = { engine: r.route, audio: r.audio, voiceOffset: off, voiceLength: +voiceLen.toFixed(3), intro: INTRO, outro: proj.outro ?? 1.2, total, scenes: sc, captions };
fs.writeFileSync(timingFile, JSON.stringify(timing, null, 2));
console.log(`voice: ${r.route} -> ${r.audio} (${voiceLen.toFixed(2)} s)`);
for (const s of sc) console.log(`  ${s.id}  ${s.start.toFixed(2)}-${s.end.toFixed(2)} s  (${s.length.toFixed(2)} s on screen)`);
console.log(`captions: ${captions.length} chunks   video length: ${total.toFixed(2)} s   -> ${timingFile}`);

// The shared voice check, before any paid step: the narration against the scenes' lines.
if (!A["no-check"]) {
  const vc = fileURLToPath(new URL("./voicecheck/vc.mjs", import.meta.url));
  const script = path.join(outDir, "script.txt");
  fs.writeFileSync(script, scenes.map((s) => s.say).join("\n") + "\n");
  const again = `"${process.execPath}" "${fileURLToPath(import.meta.url)}" --project "${path.resolve(A.project)}" --force --no-check${A.engine ? ` --engine ${A.engine}` : ""}`;
  const chk = spawnSync(process.execPath, [vc, "check", "--script", script, "--audio", r.audio, "--lang", (proj.lang || "he").slice(0, 2), "--regen", "--regen-cmd", again], { stdio: "inherit" });
  if (chk.status !== 0) {
    console.log("Fix before animating: change the word's spelling in that scene's \"say\" (the way it is said), then run voice.mjs --force again. " +
      "If the user listened and it is fine: node scripts/voicecheck/vc.mjs accept --audio " + r.audio);
    process.exit(2);
  }
}
