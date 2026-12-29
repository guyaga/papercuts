# Papercuts: narrated paper-cut explainer videos

A Claude Code skill that makes short **explainer videos in a handmade paper-collage, stop-motion style,
with a voice-over**. You give it a topic; it writes a short script, records the narration, makes one
collage picture per beat, animates each picture as stop-motion, and cuts it all to the voice with
torn-paper captions (Hebrew right to left works), a music bed that ducks under the voice, and paper sounds.

## What you need

| For | What | Cost |
|---|---|---|
| Running it | Claude Code, Node 18+, ffmpeg, Python 3 with `pip install pillow python-bidi` | free |
| Pictures | An OpenAI API key (`OPENAI_API_KEY`) for GPT Image 2.5 | about $0.05-0.20 per picture |
| Voice | ElevenLabs (CLI login or `ELEVENLABS_API_KEY`), best for Hebrew; or a free Gemini key (`GEMINI_API_KEY`) | a few cents per video |
| Music + paper sounds | ElevenLabs (same login), or your own music file | a few cents |
| Animation | Kling 4.5 through fal (genmedia CLI or `FAL_KEY`) or Pika (`PIKA_API_KEY`) | about $1.80 for a 25 s draft at 480p, about $6.50 at 1080p |
| Check | A free Gemini key (`GEMINI_API_KEY`) | free tier |

You always see the animation price before anything is sent. A free "animatic" (still pictures with the
real voice, captions and music) comes first, so you can fix the script before paying for motion.

**Recommended setup (CLIs with a browser login):**
```bash
npm i -g @elevenlabs/cli && elevenlabs auth login          # voice + music
# fal, Windows PowerShell:  irm https://genmedia.sh/install.ps1 | iex
# fal, Mac/Linux:           curl -fsSL https://genmedia.sh/install | sh
genmedia setup                                              # paste a key from fal.ai/dashboard/keys
```
**Or just keys:** copy `.env.example` to `.env` and fill in what you have.

## Install

Paste this into Claude Code:

```
Install the papercuts skill: clone https://github.com/guyaga/papercuts into ~/.claude/skills/papercuts
(on Windows: %USERPROFILE%\.claude\skills\papercuts). If the folder already exists, run git pull there instead.
Then run `pip install pillow python-bidi` and `node ~/.claude/skills/papercuts/scripts/doctor.mjs`,
and tell me in plain words what is connected and what I still need to set up.
```

## First requests to try

- "Make a 25 second paper-cut explainer in Hebrew about compound interest."
- "Paper-cut explainer, English, 30 seconds, vertical for Reels: why we yawn."
- "Use the example project in the papercuts skill and make me the free animatic first."
- "Re-animate scene 3 only, it morphs." / "Now make the final at 1080p."

## How it works

1. **Script**: Claude writes 3-4 short beats (for 20-25 s) and shows them to you first.
2. **Voice**: Eleven v4 with word timing, or Gemini TTS. The narration decides how long each scene lasts.
3. **Pictures**: one paper collage per beat, in one consistent style (GPT Image 2.5 + a style reference).
4. **Animatic**: stills + voice + captions + music, free, to check timing.
5. **Animation**: Kling 4.5 (480p draft, then 1080p), through fal or Pika. Price first.
6. **Edit**: stepped 12 fps stop-motion feel, paper dissolves, captions on torn labels, ducked music.
7. **Check**: a frame sheet Claude reads, plus a Gemini pass that transcribes voice and captions.

Everything lands in a `build/` folder next to your `project.json`. Details: `SKILL.md` and `references/`.

## Updating

`git pull` in the skill folder, then run `doctor.mjs` again.

Font: Secular One, SIL Open Font License (`assets/fonts/OFL.txt`).
