# Papercuts: narrated paper-cut explainer videos

A Claude Code skill that makes short **explainer videos in a handmade paper-collage, stop-motion style,
with a voice-over**. You give it a topic; it writes a short script, records the narration, makes one
collage picture per beat, animates each picture as stop-motion, and cuts it all to the voice with
torn-paper captions (Hebrew right to left works), a music bed that ducks under the voice, and paper sounds.

## At a glance

- **What it makes:** a 20-30 second narrated explainer video (MP4) in a handmade paper-collage, stop-motion style, with torn-paper captions, a music bed and paper sounds.
- **Good for:** explaining one idea in a short Reel or Short (in Hebrew or English); a free animatic to test a script before paying for motion; class or course explainers; a single scene re-animated without redoing the rest.
- **Models and tools:** GPT Image 2.5 (Sunburst, Flare for drafts) for the pictures; Kling 4.5 through fal or Pika for the animation; Eleven v4 voice, ElevenLabs music and sound effects, or Gemini TTS (`gemini-3.8-flash-tts`) as the free voice option; Gemini Helium for the check; ffmpeg for the edit. Your own music file is optional.
- **What you need:** Node 18+, ffmpeg, Python 3 with `pip install pillow python-bidi`. Keys: `OPENAI_API_KEY`; ElevenLabs via `npm i -g @elevenlabs/cli && elevenlabs auth login` or `ELEVENLABS_API_KEY` (or a free `GEMINI_API_KEY` for voice); fal via `irm https://genmedia.sh/install.ps1 | iex` (Windows) or `curl -fsSL https://genmedia.sh/install | sh`, then `genmedia setup`, or `FAL_KEY`; or Pika with `PIKA_API_KEY`. `node scripts/doctor.mjs` says what is connected.
- **Cost:** pictures about $0.05-0.20 each, voice and music a few cents, animation about $1.80 for a 25 second draft at 480p and about $6.50 at 1080p. The animatic is free, and the animation price is shown before anything is paid.
- **Time:** the free animatic comes first, in minutes; the animated draft takes longer (estimate: tens of minutes, mostly the Kling jobs).
- **Works with:** ai-voice-audio (ElevenLabs), gemini-tts, gpt2-image, kling, ai-video-analyzer, ultimate-subs-maker.
- **Voice check:** before the paid animation, the voice is heard back and compared with the script (the shared Sparta voice check): a table of written / heard / fix, retakes of only the failing lines, and fixes saved to your pronunciation list for next time. Uses your ElevenLabs key (Scribe) or your Gemini key, under $0.01 a film.
- **Install:** Members: copy the install prompt from the skill's page at guyaga.club. Or by hand: `git clone https://github.com/guyaga/papercuts ~/.claude/skills/papercuts`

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

---

Made by Guy Aga for **Sparta by Guyaga**, the Hebrew-first AI club at https://guyaga.club. Members get the step-by-step video for this skill, the courses, hourly AI news and the community.
