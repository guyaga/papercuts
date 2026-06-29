# papercuts

Make **handmade cut-and-paste collage stop-motion videos** — explainers, branded spots,
save-the-dates, teasers — end to end. Torn paper, halftone newsprint, scissor-cut cutouts, tape,
marker scribbles, bold hand-printed labels, low stepped motion.

You plan the frames; the skill generates the collage scenes, **animates each one with ByteDance
Seedance 2.0** (locked-camera paper stop-motion), then edits everything together with ffmpeg —
paper-dissolves, blank-paper bookends, an optional logo, and a music bed + paper foley.

Each video = a **title card → N content scenes → sign-off**, ~5–6s per scene.

> This is the API-based public version. It uses **Seedance 2.0** for the animation step (a cheap,
> pay-per-use image-to-video API) instead of a browser tool — so it runs the same on macOS, Linux and
> Windows with no special subscription.

---

## What it uses

| Step | Tool | Key |
|---|---|---|
| Collage scene images | **gpt-image-2** (the *GPT Image 2* bonus / `gpt2-image` skill) | `OPENAI_API_KEY` (org-verified) |
| Animate each scene | **Seedance 2.0** via Runware | `RUNWARE_API_KEY` |
| Music + paper foley | **ElevenLabs** (the Audio skill) | `ELEVEN_API_KEY` |
| Edit / assemble | **ffmpeg + ffprobe** | on PATH |
| QA (optional) | **Gemini** | `GEMINI_API_KEY` |

---

## Install

```bash
# macOS / Linux
git clone https://github.com/guyaga/papercuts ~/.claude/skills/papercuts
cd ~/.claude/skills/papercuts
npm install
node setup.mjs     # checks every key + tool and tells you what's missing
```

```powershell
# Windows PowerShell
git clone https://github.com/guyaga/papercuts "$env:USERPROFILE\.claude\skills\papercuts"
cd "$env:USERPROFILE\.claude\skills\papercuts"
npm install
node setup.mjs
```

### Keys

```bash
export OPENAI_API_KEY=sk-...      # gpt-image-2 (organization must be verified — see the GPT Image 2 bonus)
export RUNWARE_API_KEY=...        # Seedance 2.0 — get one at runware.ai (instant, pay-per-use)
export ELEVEN_API_KEY=...         # music + foley
export GEMINI_API_KEY=...         # optional, for the final QA pass
```

(On Windows: `$env:OPENAI_API_KEY="..."`, and `setx OPENAI_API_KEY "..."` to persist.)

> **Frame generation needs the GPT Image 2 bonus** (`gpt2-image` skill) installed alongside this one —
> it provides the `gpt-image-2` runner. Install it first if you haven't.

---

## Use it (inside Claude Code)

> Use the papercuts skill to make a 40-second collage stop-motion explainer about compound interest,
> in a warm finance palette.

Claude reads `SKILL.md`, plans the frames with you, generates the scenes, animates them with Seedance,
and assembles the final video. Nothing paid runs without your OK.

## What it costs
- **Seedance** ~$0.13–0.16 per scene-second (a 7-scene / ~40s video ≈ **$5–7**).
- **gpt-image-2** a few cents per frame.
- **ElevenLabs** music + foley within your plan.

## License
MIT — see [LICENSE](./LICENSE).
