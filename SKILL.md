---
name: papercuts
description: >-
  Create handmade cut-and-paste collage STOP-MOTION videos end to end — explainers, branded spots,
  save-the-dates, teasers. Plan frames, generate collage scene images with gpt-image-2, animate each
  one with ByteDance Seedance 2.0 (a cheap image-to-video API), then edit with ffmpeg (paper-dissolves,
  blank-paper bookends, optional logo, ElevenLabs music + paper foley) and optionally QA with Gemini.
  Use whenever the user wants a "papercuts" / paper-collage / torn-paper stop-motion animated short.
allowed-tools: Read, Write, Edit, Bash, Glob
---

# PAPERCUTS — collage stop-motion video pipeline (Seedance edition)

The look: torn paper, halftone newsprint, hard scissor-cut cutouts, off-white paper, tape, marker
scribbles, bold hand-printed labels, low stepped motion. Each video = a **title card → N content
scenes → sign-off**, ~5–6s per scene. Frame count sets length: **frames ≈ ⌈seconds / 6⌉** (40s → 7
frames, 60s → 10 frames).

The animation step uses **ByteDance Seedance 2.0** (image-to-video, via Runware) — a plain API call that
runs the same on macOS / Linux / Windows. `scripts/` holds the muscle; `assets/` holds the locked STYLE
text, palette presets, and the proven style-reference image. Default output has **no watermark** (reads
as a client deliverable); pass a logo only when the user asks.

> Prereqs (run `node setup.mjs` to check): `OPENAI_API_KEY` (gpt-image-2, org-verified) + the
> **gpt2-image** skill, `RUNWARE_API_KEY` (Seedance), `ELEVEN_API_KEY` (music/foley), `ffmpeg`/`ffprobe`
> on PATH, and optionally `GEMINI_API_KEY` (QA). Reuses the sibling `gpt2-image` skill for frame gen.

Work inside a fresh **project folder** (e.g. `./oak_compound/`). All scripts live in the skill dir;
reference them as `node <skillDir>/scripts/<script>.mjs`.

## Workflow

### 1 — Plan the frames
Agree a topic + length, then write `frames.json` in the project folder. Keep each caption short and
ALL-CAPS; describe the scene concretely (subjects + the literal caption in quotes). Frame 1 = title
card, last frame = sign-off/CTA. Pick a `palette` preset (`assets/palettes.json`: botanical, finance,
wedding, dev-retro, neutral, kids) or write raw palette text. See `examples/frames.example.json`.

### 2 — Generate the scene images (gpt-image-2)
```bash
node <skillDir>/scripts/gen_frames.mjs --frames frames.json --out scenes
```
Parallel gpt-image-2, 1536×864, high quality, using `assets/style_ref.png` for style consistency.
Skips images that already exist (`--force` to redo).

### 3 — QA the images before animating
```bash
bash <skillDir>/scripts/contact_sheet.sh images scenes/sheet.jpg 4 scenes/*.png
```
Read the sheet. **Verify every caption is spelled correctly** and the layout reads — fixing text now is
free; fixing it after animation is not. Regenerate any bad frame (tighten its prompt) before step 4.

### 4 — Animate every scene with Seedance
```bash
node <skillDir>/scripts/gen_clips.mjs --frames frames.json --scenes scenes --out raw --model full --duration 5
```
Image-to-video per scene with a **locked-camera paper stop-motion** brief (keeps the layout, colors and
ALL text; only in-place jitter/settle — no zoom or pan). Runs in parallel; `--force` to redo. It writes
each clip to `raw/<id>.mp4` **and** a ready-to-assemble `build.json` in the project folder.
- Tune motion per scene by adding a `"clipPrompt"` to that frame in `frames.json`, or override globally
  with `--prompt "..."`. Use `--model fast` for cheaper drafts (no 1080p), `full` for final.
- Cost: ~$0.13–0.16 per scene-second (a 7-scene / 5s video ≈ $5–6). Get the user's OK before running.

### 5 — Generate music + foley (sized to length)
Length ≈ `intro(0.4) + Σ(clipDur) + outro(1.6)`; clips are your `--duration` (e.g. 7×5s ≈ 37s).
```bash
node <skillDir>/scripts/gen_audio.mjs music "<mood> acoustic bed, no vocals" 38000 audio/theme.mp3
node <skillDir>/scripts/gen_audio.mjs foley "Continuous gentle paper handling foley: rustles, soft scissor cuts, taps. No music." 38000 audio/foley.mp3
```
(The generated `build.json` already points `music` → `audio/theme.mp3`, `foley` → `audio/foley.mp3`.)

### 6 — Assemble
```bash
node <skillDir>/scripts/assemble.mjs --manifest build.json
```
Paper-dissolve each clip, add blank-paper bookends, mux music + foley length-matched → `output/<slug>.mp4`.
Add `"logo": "/path/to/logo.png"` (raster PNG, bottom-right) to `build.json` only if the user wants a
watermark. (`trims` are all 0 — Seedance has no double-frame flash, so there's nothing to trim.)
If ffmpeg isn't on PATH, set `FFMPEG` / `FFPROBE` env vars to the full paths.

### 7 — QA the final (optional), then deliver
```bash
node <skillDir>/scripts/verify.mjs --video output/<slug>.mp4 --title "<title>" \
  --frames "1 title '<CAP1>'; 2 '<CAP2>'; … ; N sign-off"
```
Confirm order + spelling + clean audio (needs `GEMINI_API_KEY`). Or just read a final frame strip
(`contact_sheet.sh clips …`). Then send the video to the user.

## Gotchas
- **Get the user's OK before step 4** (Seedance is the metered cost). Any caption change ⇒ regenerate
  that frame ⇒ re-animate that clip ⇒ re-assemble.
- **Hands**: close-up fingers can morph in animation. Frame scene images to avoid close-up hands.
- **Content filters**: keep people adult/generic; vintage sepia cutouts work well for couples. Seedance's
  Runware backend rejects input images with **photoreal human faces** — keep faces collage/illustrated.
- **Text is baked into the gpt-image-2 frames** — never use ffmpeg `drawtext` (fontconfig errors).
  Seedance preserves the baked text well; verify spelling at step 3, not after.
- **Locked camera**: the default brief pins the camera. If a clip still drifts/zooms, re-run that scene
  (`--force`) or strengthen its `clipPrompt` ("absolutely no zoom, no pan, fixed framing").
- **Windows**: no `bc`/`jq` — scripts use node/`awk`. `contact_sheet.sh` needs bash (use Git Bash).

## Files
- `scripts/gen_frames.mjs` — gpt-image-2 collage frames (via the gpt2-image skill).
- `scripts/gen_clips.mjs` — **Seedance 2.0** animation per scene + writes `build.json`.
- `scripts/gen_audio.mjs` — ElevenLabs music / foley. `scripts/assemble.mjs` — ffmpeg edit/mux.
- `scripts/verify.mjs` — optional Gemini QA. `scripts/contact_sheet.sh` — frame/clip contact sheets.
- `assets/style.txt` + `palettes.json` + `style_ref.png` — the locked papercut style system.
- `examples/frames.example.json` — a worked frames.json.
