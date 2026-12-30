# Animation: Kling 4.5, prices and the draft-to-final flow

`scripts/animate.mjs` turns each frame into a clip with image-to-video. It always shows the price first
and only sends with `--yes`. Clip length follows the narration (each scene's on-screen time, rounded up).

## Model: Kling 4.5 (list prices checked 29.12.2026; `animate.mjs price` shows the current estimate)

| Resolution | Length | fal | Pika | Use it for |
|---|---|---|---|---|
| 480p (draft mode) | 3-45 s | $0.066/s | $0.066/s | the cheap draft: check the motion |
| 1080p | 3-45 s | $0.246/s | $0.246/s | the final |

A 25 s, 4-scene explainer costs about **$1.80 as a 480p draft** and about $6.50 at 1080p.

## Draft first

1. `node scripts/assemble.mjs --project project.json --stills`: a free animatic from the still frames with
   the real voice, captions and music. Fix the script, timing and captions here.
2. `animate.mjs run --yes --wait` at the default 480p: the cheap draft. Watch the motion.
3. Re-animate only the scenes that need it: `--only s3 --redo s3`.
4. Final: `--resolution 1080p`. Each resolution keeps its own jobs, so drafts are never overwritten.

## Providers (CLI first, API as the fallback)

**fal**
- CLI: Windows PowerShell `irm https://genmedia.sh/install.ps1 | iex`, Mac/Linux `curl -fsSL https://genmedia.sh/install | sh`,
  then `genmedia setup` and paste a key from https://fal.ai/dashboard/keys (add credit there first).
- API only: set `FAL_KEY` in your environment or a `.env` file.

**Pika** (no CLI)
- Get a key at https://dev.pika.art, set `PIKA_API_KEY`. `node scripts/doctor.mjs` shows your balance.

`--provider auto` (default) uses whichever is connected (fal first when both are; same price). Force one
with `--provider pika` or `--provider fal`.

## Keeping the stop-motion feel

- The prompt asks for stepped, "on twos" paper motion with a locked-off camera, and forbids morphing,
  3D and new text (see `stopMotionPrompt` in `animate.mjs`).
- `assemble.mjs` then resamples every clip to 12 fps and holds each frame twice (`edit.stepFps`), so
  even a smooth model output reads as stop-motion. Both 8 and 12 are fine (see the frame-rate rule in SKILL.md): set `"edit": { "stepFps": 8 }` for a choppier, hand-made look,
  or 24 to turn it off.
- Paper dissolves between scenes and blank-paper bookends come from the edit, not the model.

## If a clip goes wrong

- Morphing or melting: simplify the scene's `motion` to one movement, and regenerate that scene.
- Model adds text or redraws the collage: make sure the frame has no text, and keep motion small.
- Clip shorter than the scene: the edit holds its last frame. That is fine for a second, not for three.

## Images without an OpenAI API key

Members with ChatGPT and the Codex CLI can make the frames there instead: ask Codex to generate each
scene with its image tool, using `assets/style.txt`, the palette line and the scene prompt, and save them
as `build/frames/s1.png`, `s2.png`... at 16:9. Then continue from captions and animation as usual.
Check the frames on the sheet: Codex images may come back with a transparent background, so flatten
them onto the paper colour (`ffmpeg -i in.png -filter_complex "color=0xEBE7DF:s=1536x864[b];[b][0]overlay" -frames:v 1 out.png`).
