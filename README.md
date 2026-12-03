# Allegory

Plato's allegory of the cave (*Republic* VII, 514a–517a) as a scroll-driven three.js journey,
with a nod to *2001*: a black monolith in the ratio 1 : 4 : 9, and the sun, moon and monolith
falling into line.

Everything is generated in code. There are no image or model files.

| Chapter | Passage | What happens |
|---|---|---|
| I · Shadows | 514a–515b | Chained, facing the wall; real shadow-mapped shadows of the carried figures and of the prisoners' own heads |
| II · The Turning | 515c–e | He stands, turns to the fire, sees the carried things, looks back at the shadows |
| III · The Ascent | 515e–516b | Up the ramp into a white-out; then reflections in a pool, the things themselves, the night sky |
| IV · The Sun | 516b–c, VI 508b | Sunrise behind the monolith; the moon slides onto the same axis |
| V · The Return | 516c–517a | Back down into the dark, eyes failing, to stand beside the empty seat |

**The procession** follows 514b–515b: hidden carriers walk along behind the low wall in both directions,
some in pairs, lifting vessels, statues and animals of wood, stone, clay and bronze over it. Their order
recurs but never exactly, the pattern the prisoners pride themselves on predicting (516c–d).

**Sound** is synthesised live with Web Audio: a cave drone, a fire that crackles
louder as you get close, the wordless voices of the carriers who talk, echoing so they seem to come from
the shadows (515b), wind on the ascent, a high ringing in the white-out, a glassy night shimmer,
and an open chord whose filter opens as the sun rises. **Auto-play** walks the whole journey in about
five minutes, slowing while a passage is on screen; any wheel, touch or key scroll hands control back.
"Begin · with sound" on the title card starts both.

The text is quoted from Benjamin Jowett's translation (1871, public domain); each beat carries its Stephanus number, and a closing card credits the translation. An ellipsis marks words left out, and three slips in the online copy ("a underground", "he 's", "Last of he") follow Jowett's standard reading.

**Narration** is Oliver Silk (ElevenLabs), the same narrator as the Myth of Er, reading Jowett's
text; it is rendered once to static mp3s in `audio/narration/` and played as each passage appears.
The score dips under the voice, and auto-play waits for him to finish. To re-render, put
`ELEVENLABS_API=...` in `.env` (git-ignored) and run `node tools/narrate.mjs all oliver-grave`
(add a passage number to redo just one).

## Run

```bash
python3 -m http.server 8091
```

Open `http://localhost:8091`. Add `?p=0.72` (0–1) to jump to a moment.

## Files

- `src/story.js`: chapters and text beats, with scroll ranges
- `src/main.js`: renderer, bloom, scroll engine, camera paths, exposure (the "eye adapting")
- `src/cave.js`: cave, fire, the procession of carriers, prisoners, exit
- `src/outside.js`: sky shader, stars, moon, sun, water reflection, trees, monolith, night mist
- `src/audio.js`: the procedural score, mixed by scroll position
- `tools/narrate.mjs`: renders the narration with ElevenLabs
