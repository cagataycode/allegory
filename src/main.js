import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { createAudio } from "./audio.js";
import { FIRE, createCave } from "./cave.js";
import { ALIGN_EYE, POOL, createOutside } from "./outside.js";
import { BEATS, CHAPTERS, SOURCE, chapterAt } from "./story.js";
import { clamp, lerp, ramp, smooth } from "./util.js";

const $ = (id) => document.getElementById(id);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Phones and small tablets: same scene, lighter on the GPU.
const lowPower = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 900;

/* ---------- renderer ---------- */
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
// Resolution adapts to the GPU (see adaptResolution): it starts at the cap and steps down if frames run long.
const MAX_PR = Math.min(devicePixelRatio, lowPower ? 1.25 : 1.75);
const MIN_PR = Math.min(MAX_PR, 0.75);
renderer.setPixelRatio(MAX_PR);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 1200);
const cave = createCave();
const outside = createOutside(renderer);

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(cave.scene, camera);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.8, 0.55, 0.82);
composer.addPass(renderPass);

// Ambient occlusion: crevices, the foot of the walls, where bodies meet the floor.
const gtao = new GTAOPass(cave.scene, camera, 1, 1, undefined, { radius: 0.9, distanceExponent: 1.4, thickness: 1.5, scale: 1.25, samples: lowPower ? 8 : 16 });
gtao.blendIntensity = 0.9;
{ // AO is soft by nature: compute it at half resolution, the blend upsamples it
  const setSize = gtao.setSize.bind(gtao);
  gtao.setSize = (w, h) => setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
}
{ // flames and other glowing things are light, not surfaces
  const hide = gtao.overrideVisibility.bind(gtao);
  gtao.overrideVisibility = function () { hide(); this.scene.traverse((o) => { if (o.userData.noAO) o.visible = false; }); };
}
composer.addPass(gtao);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// film grain and a soft vignette, applied last (in display space)
const grain = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.05 }, uVignette: { value: 0.9 },
    uHazePos: { value: new THREE.Vector2() }, uHazeSize: { value: new THREE.Vector2(1, 1) }, uHaze: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVignette, uHaze;
    uniform vec2 uHazePos, uHazeSize; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main(){
      // heat shimmer in the column of hot air over the fire
      vec2 hd = (vUv - uHazePos) / uHazeSize;
      float m = uHaze * exp(-hd.x * hd.x * 3.0) * smoothstep(-0.15, 0.2, hd.y) * (1.0 - smoothstep(0.6, 1.6, hd.y));
      vec2 q = vUv / uHazeSize * vec2(1.0, 0.6) * 6.0 - vec2(0.0, uTime * 2.2);
      vec2 off = (vec2(vn(q), vn(q + 19.7)) - 0.5) * 0.012 * uHazeSize.x * m;
      vec4 c = texture2D(tDiffuse, vUv + off);
      float n = hash(floor(vUv * vec2(1600.0, 1000.0)) + fract(uTime * 7.0) * 91.0) - 0.5;
      c.rgb += n * uGrain;
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - uVignette * dot(d, d) * 1.4;
      gl_FragColor = c;
    }`,
});
composer.addPass(grain);

function resize() {
  // The canvas's own box (100lvh), so a phone's URL bar sliding away doesn't re-size the scene.
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 70 : 55; // portrait phones need a wider view
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// Dynamic resolution. The cave (rock shading, AO, soft fire shadows) costs several times
// what the outside does, so each keeps its own pixel ratio. Once a second, if frames have
// averaged slower than 50 fps the ratio steps down; with clear headroom it steps back up.
const quality = { cave: MAX_PR, outside: MAX_PR, key: null, time: 0, frames: 0, settle: 2 };
function setPixelRatio(pr) {
  if (renderer.getPixelRatio() === pr) return;
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  resize();
}
function adaptResolution(rawDt, key) {
  if (document.hidden || rawDt > 0.25) return; // background throttling, or a hitch, says nothing about the GPU
  quality.time += rawDt;
  quality.frames++;
  if (quality.time < 1) return;
  const avg = quality.time / quality.frames;
  quality.time = quality.frames = 0;
  if (quality.settle > 0) { quality.settle--; return; } // let a change (or the scene's first shaders) settle
  const pr = quality[key];
  const next = avg > 1 / 50 ? Math.max(MIN_PR, pr - 0.25) : avg < 1 / 80 ? Math.min(MAX_PR, pr + 0.25) : pr;
  if (next === pr) return;
  quality[key] = next;
  quality.settle = 1;
}

/* ---------- camera paths: [p, position, look target] ---------- */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const CAVE_PATH = [
  [0.0, V(0, 1.05, 0.1), V(0, 3.0, -8)],
  [0.17, V(0, 1.05, 0.1), V(0, 3.1, -8)],
  [0.215, V(0, 1.62, 0.1), V(0, 3.4, -8)],          // he stands
  [0.24, V(0, 1.62, 0.15), V(-7, 2.0, 0.6)],        // turning...
  [0.265, V(0, 1.62, 0.2), V(0, 1.2, 9)],           // ...to face the fire
  [0.285, V(1.0, 1.62, 1.9), V(-0.6, 1.9, 3.2)],    // the things themselves
  [0.31, V(1.0, 1.62, 1.9), V(-2.0, 2.8, -8)],      // he looks back at the shadows
  [0.33, V(1.0, 1.62, 2.0), V(-1.5, 2.6, -8)],
  [0.365, V(3.4, 1.7, 8.4), V(1.5, 2.2, 16)],       // dragged past the fire
  [0.41, V(0, 2.5, 14), V(0, 6.2, 32)],
  [0.47, V(0, 6.1, 29.6), V(0, 6.6, 33)],           // into the light
];
const RETURN_PATH = [
  [0.835, V(0, 6.1, 29.6), V(0, 1.5, -2)],
  [0.89, V(0, 3.2, 17), V(0, 2.2, -8)],
  [0.94, V(0.4, 2.0, 6.5), V(0, 2.6, -8)],
  [1.0, V(0, 1.35, 1.35), V(0, 2.7, -8)],           // behind the chained, beside the empty seat
];
const OUT_PATH = [
  [0.47, V(0, 1.7, 0.5), V(0, 4, -30)],
  [0.5, V(0, 2.0, -1.4), V(POOL.x, 0, POOL.z - 0.6)],  // reflections in water
  [0.54, V(0, 2.0, -1.6), V(POOL.x, 0, POOL.z - 1.2)],
  [0.555, V(-1, 1.7, -3), V(-6, 2.6, -14)],            // things themselves
  [0.585, V(1, 1.7, -4.5), V(5, 2.8, -20)],
  [0.6, V(0, 1.7, -5), V(0.6, 18, -40)],               // the night sky
  [0.63, V(0, 1.7, -5.5), V(1.6, 26, -40)],
  [0.665, ALIGN_EYE.clone().add(V(0, 0.4, 3)), V(0, 6, -60)],
  [0.71, ALIGN_EYE.clone(), V(0, 4.6, -30)],
  [0.8, ALIGN_EYE.clone().add(V(0, -0.15, -1.2)), V(0, 4.7, -30)],
];

const tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3();
function follow(path, p) {
  if (p <= path[0][0]) return [path[0][1], path[0][2]];
  for (let i = 0; i < path.length - 1; i++) {
    const [p0, a0, l0] = path[i], [p1, a1, l1] = path[i + 1];
    if (p <= p1) {
      const t = smooth((p - p0) / (p1 - p0));
      return [tmpPos.lerpVectors(a0, a1, t), tmpLook.lerpVectors(l0, l1, t)];
    }
  }
  const last = path.at(-1);
  return [last[1], last[2]];
}

/* ---------- text ---------- */
const beatsEl = $("beats");
const titleEl = beatsEl.querySelector(".title-card");
const beatEls = BEATS.map((b) => {
  if (b.kind === "title") return titleEl;
  const el = document.createElement("section");
  el.className = b.text?.length > 170 ? "beat long" : "beat";
  if (b.kind === "credits") {
    el.classList.add("credits");
    for (const [cls, line] of [["work", SOURCE.work], ["translation", SOURCE.translation], ["text-source", SOURCE.text]]) {
      const p = document.createElement("p");
      p.className = cls;
      p.textContent = line;
      el.append(p);
    }
    beatsEl.append(el);
    return el;
  }
  const p = document.createElement("p");
  p.className = "text";
  p.textContent = b.text;
  const c = document.createElement("span");
  c.className = "cite";
  c.textContent = b.cite.startsWith("VI") ? b.cite : `Republic · ${b.cite}`;
  el.append(p, c);
  beatsEl.append(el);
  return el;
});

const ticks = $("ticks");
const tickButtons = CHAPTERS.map((c) => {
  const li = document.createElement("li");
  const b = document.createElement("button");
  b.type = "button";
  b.innerHTML = `<span class="label"></span><span class="n"></span>`;
  b.querySelector(".label").textContent = c.title;
  b.querySelector(".n").textContent = c.id;
  b.setAttribute("aria-label", `Chapter ${c.id}: ${c.title}`);
  b.addEventListener("click", () => { stopAuto(); scrollToP(c.from + 0.012); });
  li.append(b);
  ticks.append(li);
  return b;
});

function scrollMax() { return document.documentElement.scrollHeight - innerHeight; }
function scrollToP(p) { scrollTo({ top: p * scrollMax(), behavior: reduceMotion ? "auto" : "smooth" }); }

/* ---------- frame ---------- */
const glare = $("glare"), veil = $("veil");
const chId = $("chapter-id"), chTitle = $("chapter-title");
let target = 0, p = 0, last = performance.now(), currentChapter = null;
// The journey always starts where the URL says, never where the browser remembers.
history.scrollRestoration = "manual";
const params = new URLSearchParams(location.search);
const startP = params.has("p") ? clamp(parseFloat(params.get("p")) || 0) : 0; // ?p=0.7 jumps to a moment
p = target = startP;
scrollTo(0, startP * scrollMax());
addEventListener("scroll", () => { target = clamp(scrollY / Math.max(scrollMax(), 1)); }, { passive: true });

/* ---------- sound and auto-play ---------- */
const audio = createAudio();
const btnSound = $("btn-sound"), btnAuto = $("btn-auto");

/* ---------- narration: one recorded clip per passage, if they have been rendered ---------- */
const narration = { clips: {}, playing: null, beat: -1 };
fetch("audio/narration/manifest.json").then((r) => (r.ok ? r.json() : null)).then((m) => {
  if (!m) return;
  for (const [i, file] of Object.entries(m.beats)) {
    const el = new Audio(`audio/narration/${file}`);
    el.preload = "auto";
    el.addEventListener("ended", () => { if (narration.playing === el) { narration.playing = null; audio.duck(false); } });
    narration.clips[i] = el;
  }
}).catch(() => {});
function stopNarration() {
  if (!narration.playing) return;
  narration.playing.pause();
  narration.playing = null;
  audio.duck(false);
}
function updateNarration() {
  const i = BEATS.findIndex((b) => b.text && p >= b.from + 0.002 && p <= b.to);
  if (i < 0 || i === narration.beat) return;
  narration.beat = i; // a new passage is on screen: its voice replaces the last
  stopNarration();
  const el = narration.clips[i];
  if (!el || !audio.on) return;
  el.currentTime = 0;
  el.play().then(() => { narration.playing = el; audio.duck(true); }).catch(() => {});
}

async function setSound(onWanted) {
  const isOn = await audio.toggle(onWanted);
  if (!isOn) stopNarration();
  narration.beat = -1; // so the passage on screen is spoken when sound comes on
  btnSound.setAttribute("aria-pressed", String(isOn));
  btnSound.querySelector(".lbl").textContent = isOn ? "Sound on" : "Sound off";
}
btnSound.addEventListener("click", () => setSound());

// Auto-play walks the journey at reading pace: slower while a passage is on screen.
const AUTO_BASE = 1 / 230; // progress per second between passages
const AUTO_READING = 0.6;  // fraction of that speed while text is visible (~13 s per passage)
let auto = false, autoP = 0;
function setAuto(onWanted) {
  auto = onWanted;
  if (auto) autoP = target >= 0.995 ? 0 : target;
  btnAuto.setAttribute("aria-pressed", String(auto));
  btnAuto.querySelector(".lbl").textContent = auto ? "Pause" : "Auto-play";
}
btnAuto.addEventListener("click", () => setAuto(!auto));
$("begin").addEventListener("click", () => { setSound(true); setAuto(true); });

// Any manual scrolling takes the wheel back.
const stopAuto = () => { if (auto) setAuto(false); };
addEventListener("wheel", stopAuto, { passive: true });
addEventListener("touchmove", stopAuto, { passive: true }); // a drag, not a tap on a button
addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", " ", "Home", "End"].includes(e.key)) stopAuto();
});

function stepAuto(dt) {
  const cur = narration.playing ? BEATS[narration.beat] : null;
  if (cur && autoP > cur.to - 0.009 && autoP < cur.to + 0.02) {
    autoP = cur.to - 0.009; // wait for the voice (even if it started late), with the text still showing
    scrollTo(0, autoP * scrollMax());
    target = autoP;
    return;
  }
  const reading = BEATS.some((b) => b.kind !== "title" && autoP >= b.from && autoP <= b.to);
  autoP = clamp(autoP + AUTO_BASE * (reading ? AUTO_READING : 1.4) * dt);
  scrollTo(0, autoP * scrollMax());
  target = autoP;
  if (autoP >= 1) setAuto(false);
}

// Each voice is panned toward the shadow it seems to come from, as heard from where we stand.
const earRight = new THREE.Vector3(), toVoice = new THREE.Vector3();
function voicePans() {
  camera.updateMatrixWorld();
  earRight.setFromMatrixColumn(camera.matrixWorld, 0);
  return cave.voices().map((v) => ({ ...v, pan: toVoice.copy(v.pos).sub(camera.position).normalize().dot(earRight) }));
}

const hazeBase = new THREE.Vector3(), hazeTop = new THREE.Vector3();
function updateHaze(inCave) {
  const u = grain.uniforms;
  camera.updateMatrixWorld();
  hazeBase.copy(FIRE).setY(0.9).project(camera);
  hazeTop.copy(FIRE).setY(2.6).project(camera);
  const visible = inCave && hazeBase.z < 1 && hazeTop.z < 1 && Math.abs(hazeBase.x) < 1.6 && Math.abs(hazeBase.y) < 1.6;
  u.uHaze.value = visible ? 1 : 0;
  if (!visible) return;
  u.uHazePos.value.set(hazeBase.x * 0.5 + 0.5, hazeBase.y * 0.5 + 0.5);
  const hgt = Math.max(0.02, (hazeTop.y - hazeBase.y) * 0.5);
  u.uHazeSize.value.set(hgt * 0.5 * innerHeight / innerWidth, hgt);
}

function frame(now) {
  const rawDt = (now - last) / 1000;
  const dt = Math.min(rawDt, 0.1);
  last = now;
  if (auto) stepAuto(dt);
  p += (target - p) * (reduceMotion ? 1 : Math.min(1, dt * 3.5));

  const inCave = p < 0.47 || p >= 0.835;
  const sceneKey = inCave ? "cave" : "outside";
  if (sceneKey !== quality.key) { quality.key = sceneKey; quality.time = quality.frames = 0; quality.settle = 1; }
  else adaptResolution(rawDt, sceneKey);
  setPixelRatio(quality[sceneKey]);
  renderPass.scene = inCave ? cave.scene : outside.scene;
  gtao.scene = renderPass.scene;
  gtao.enabled = inCave;

  // camera
  const path = p < 0.47 ? CAVE_PATH : p < 0.835 ? OUT_PATH : RETURN_PATH;
  const [pos, look] = follow(path, p);
  camera.position.copy(pos);
  if (!reduceMotion && p < 0.17) camera.position.y += Math.sin(now / 1400) * 0.01; // breathing
  camera.lookAt(look);

  // world state
  cave.update(dt, { exitGlow: ramp(p, 0.36, 0.47) });
  const dawn = ramp(p, 0.632, 0.705);
  outside.update({ dawn, align: ramp(p, 0.66, 0.73) });
  audio.update(p, dt, { fireDist: inCave ? camera.position.distanceTo(FIRE) : Infinity, dawn, voices: inCave ? voicePans() : [] });
  updateNarration();

  // exposure: the eye adapting (516a), and failing in the dark on return (516e)
  let exposure = 1.0;
  if (p > 0.24 && p < 0.33) exposure += 0.5 * ramp(p, 0.245, 0.265) * (1 - ramp(p, 0.28, 0.3)); // facing the fire
  if (p >= 0.47 && p < 0.835) exposure = lerp(4.5, 1.0, ramp(p, 0.47, 0.535)) - 0.3 * dawn;
  if (p >= 0.835) exposure = lerp(0.18, 0.75, ramp(p, 0.86, 1.0));
  renderer.toneMappingExposure = exposure;
  bloom.strength = p >= 0.47 && p < 0.835 ? lerp(0.6, 0.85, dawn) : 0.8;

  glare.style.opacity = (ramp(p, 0.4, 0.465) * (1 - ramp(p, 0.47, 0.53))).toFixed(3);
  veil.style.opacity = Math.max(1 - ramp(p, 0.015, 0.06), ramp(p, 0.8, 0.83) * (1 - ramp(p, 0.84, 0.865))).toFixed(3);

  // text
  BEATS.forEach((b, i) => {
    const edge = b.kind === "title" ? 0.012 : 0.007;
    const fadeIn = b.kind === "title" ? 1 : ramp(p, b.from, b.from + edge); // the title is there from the first frame
    const o = fadeIn * (1 - ramp(p, b.to - edge, b.to));
    const el = beatEls[i];
    el.style.opacity = o.toFixed(3);
    el.style.visibility = o > 0.001 ? "visible" : "hidden";
    const rise = ((1 - o) * 10).toFixed(1);
    if (b.kind === "credits") el.style.transform = `translate(-50%, calc(-50% + ${rise}px))`;
    else if (b.kind !== "title") el.style.transform = `translate(-50%, ${rise}px)`;
  });
  const ch = chapterAt(p);
  if (ch !== currentChapter) {
    currentChapter = ch;
    chId.textContent = ch.id;
    chTitle.textContent = ch.title;
    tickButtons.forEach((b, i) => b.setAttribute("aria-current", String(CHAPTERS[i] === ch)));
  }
  document.querySelector(".chapter").style.opacity = p < 0.045 ? "0" : "1";

  updateHaze(inCave);
  grain.uniforms.uTime.value = now / 1000;
  grain.uniforms.uGrain.value = p >= 0.47 && p < 0.835 ? 0.035 : 0.055;
  composer.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.allegory = { cave, outside, camera, renderer, composer, gtao, bloom, quality, audio, narration };
