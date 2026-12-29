# Writing the explainer script

The script comes first. Frames, scene lengths, captions and music all follow it.

## Length and pace

| Video | Scenes | Spoken words (English) | Spoken words (Hebrew) |
|---|---|---|---|
| 20-25 s | 3-4 | 45-60 | 35-45 |
| 30-40 s | 5-6 | 70-95 | 55-70 |
| 60 s | 8-10 | 140-160 | 105-120 |

Narration runs at about 2.5 English words a second and about 2 Hebrew words a second (Hebrew words carry
more per word). The finished video is the narration plus about 2.5 s of paper bookends and holds.
If `voice.mjs` reports a longer video than you want, cut words, not pauses.

## Shape: one idea, four beats

1. **Hook / name it** (scene 1). Say what this is and why it matters, in one line. This is the title card.
2. **The simple version** (scene 2). One concrete example with real numbers or a real object.
3. **The turn** (scene 3). The surprising part, the "aha". This is the line people repeat.
4. **The payoff** (last scene). What it adds up to, and one thing to do or remember.

Longer pieces repeat beats 2-3 (one more example, one more turn), never more hooks.

## Rules for each scene line (`say`)

- One scene = one beat = one picture. If a line needs two pictures, it is two scenes.
- Short sentences. One number per sentence. Round numbers the ear can hold ("about seven hundred").
- Say what each thing is the first time it appears. No jargon without a plain explanation.
- Write for the ear: read it aloud. If you run out of breath, split it.
- The picture shows, the voice explains. Don't describe the picture ("here we see a coin").
- End scene lines on a full stop, so the cut lands on a pause.
- Check every fact and every number before generating anything (the voice will say them confidently).

## Hebrew

- Write natural spoken Hebrew, not translated English. Short, direct, plural "you" (אתם) for a general audience.
- Numbers: write them as words when the voice must say them a particular way ("מאה ועשר", not 110).
- Eleven v4 is the only ElevenLabs model that speaks Hebrew. Set `"lang": "he"` in project.json.
- Captions are laid out right to left automatically (`captions.py`); keep punctuation simple.
- No nikud needed; add it only to a word the voice keeps mispronouncing.

## Delivery

- Eleven v4: tags in square brackets set the delivery, e.g. `[warm]`, `[curious]`, `[slowly]`, placed
  right before the words. They are performed, not read, and `voice.mjs` keeps them out of the captions.
  Use one or two in the whole script, not one per line.
- Gemini TTS: set the delivery once in `"voice": { "style": "warm, clear explainer narrator" }`.

## Frames from the script

For each scene write a `prompt` that shows the beat as a paper collage: one clear subject, two or three
supporting cut-outs, a simple background. Then a `motion` line: **one clear physical action**, written
the way Kling reads best, subject + action + direction, with the action in the first words:
"The big gold paper coin slides down from the top and drops into the piggy bank's slot."
Use paper-craft verbs: slides in, hops, unfolds, blows away, is torn, pops up, climbs. Avoid "peel" and
"by hand" (they bring in fingers) and "flip" for coins or faces (the far side gets invented and morphs). One main
action plus at most one small secondary move. Vague lines ("pieces gently settle", "slight wobble")
come back as near-stills. Name what must stay still and whole (a long arrow, a stem); thin pieces that
move tend to break or clip through others. Opening: the first scene should start mid-motion (no blank
paper), and the payoff scene gets `"cut": "hard"`; `animate.mjs` saves a 7-frame strip per clip so you can see whether the action happened.

- No text in the picture by default (captions carry the words, and video models garble baked letters).
  If one English label really helps, add `"label": "..."` and check the spelling on the frame sheet.
- No close-up hands (they morph in animation), no real people, no logos or brand marks.
- Leave the bottom fifth calm when captions are on; `gen_frames.mjs` asks for this automatically.
