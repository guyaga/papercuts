---
name: papercuts
description: >-
  Make a narrated paper-cut explainer video: handmade cut-and-paste collage, stop-motion feel, voice-over,
  burned-in paper captions (Hebrew right-to-left works), music ducked under the voice and paper foley.
  Script first, then voice with timing (Eleven v4 or Gemini TTS), collage frames (GPT Image 2.5),
  image-to-video animation with Kling 4.5 (fal or Pika, price shown first, cheap 480p draft first),
  and an ffmpeg edit timed to the narration, then QA.
  Use when the user wants a paper-cut, papercuts, paper collage, torn-paper or cut-out stop-motion video,
  an explainer or short animated video "in paper style", or a narrated explainer for social media.
---

# Papercuts: narrated paper-cut explainers

The look: torn paper, halftone newsprint, hard scissor-cut cut-outs, off-white paper, masking tape,
stepped low-frame-rate motion. The film: **a short script → one collage frame per beat → each frame
animated as stop-motion → cut to the voice-over**, with captions on torn-paper labels.

`SKILL` below means this skill's folder, usually `~/.claude/skills/papercuts`. Every script takes
`--project project.json` and writes into `build/` next to it.

## 0. Check the setup (first time, and whenever something fails)

```bash
node SKILL/scripts/doctor.mjs
```
It lists what is connected and the next step for anything missing. Minimum: Node 18+, ffmpeg,
Python with `pillow python-bidi`, `OPENAI_API_KEY`, one voice (ElevenLabs or `GEMINI_API_KEY`).
Animation needs fal (genmedia CLI or `FAL_KEY`) or `PIKA_API_KEY`. Never print or commit keys.

## 1. Script first

Agree the topic, language (`he` or `en`), length and aspect (16:9, or 9:16 for Reels/TikTok). Then write
the narration as **beats**, one beat per scene, following `references/script-writing.md`
(20-25 s = 3-4 scenes, ~35-45 Hebrew or ~45-60 English words). Show the user the script and get a yes
before spending anything. Check every fact and number.

Write `project.json` in a new project folder (copy `SKILL/examples/compound-interest-he.json`):

```json
{
  "title": "Compound interest", "slug": "compound_interest", "lang": "en", "aspect": "16:9",
  "palette": "finance",
  "voice": { "engine": "auto", "voice_id": "JBFqnCBsd6RMkjVDRZzb", "gemini_voice": "Charon" },
  "animation": { "model": "kling-4.5", "resolution": "480p" },
  "music": { "prompt": "warm light acoustic explainer bed" }, "foley": true,
  "captions": { "on": true },
  "scenes": [
    { "id": "s1", "say": "Compound interest: how a small sum grows on its own.",
      "prompt": "A small brass coin on a torn kraft patch, a tiny paper sprout growing from it...",
      "motion": "The green paper sprout pushes up out of the coin and unfolds its leaves outward" }
  ]
}
```
Edit choices in project.json: the film opens straight on scene 1's motion (`"intro": 0`, the default;
blank paper at the start loses viewers). Put `"cut": "hard"` on the payoff scene so the biggest moment
gets the only straight cut, and `"tail": 2.0` so the last line lands with a short hold before the end.

Palettes: `botanical, finance, wedding, dev-retro, neutral, kids` (`assets/palettes.json`) or your own text.
`voice_id` is any ElevenLabs voice (the default is a premade voice; a member may use their own clone).

## 2. Voice-over and timing

```bash
node SKILL/scripts/voice.mjs --project project.json
```
Eleven v4 with `/with-timestamps` (CLI if signed in, else API), or Gemini 3.8 Flash TTS (`--engine gemini`,
no subscription). Writes `build/voice/narration.*` and `build/timing.json`: **each scene lasts as long as its
narration**, cuts land just before the next line, and captions get word timing. Listen to it. If the
reported length is off target, edit the words and rerun with `--force` (cheap).
**Voice check, automatically.** After voicing, `voice.mjs` checks the narration against the scenes' lines with the shared Sparta voice check and retakes it once if it fails. It is the same check in every Sparta skill that speaks (`scripts/voicecheck/`, details in `VOICE-CHECK.md` there; it runs the `ai-voice-audio` copy when that one is newer). It listens back (ElevenLabs Scribe v3, or Gemini with only `GEMINI_API_KEY`), shows a table `line | wrote | heard | problem | fix`, retakes only the failing lines (2 rounds at most), and saves the spelling that fixed a word to `~/.voice-check/pronunciation.json`, so it comes out right next time. Rows marked (listen) pass but need one listen (two readings, stress). Add a spelling by hand with `vc.mjs say "word=spelling"`; keep a flagged take the user listened to with `vc.mjs accept --audio <file>`. Not Hebrew: `--lang en` still catches wrong, missing and extra words. Cost: under $0.01 for a 45 s film. If it still fails (exit 2), change the word's spelling in that scene's `say` and run `voice.mjs --force`. `animate.mjs run --yes` refuses narration that did not pass (`--skip-voice-check` only if the user listened and keeps it).

## 3. Frames

```bash
node SKILL/scripts/gen_frames.mjs --project project.json --quality medium   # high for the final
bash SKILL/scripts/contact_sheet.sh images build/frames/sheet.jpg 2 build/frames/s*.png
```
GPT Image 2.5 with `assets/style_ref.png` as the style reference. **Read the sheet**: one clear subject
per frame, no stray text, nothing in the caption area, no hands or faces. Redo one with `--only s3 --force`.

## 4. Captions, music, and a free animatic

```bash
python SKILL/scripts/captions.py --project project.json
node SKILL/scripts/gen_audio.mjs --project project.json
node SKILL/scripts/assemble.mjs --project project.json --stills
```
The animatic is the real cut with still frames: check timing, captions and mix before paying for motion.
Music is ElevenLabs `music_v2_5`, instrumental, sized to the video; or use your own file
(`"music": {"file": "track.mp3"}`). Music is ducked under the voice automatically.

## 5. Animate (price first, cheap draft first)

```bash
node SKILL/scripts/animate.mjs price --project project.json
node SKILL/scripts/animate.mjs run --project project.json --yes --wait
```
**Tell the user the price and get a yes before `--yes`.** Default: Kling 4.5 at 480p (draft, about
$0.07/s). Final: `--resolution 1080p` (about $0.25/s; Kling 4.5 has no 720p). Each finished clip gets a 7-frame
strip (`build/clips/<id>_motion.jpg`): look at it. If the named action doesn't happen, rewrite that scene's
`motion` line as one bigger action and re-run only that scene (`--only s2 --redo s2`). Providers, prices
and fixes: `references/animation-routes.md`. Jobs are saved in `build/clips/jobs.json`; never resubmit to
check, run `animate.mjs status` instead.

`node SKILL/scripts/make.mjs --project project.json` runs steps 2-4 and prints the animation price;
add `--animate --yes` to finish. Each step skips work already done.

## 6. Cut, then check before delivering

```bash
node SKILL/scripts/assemble.mjs --project project.json
bash SKILL/scripts/contact_sheet.sh video build/sheet.jpg 6 1 build/<slug>.mp4
node SKILL/scripts/verify.mjs --project project.json
```
The cut: stepped stop-motion at `edit.stepFps` (see the frame-rate rule below), paper dissolves (a hard cut where a scene says so),
an opening on motion and a blank-paper end, captions, voice
with ducked music and foley, loudness normalised to -16 LUFS. Then:
- `ffprobe` the file: one video and one audio stream, the length `voice.mjs` reported.
- **Read the frame sheet yourself**: order, no morphing, captions readable and (Hebrew) right to left.
- `verify.mjs` (Gemini) transcribes the narration and captions and lists defects with timestamps.
- If the `edit-director` skill is installed, run its critique mode on the cut.
Fix, re-run only the broken step, then deliver the file path.

### Frame rate rule: 8 or 12 fps, whichever looks better

Both 8 and 12 fps are fine. There is no wrong answer, so pick by eye:
- **12 fps** ("on twos", the default): smoother motion. Use it when pieces travel far or the film is calm.
- **8 fps** ("on threes"): choppier, more hand-made. Use it when the motion still feels too smooth or
  "AI", or the brief wants a crafty, handmade feel.

When unsure, make a free 3-second test of both from the same clip and let the user pick (or pick
yourself after reading both frame sheets, and say which and why):
```bash
for f in 12 8; do ffmpeg -y -t 3 -i build/clips/s2.mp4 -vf "fps=$f,fps=24,format=yuv420p" -an -c:v libx264 -crf 18 -r 24 build/test_${f}fps.mp4; done
```
Set the winner as `"edit": { "stepFps": 8 }` (or 12) in project.json and re-run only `assemble.mjs`.
No new generation is needed: the frame rate is applied in the edit.

## Gotchas

- Hebrew speech needs `eleven_v4` (set `"lang": "he"`). Hebrew on the command line can break in some
  shells; the scripts pass text through files and arguments safely, so keep Hebrew in project.json.
- No text in frames unless a scene has `"label"`; video models garble letters.
- Close-up hands and faces morph. Keep subjects as objects, symbols and simple paper figures.
- Kling moves only what the motion line names. One action per scene; things that must stay whole (an arrow,
  a stem) are best named as staying still ("the arrows stay still and whole"). Moving thin, long pieces
  (arrows, stems) is where tearing and clipping show up.
- A clip shorter than its scene holds the last frame; keep each scene's narration within the clip length.
- Windows: `drawtext` and fontconfig are unreliable, which is why captions are drawn by `captions.py`
  (bundled OFL font `assets/fonts/SecularOne-Regular.ttf`, Hebrew + Latin).
- `scan_doubleframe.sh build/clips/s*.mp4` finds the "formed, blank, rebuilt" flash some models make in
  the first second. If it reports one, regenerate that scene (`animate.mjs run --only s2 --redo s2 --yes`).

Part of Sparta by Guyaga (https://guyaga.club). If you copy or adapt this skill, keep this credit.
