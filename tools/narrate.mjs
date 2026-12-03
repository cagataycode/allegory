// Narration for the Allegory of the Cave, rendered once with ElevenLabs and saved as
// static mp3 files. The key stays on this machine (read from ../.env); the
// page only ever plays the files.
//
//   node tools/narrate.mjs audition          one passage in every preset -> audio/auditions/
//   node tools/narrate.mjs all <preset>      every passage in one preset  -> audio/narration/
//   node tools/narrate.mjs all <preset> 12   just passage 12 again
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BEATS } from "../src/story.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/*
 * Tone is chosen in three places:
 *  - the voice: who is speaking (timbre, age, accent);
 *  - the settings: stability (lower is more expressive and varied, higher is
 *    steadier and more even), style (how strongly the voice's own manner is
 *    exaggerated), speed (0.7 to 1.2);
 *  - the model: eleven_multilingual_v2 is the steady reading voice;
 *    eleven_v3 is more theatrical and takes stage directions in [brackets].
 */
export const PRESETS = {
  // the same narrator and tone as the Myth of Er
  "oliver-grave": {
    label: "Oliver Silk · slower and graver", note: "Deep British, held steady and slowed down, for a solemn telling.",
    voice: "jfIS2w2yJi0grJZPyEsk", model: "eleven_multilingual_v2",
    settings: { stability: 0.68, similarity_boost: 0.8, style: 0.12, use_speaker_boost: true, speed: 0.85 },
  },
};

const NARRATED = BEATS.map((b, i) => ({ ...b, i })).filter((b) => b.text);
const AUDITION = NARRATED.slice(0, 2); // the opening of the den

async function key() {
  const env = await readFile(join(ROOT, ".env"), "utf8").catch(() => "");
  const line = env.split("\n").find((l) => l.startsWith("ELEVENLABS_API="));
  const k = line?.slice("ELEVENLABS_API=".length).trim().replace(/^["']|["']$/g, "");
  if (!k) throw new Error("No ELEVENLABS_API in .env at the project root.");
  return k;
}

async function speak(apiKey, preset, text, { previous, next } = {}) {
  const body = { text, model_id: preset.model, voice_settings: preset.settings };
  if (preset.model !== "eleven_v3") { // v3 does not take neighbouring text
    if (previous) body.previous_text = previous;
    if (next) body.next_text = next;
  }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${preset.voice}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`);
  return Buffer.from(await res.arrayBuffer());
}

const line = (b, preset) => (preset.direct ? preset.direct(b.text, b.i) : b.text);

async function audition(apiKey, only) {
  const dir = join(ROOT, "audio", "auditions");
  await mkdir(dir, { recursive: true });
  const text = AUDITION.map((b) => b.text).join(" ");
  for (const [name, preset] of Object.entries(PRESETS)) {
    if (only && !name.startsWith(only)) continue;
    const t = preset.direct ? AUDITION.map((b) => line(b, preset)).join(" ") : text;
    process.stdout.write(`${name} … `);
    await writeFile(join(dir, `${name}.mp3`), await speak(apiKey, preset, t));
    console.log("ok");
  }
  const rows = Object.entries(PRESETS).map(([name, p]) => `
    <section>
      <h2>${p.label}</h2>
      <p>${p.note}</p>
      <audio controls preload="none" src="${name}.mp3"></audio>
      <code>${name} · ${p.model} · ${Object.entries(p.settings).filter(([k]) => k !== "use_speaker_boost").map(([k, v]) => `${k} ${v}`).join(" · ")}</code>
    </section>`).join("");
  await writeFile(join(dir, "index.html"), `<!doctype html><meta charset="utf-8"><title>Narrator auditions</title>
<link href="https://fonts.googleapis.com/css2?family=Marcellus&family=Cormorant+Garamond:ital@0;1&display=swap" rel="stylesheet">
<style>
  body{background:#0d0b09;color:#ece7df;font-family:"Cormorant Garamond",Georgia,serif;max-width:720px;margin:48px auto;padding:0 24px;font-size:19px;line-height:1.5}
  h1,h2{font-family:Marcellus,serif;font-weight:400;letter-spacing:.18em;text-transform:uppercase}
  h1{font-size:22px} h2{font-size:15px;margin:0 0 4px} p{margin:0 0 10px;color:#b9b1a4}
  section{border-top:1px solid #2c2620;padding:22px 0} audio{width:100%} code{display:block;margin-top:8px;font-size:12px;color:#8c857b}
  blockquote{font-style:italic;color:#d8d0c2;margin:0 0 24px}
</style>
<h1>Narrator auditions</h1>
<blockquote>${text}</blockquote>${rows}`);
  console.log(`\nOpen /audio/auditions/ on the local server to listen.`);
}

async function all(apiKey, name, only) {
  const preset = PRESETS[name];
  if (!preset) throw new Error(`Unknown preset "${name}". One of: ${Object.keys(PRESETS).join(", ")}`);
  const dir = join(ROOT, "audio", "narration");
  await mkdir(dir, { recursive: true });
  const manifest = { preset: name, voice: preset.label, model: preset.model, beats: {} };
  for (const [k, b] of NARRATED.entries()) {
    const file = `${String(b.i).padStart(2, "0")}.mp3`;
    manifest.beats[b.i] = file;
    if (only !== undefined && b.i !== only) continue;
    process.stdout.write(`${b.i} ${b.cite} … `);
    const audio = await speak(apiKey, preset, line(b, preset), { previous: NARRATED[k - 1]?.text, next: NARRATED[k + 1]?.text });
    await writeFile(join(dir, file), audio);
    console.log("ok");
  }
  await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
}

const [cmd, name, only] = process.argv.slice(2);
const apiKey = await key();
if (cmd === "audition") await audition(apiKey, name);
else if (cmd === "all") await all(apiKey, name, only === undefined ? undefined : Number(only));
else console.log("usage: node tools/narrate.mjs audition | all <preset> [beat]");
