import * as THREE from "three";
import { NOISE_GLSL, installSoftPointShadows, rockMaterial } from "./shaders.js";
import { fbm, noise3, rand } from "./util.js";

installSoftPointShadows();

// Layout (metres). The prisoners face -z. Light travels fire -> puppets -> wall,
// so every shadow on the wall is computed by three.js, not painted.
export const WALL_Z = -8;
export const PARAPET_Z = 2.6;
export const PUPPET_Z = 3.2;
export const FIRE = new THREE.Vector3(0, 1.5, 9);
export const EXIT_Z = 32;
const PUPPET_SCALE = 0.9;
const FIRE_POWER = 90;

const rock = (color, opts) => rockMaterial(color, opts);
const FLAME_RADIUS = 0.08; // metres: the bright core of the fire; sets how fast shadow edges soften with distance

export function createCave() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x050302, 0.035);

  scene.add(new THREE.HemisphereLight(0x302820, 0x000000, 0.06));

  // ---------- the wall of shadows ----------
  const wallGeo = new THREE.PlaneGeometry(24, 11, 96, 44);
  displace(wallGeo, (x, y) => fbm(x * 0.35, y * 0.35, 1.7) * 0.22);
  const wall = new THREE.Mesh(wallGeo, rock(0x9c8b75));
  wall.position.set(0, 5.5, WALL_Z);
  wall.receiveShadow = true;
  scene.add(wall);

  // ---------- floor, vault, ramp, exit ----------
  const floorGeo = new THREE.PlaneGeometry(24, 42, 120, 210);
  displace(floorGeo, (x, y) => fbm(x * 0.5, y * 0.5, 3.3) * 0.07 + fbm(x * 2.5, y * 2.5, 8.1) * 0.015);
  const floor = new THREE.Mesh(floorGeo, rock(0x2b241d, { scale: 3, bump: 1.2, damp: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 13);
  floor.receiveShadow = true;
  scene.add(floor);

  const vaultGeo = new THREE.CylinderGeometry(9, 9, 40.5, 72, 60, true);
  vaultGeo.rotateX(Math.PI / 2);
  roughenRadially(vaultGeo, 0.9);
  const vault = new THREE.Mesh(vaultGeo, rock(0x4a3d31, { scale: 1.6, bump: 1.1, side: THREE.BackSide }));
  vault.position.set(0, 0, 12);
  vault.receiveShadow = true;
  scene.add(vault);

  const rampLen = Math.hypot(EXIT_Z - 1 - 12, 5);
  const rampGeo = new THREE.PlaneGeometry(6, rampLen, 30, 100);
  displace(rampGeo, (x, y) => fbm(x * 0.7, y * 0.7, 5.2) * 0.06 * (1 - (x / 3) ** 4));
  const ramp = new THREE.Mesh(rampGeo, rock(0x2f271f, { scale: 3, bump: 1.2 }));
  ramp.rotation.x = -Math.PI / 2 + Math.atan2(5, EXIT_Z - 1 - 12);
  ramp.position.set(0, 2.5, (12 + EXIT_Z - 1) / 2);
  ramp.receiveShadow = true;
  scene.add(ramp);

  const endWall = new THREE.Mesh(makeExitWall(), rock(0x3a2f25, { scale: 1.8, bump: 1.2, side: THREE.DoubleSide }));
  endWall.castShadow = endWall.receiveShadow = true;
  scene.add(endWall);
  // the ramp levels out and runs on through the mouth
  const sill = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 3.2, 12, 1, 8), rock(0x2f271f, { scale: 3 }));
  sill.position.set(0, 4.8, EXIT_Z + 0.4);
  sill.receiveShadow = true;
  scene.add(sill);

  const daylight = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 7),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.028, 0.025) }),
  );
  daylight.position.set(0, 7, EXIT_Z + 1.9);
  daylight.rotation.y = Math.PI;
  scene.add(daylight);

  const exitLight = new THREE.PointLight(0xfff1dc, 0, 30, 1.2);
  exitLight.position.set(0, 7, EXIT_Z - 1);
  scene.add(exitLight);

  // ---------- the low wall the carriers walk behind ----------
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(17, 1.1, 0.45, 34, 4, 2), rock(0x3d3229));
  displace(parapet.geometry, (x, y, z) => noise3(x * 1.3, y * 1.3, z * 1.3) * 0.05, true);
  parapet.position.set(0, 0.55, PARAPET_Z);
  parapet.castShadow = parapet.receiveShadow = true;
  scene.add(parapet);

  // ---------- fire ----------
  const fireLight = new THREE.PointLight(0xff8a3d, FIRE_POWER, 0, 1.5);
  fireLight.position.copy(FIRE);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(1024, 1024);
  fireLight.shadow.camera.near = 0.2;
  fireLight.shadow.camera.far = 45;
  fireLight.shadow.bias = -0.003;
  fireLight.shadow.radius = FLAME_RADIUS; // read as the flame's size by the soft-shadow shader
  scene.add(fireLight);

  // Light the fire throws back off the floor, and off the bright wall onto the prisoners' faces.
  const floorBounce = new THREE.PointLight(0xff7a35, 0, 16, 1.6);
  floorBounce.position.set(0, 0.25, 6.5);
  const wallBounce = new THREE.SpotLight(0xc07a48, 0, 12, 0.75, 0.9, 1.4);
  wallBounce.position.set(0, 3.2, WALL_Z + 0.4);
  wallBounce.target.position.set(0, 0.8, 1);
  scene.add(floorBounce, wallBounce, wallBounce.target);

  const stones = makeStones();
  scene.add(stones);

  const fire = makeFire();
  fire.position.set(FIRE.x, 0, FIRE.z);
  scene.add(fire);

  // ---------- the carried objects, and the men who carry them ----------
  const procession = makeProcession();
  scene.add(procession);

  // ---------- prisoners (the empty seat at x = 0 is the viewer's) ----------
  const prisoners = makePrisoners([-2.6, -1.3, 1.3, 2.6]);
  scene.add(prisoners);

  // ---------- air: dust hanging in the firelight, embers rising ----------
  const dust = makeDust();
  const embers = makeEmbers();
  scene.add(dust, embers);

  let elapsed = 0;
  return {
    scene,
    voices: () => procession.userData.voices(),
    update(dt, { exitGlow = 0 } = {}) {
      elapsed += dt;
      dust.userData.tick(elapsed);
      embers.userData.tick(dt);
      const flick = 0.82 + 0.12 * noise3(elapsed * 3.1, 0, 0) + 0.06 * noise3(elapsed * 11, 4, 0);
      fireLight.intensity = FIRE_POWER * flick;
      floorBounce.intensity = FIRE_POWER * 0.06 * flick;
      wallBounce.intensity = FIRE_POWER * 0.09 * flick;
      fireLight.position.x = FIRE.x + 0.04 * noise3(elapsed * 4, 9, 0);
      fire.userData.tick(elapsed, flick);
      procession.userData.tick(dt);
      exitLight.intensity = 60 * exitGlow;
      daylight.material.color.setRGB(0.03, 0.028, 0.025).multiplyScalar(1 + 130 * exitGlow);
      daylight.material.fog = exitGlow < 0.3;
    },
  };
}

/* ---------------- builders ---------------- */

function makeDust(count = 700) {
  const base = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    base.set([(rand(i) - 0.5) * 14, 0.2 + rand(i + 0.3) * 6, -7 + rand(i + 0.7) * 19], i * 3);
  }
  const pos = base.slice();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.03, map: glowTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"),
    color: new THREE.Color(1.2, 0.8, 0.5), transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  points.userData.tick = (t) => {
    for (let i = 0; i < count; i++) {
      const k = i * 0.37;
      pos[i * 3] = base[i * 3] + Math.sin(t * 0.07 + k) * 0.6;
      pos[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.05 + k * 1.3) * 0.35;
      pos[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.06 + k * 0.7) * 0.5;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return points;
}

function makeEmbers(count = 70) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const state = Array.from({ length: count }, (_, i) => ({ age: rand(i) * 3, life: 1, vx: 0, vy: 0, vz: 0 }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.045, map: glowTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"), vertexColors: true,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  const spawn = (s, i) => {
    s.age = 0; s.life = 1.2 + Math.random() * 2.2;
    s.vx = (Math.random() - 0.5) * 0.4; s.vz = (Math.random() - 0.5) * 0.4; s.vy = 0.6 + Math.random() * 0.9;
    pos.set([FIRE.x + (Math.random() - 0.5) * 0.4, 0.4, FIRE.z + (Math.random() - 0.5) * 0.4], i * 3);
  };
  state.forEach((s, i) => { spawn(s, i); s.age = Math.random() * s.life; });
  points.userData.tick = (dt) => {
    state.forEach((s, i) => {
      s.age += dt;
      if (s.age > s.life) spawn(s, i);
      s.vx += (Math.random() - 0.5) * dt * 1.5;
      s.vz += (Math.random() - 0.5) * dt * 1.5;
      pos[i * 3] += s.vx * dt;
      pos[i * 3 + 1] += s.vy * dt;
      pos[i * 3 + 2] += s.vz * dt;
      const fade = Math.max(0, 1 - s.age / s.life);
      col.set([3 * fade, 1.1 * fade * fade, 0.25 * fade * fade], i * 3);
    });
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };
  return points;
}

function displace(geo, fn, alongNormal = false) {
  const pos = geo.attributes.position;
  if (alongNormal) geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const d = fn(x, y, z);
    if (alongNormal) pos.setXYZ(i, x + nrm.getX(i) * d, y + nrm.getY(i) * d, z + nrm.getZ(i) * d);
    else pos.setZ(i, z + d);
  }
  geo.computeVertexNormals();
}

function roughenRadially(geo, amount) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const r = Math.hypot(v.x, v.y);
    const k = 1 + (fbm(v.x * 0.25, v.y * 0.25, v.z * 0.25) * amount) / r;
    pos.setXYZ(i, v.x * k, v.y * k, v.z);
  }
  geo.computeVertexNormals();
}

function glowTexture(inner, outer) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The far wall with the cave mouth in it: a rough funnel narrowing into a short throat. */
function makeExitWall() {
  const C = { x: 0, y: 6.9 }, RX = 2.3, RY = 1.95, OUTER = 15, THROAT = 1.6;
  const NA = 96, NS = 40;
  const pos = [];
  for (let j = 0; j <= NS; j++) {
    const s = j / NS;
    for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const wobble = 1 + 0.16 * noise3(ca * 1.6 + 4, sa * 1.6, 2.2) + 0.05 * noise3(ca * 5, sa * 5, 7);
      const rb = Math.hypot(RX * ca, RY * sa) * wobble;
      const r = rb + (OUTER - rb) * s ** 1.7;
      let x = C.x + ca * r, y = C.y + sa * r;
      if (sa < 0) y = Math.max(y, 4.95 - s * 20); // the floor of the opening stays level with the ramp
      const lip = (1 - Math.min(1, s * 4)) ** 2;
      const z = EXIT_Z + THROAT * lip - Math.abs(fbm(x * 0.3, y * 0.3, 6.1)) * 1.1 * Math.min(1, s * 5);
      pos.push(x, y, z);
    }
  }
  const idx = [];
  for (let j = 0; j < NS; j++) {
    for (let i = 0; i < NA; i++) {
      const a = j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Fallen rock along the foot of the walls, and a ring of hearth stones. */
function makeStones() {
  const group = new THREE.Group();
  const mat = rock(0x3b3128, { scale: 4, bump: 1.4 });
  const shapes = Array.from({ length: 6 }, (_, k) => {
    const g = new THREE.IcosahedronGeometry(1, 3);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const d = 1 + fbm(v.x * 1.1 + k * 3, v.y * 1.1, v.z * 1.1) * 0.45;
      v.multiplyScalar(d);
      v.y *= 0.62; // stones settle flat
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
  const place = [];
  for (let i = 0; i < 46; i++) {
    const side = rand(i * 1.3) < 0.5 ? -1 : 1;
    const x = side * (4.6 + rand(i * 2.7) * 3.6);
    const z = -6.5 + rand(i * 4.1) * 36;
    const s = 0.12 + rand(i * 5.9) ** 2.2 * 0.7;
    place.push([x, z, s]);
  }
  for (let i = 0; i < 10; i++) { // hearth ring
    const a = (i / 10) * Math.PI * 2 + rand(i) * 0.2;
    place.push([FIRE.x + Math.cos(a) * 0.82, FIRE.z + Math.sin(a) * 0.82, 0.13 + rand(i + 40) * 0.05]);
  }
  const byShape = shapes.map(() => []);
  place.forEach((pl, i) => byShape[i % shapes.length].push(pl));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  shapes.forEach((g, k) => {
    const list = byShape[k];
    const inst = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach(([x, z, s], i) => {
      q.setFromEuler(e.set(rand(x) * 0.4, rand(z) * 6.3, rand(x + z) * 0.4));
      m.compose(new THREE.Vector3(x, s * 0.25, z), q, new THREE.Vector3(s, s * (0.8 + rand(i) * 0.4), s * (0.8 + rand(i + 1) * 0.5)));
      inst.setMatrixAt(i, m);
    });
    inst.castShadow = inst.receiveShadow = true;
    group.add(inst);
  });
  return group;
}

function makeFire() {
  const group = new THREE.Group();
  const shared = { uTime: { value: 0 }, uFlick: { value: 1 } };

  // charred logs, glowing in their cracks where they meet in the middle
  const logMat = new THREE.MeshStandardMaterial({ color: 0x17100b, roughness: 0.95 });
  logMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLogPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvLogPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vLogPos;\nuniform float uTime, uFlick;\n${NOISE_GLSL}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        {
          vec2 rel = vLogPos.xz - vec2(${FIRE.x.toFixed(2)}, ${FIRE.z.toFixed(2)});
          float hot = smoothstep(0.6, 0.05, length(rel)) * smoothstep(0.3, 0.05, vLogPos.y);
          float crack = smoothstep(0.6, 0.78, vnoise(vLogPos * 16.0));
          float pulse = 0.55 + 0.45 * vnoise(vec3(vLogPos.xz * 7.0, uTime * 0.9));
          totalEmissiveRadiance += vec3(1.0, 0.26, 0.04) * (crack * 1.6 + 0.12) * hot * pulse * uFlick * 4.0;
        }`);
  };
  for (let i = 0; i < 5; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 1.05, 10, 1), logMat);
    log.rotation.set(0.18 + rand(i) * 0.1, (i / 5) * Math.PI + rand(i + 2) * 0.3, Math.PI / 2 - 0.22);
    log.position.set(Math.cos(i * 1.26) * 0.05, 0.16, Math.sin(i * 1.26) * 0.05);
    log.castShadow = false;
    group.add(log);
  }

  // bed of embers and ash
  const bed = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 48).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uTime, uFlick; varying vec3 vP; ${NOISE_GLSL}
        void main(){
          float r = length(vP.xz) / 0.85;
          float hot = 1.0 - smoothstep(0.05, 0.7, r);
          float cells = smoothstep(0.5, 0.85, vnoise(vec3(vP.xz * 24.0, 1.0)));
          float n = vnoise(vec3(vP.xz * 8.0, uTime * 0.4));
          vec3 ash = vec3(0.05, 0.045, 0.04) * (0.6 + 0.6 * vnoise(vec3(vP.xz * 40.0, 3.0)));
          vec3 glow = vec3(1.0, 0.22, 0.03) * (cells * 2.2 + 0.15) * (0.4 + 0.8 * n) * hot * uFlick * 3.0;
          gl_FragColor = vec4(ash + glow, 1.0 - smoothstep(0.75, 1.0, r));
        }`,
    }),
  );
  bed.position.y = 0.02;
  group.add(bed);

  // flames: camera-facing (about the vertical) quads with a noise-driven flame shader
  const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const flames = [
    [0, 0, 1.0, 1.9, 0.0], [0.14, 0.08, 0.7, 1.35, 3.7], [-0.15, -0.06, 0.65, 1.2, 7.1], [0.02, -0.12, 0.5, 0.9, 11.3],
  ].map(([x, z, w, h, seed]) => {
    const mesh = new THREE.Mesh(flameGeo, new THREE.ShaderMaterial({
      uniforms: { ...shared, uSize: { value: new THREE.Vector2(w, h) }, uSeed: { value: seed } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform vec2 uSize; varying vec2 vUv;
        void main(){
          vUv = uv;
          vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 toCam = cameraPosition - c; toCam.y = 0.0;
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(toCam + vec3(1e-4, 0.0, 0.0))));
          vec3 wp = c + right * position.x * uSize.x + vec3(0.0, position.y * uSize.y, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `uniform float uTime, uFlick, uSeed; varying vec2 vUv; ${NOISE_GLSL}
        void main(){
          float y = vUv.y, x = vUv.x * 2.0 - 1.0;
          float n = fbm4(vec3(x * 2.0, y * 2.8 - uTime * 2.4, uTime * 0.5 + uSeed));
          float n2 = vnoise(vec3(x * 6.0, y * 8.0 - uTime * 5.0, uSeed * 3.0));
          float xs = x + (n - 0.5) * 1.0 * y + (n2 - 0.5) * 0.18 * y;
          float width = 0.6 * pow(max(1.0 - y, 0.0), 0.7) * (0.7 + 0.6 * n);
          float body = (1.0 - smoothstep(width * 0.25, width, abs(xs))) * smoothstep(0.0, 0.08, y);
          float f = body * smoothstep(0.92, 0.3, y + (n - 0.5) * 0.6);
          float heat = f * (1.2 - y * 0.85);
          vec3 col = mix(vec3(0.8, 0.1, 0.01), vec3(1.0, 0.38, 0.05), smoothstep(0.08, 0.4, heat));
          col = mix(col, vec3(1.0, 0.78, 0.4), smoothstep(0.4, 0.78, heat));
          col = mix(col, vec3(1.0, 0.95, 0.82), smoothstep(0.78, 1.05, heat));
          float a = smoothstep(0.02, 0.35, f);
          gl_FragColor = vec4(col * a * (0.45 + 0.9 * heat * heat) * uFlick, 1.0);
        }`,
    }));
    mesh.position.set(x, 0.08, z);
    mesh.frustumCulled = false;
    mesh.userData.noAO = true;
    return mesh;
  });
  group.add(...flames);

  group.userData.tick = (t, flick = 1) => {
    shared.uTime.value = t;
    shared.uFlick.value = 0.75 + 0.35 * flick;
  };
  return group;
}

function shapeFrom(points, scale = 1) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x * scale, y * scale) : s.moveTo(x * scale, y * scale)));
  return s;
}

function circle(cx, cy, r) {
  const s = new THREE.Shape();
  s.absarc(cx, cy, r, 0, Math.PI * 2);
  return s;
}

/* ---------------- the procession (514b–515b) ----------------
 * "Men passing along the wall carrying all sorts of vessels, and statues and figures of
 * animals made of wood and stone and various materials, which appear over the wall?
 * Some of them are talking, others silent."
 *
 * The carriers stay below the wall, as marionette players stay behind their screen, so only
 * what they hold up throws a shadow. They come in along the raised way from the dark where it
 * meets the rock, lift their figure over the wall, walk it across at their own pace and lower
 * it again at the far end. They pass in both directions, some in pairs. The order of the
 * groups recurs but never exactly: noticing "which of them went before, and which followed
 * after, and which were together" (516c–d) is all the prisoners' wisdom.
 */
const ROAD_END = 8.4;    // where the raised way runs into the rock
const LIFT_HIDDEN = 7.8; // beyond this the figure is held below the wall
const LIFT_SHOWN = 6.3;  // inside this it is held up over the wall
const SHOW_Y = 1.4;      // the base of a raised figure
const WALL_TOP = 1.1;
const LANES = { 1: PUPPET_Z, [-1]: PUPPET_Z + 0.32 }; // each direction keeps to its own side
const MIN_GAP = 1.0;     // a carrier does not walk into the one ahead

function makeProcession() {
  const flat = (shapes) => new THREE.ExtrudeGeometry(shapes, { depth: 0.05, bevelEnabled: false });
  const mats = {
    wood: new THREE.MeshStandardMaterial({ color: 0x6e5a45, roughness: 0.9 }),
    darkWood: new THREE.MeshStandardMaterial({ color: 0x4e3a29, roughness: 0.85 }),
    stone: new THREE.MeshStandardMaterial({ color: 0x8b857a, roughness: 0.97 }),
    clay: new THREE.MeshStandardMaterial({ color: 0x8c4e30, roughness: 0.8 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x8c6a3c, roughness: 0.42, metalness: 0.75 }),
  };
  const lathe = (pts, segs = 18) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);

  // Each form is drawn facing right (+x) unless `faces` says otherwise.
  const forms = {
    horse: { mat: "wood", geo: flat([shapeFrom([[0.05, 0], [0.12, 0], [0.15, 0.32], [0.6, 0.32], [0.62, 0], [0.69, 0], [0.7, 0.4],
      [0.8, 0.58], [0.87, 0.8], [0.99, 0.7], [0.96, 0.63], [0.84, 0.64], [0.72, 0.54], [0.6, 0.6],
      [0.15, 0.6], [0.04, 0.55], [-0.12, 0.28], [-0.02, 0.44], [0.03, 0.36]], 0.85)]) },
    spearman: { mat: "stone", geo: flat([
      shapeFrom([[-0.13, 0], [-0.03, 0], [0, 0.4], [0.03, 0], [0.13, 0], [0.1, 0.5], [0.16, 0.88], [-0.16, 0.88], [-0.1, 0.5]], 0.8),
      circle(0, 0.8, 0.075),
      shapeFrom([[0.2, 0], [0.23, 0], [0.23, 1.15], [0.27, 1.15], [0.215, 1.32], [0.16, 1.15], [0.2, 1.15]], 0.8),
    ]) },
    walker: { mat: "stone", faces: -1, geo: flat([
      shapeFrom([[0.12, 0], [0.03, 0], [0, 0.36], [-0.03, 0], [-0.12, 0], [-0.09, 0.45], [-0.14, 0.78], [0.14, 0.78], [0.09, 0.45]], 0.75),
      circle(0, 0.7, 0.07),
    ]) },
    robed: { mat: "darkWood", geo: flat([
      shapeFrom([[-0.17, 0], [0.17, 0], [0.11, 0.42], [0.09, 0.64], [0.15, 0.68], [0.12, 0.74], [-0.12, 0.74], [-0.13, 0.64], [-0.1, 0.42]]),
      circle(0.01, 0.84, 0.075),
    ]) },
    tree: { mat: "wood", geo: flat([
      shapeFrom([[-0.04, 0], [0.04, 0], [0.04, 0.3], [-0.04, 0.3]]),
      shapeFrom([[-0.36, 0.22], [0.36, 0.22], [0, 0.82]]),
      shapeFrom([[-0.27, 0.48], [0.27, 0.48], [0, 1.02]]),
    ]) },
    bird: { mat: "darkWood", geo: flat([shapeFrom([[-0.45, 0.25], [-0.2, 0.05], [0, 0], [0.2, 0.05], [0.45, 0.25], [0.18, 0.11], [0, 0.07], [-0.18, 0.11]])]) },
    dog: { mat: "stone", geo: flat([shapeFrom([[0.02, 0], [0.08, 0], [0.1, 0.18], [0.46, 0.18], [0.48, 0], [0.54, 0], [0.56, 0.22],
      [0.62, 0.34], [0.66, 0.42], [0.78, 0.4], [0.83, 0.45], [0.74, 0.53], [0.7, 0.61], [0.66, 0.51], [0.58, 0.41],
      [0.1, 0.38], [-0.07, 0.5], [-0.03, 0.41], [0.03, 0.31]], 0.9)]) },
    amphora: { mat: "clay", geo: lathe([[0, 0], [0.08, 0], [0.1, 0.05], [0.2, 0.25], [0.21, 0.4], [0.14, 0.58],
      [0.07, 0.66], [0.07, 0.78], [0.11, 0.82], [0, 0.82]]) },
    krater: { mat: "bronze", geo: lathe([[0, 0], [0.1, 0], [0.1, 0.03], [0.05, 0.08], [0.05, 0.14], [0.2, 0.2],
      [0.26, 0.33], [0.29, 0.44], [0.25, 0.45], [0, 0.45]], 24) },
  };
  for (const f of Object.values(forms)) {
    // stand every form on its base, centred over its pole
    f.geo.computeBoundingBox();
    const b = f.geo.boundingBox;
    f.geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    f.height = (b.max.y - b.min.y) * PUPPET_SCALE;
  }

  // The groups that use the road, in their usual order.
  const GROUPS = [
    { dir: 1, spacing: 1.05, members: [{ form: "spearman", talk: true }, { form: "horse" }] }, // a man leading a horse
    { dir: 1, members: [{ form: "amphora" }] },
    { dir: -1, members: [{ form: "bird", fly: true }] },
    { dir: -1, spacing: 0.85, members: [{ form: "walker", talk: true }, { form: "robed", talk: true }] }, // two in conversation
    { dir: 1, members: [{ form: "tree" }] },
    { dir: -1, spacing: 1.2, members: [{ form: "dog" }, { form: "krater" }] },
  ];

  const group = new THREE.Group();
  const poleMat = rock(0x2a2119);
  const poleGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 6);
  let seed = 1;
  const rnd = () => rand(seed++ * 0.731 + 0.17);

  let queue = [];
  function nextGroup() {
    if (!queue.length) {
      queue = GROUPS.map((_, i) => i);
      // the order holds, but now and then two neighbours trade places or one stays away
      if (rnd() < 0.35) {
        const k = Math.floor(rnd() * (queue.length - 1));
        [queue[k], queue[k + 1]] = [queue[k + 1], queue[k]];
      }
      if (rnd() < 0.2) queue.splice(Math.floor(rnd() * queue.length), 1);
    }
    return GROUPS[queue.shift()];
  }

  const carriers = [];
  const parties = [];
  let serial = 0, nextIn = 0, time = 0;

  function spawn(spec) {
    const speed = 0.36 + rnd() * 0.22; // a slow procession, metres per second
    const party = { talkers: [], speaker: null, turn: 0, timer: 0.5 + rnd() * 2 };
    spec.members.forEach((m, k) => {
      const form = forms[m.form];
      const item = new THREE.Group();
      const mesh = new THREE.Mesh(form.geo, mats[form.mat]);
      mesh.scale.setScalar(PUPPET_SCALE); // the fire magnifies ~3x onto the wall
      mesh.castShadow = true;
      if ((form.faces ?? 1) * spec.dir < 0) mesh.rotation.y = Math.PI;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = -0.5;
      pole.castShadow = true;
      item.add(mesh, pole);
      group.add(item);
      const c = {
        id: serial++, item, party, dir: spec.dir, speed, height: form.height, fly: !!m.fly,
        x: -spec.dir * (ROAD_END + k * (spec.spacing ?? 1)), z: LANES[spec.dir],
        walk: rnd() * 2, stepLen: 0.34 + rnd() * 0.1, phase: rnd() * 6.3,
        talk: !!m.talk, speaking: false, pitch: 92 + rnd() * 70,
      };
      if (c.talk) party.talkers.push(c);
      carriers.push(c);
    });
    parties.push(party);
  }

  function converse(party, dt) {
    const { talkers } = party;
    if (!talkers.length) return;
    party.timer -= dt;
    if (party.timer > 0) return;
    if (party.speaker) {
      party.speaker.speaking = false;
      party.speaker = null;
      // a pair answer each other quickly; one alone talks now and then
      party.timer = talkers.length > 1 ? 0.3 + rnd() * 1.2 : 2 + rnd() * 5;
    } else {
      const c = talkers.length > 1 && rnd() < 0.8 ? talkers[party.turn++ % talkers.length] : talkers[0];
      c.speaking = true;
      party.speaker = c;
      party.timer = 1.0 + rnd() * 2.6;
    }
  }

  function step(dt) {
    time += dt;
    nextIn -= dt;
    if (nextIn <= 0) {
      spawn(nextGroup());
      nextIn = 3 + rnd() * 5.5; // seconds until the next group sets out
    }

    // walk, without anyone walking through the one ahead in the same lane
    for (const dir of [1, -1]) {
      const lane = carriers.filter((c) => c.dir === dir).sort((a, b) => b.x * dir - a.x * dir);
      let ahead = Infinity;
      for (const c of lane) {
        const prog = Math.min(c.x * dir + c.speed * dt, ahead - MIN_GAP);
        const moved = Math.max(0, prog - c.x * dir);
        c.x = prog * dir;
        c.walk += moved / c.stepLen;
        ahead = prog;
      }
    }

    for (const p of parties) converse(p, dt);

    for (let i = carriers.length - 1; i >= 0; i--) {
      const c = carriers[i];
      if (c.x * c.dir > ROAD_END + 0.2) {
        group.remove(c.item);
        c.speaking = false;
        carriers.splice(i, 1);
        continue;
      }
      const shown = smoothstep((LIFT_HIDDEN - Math.abs(c.x)) / (LIFT_HIDDEN - LIFT_SHOWN));
      const s = c.walk * Math.PI;                       // one half-cycle per step
      const bob = 0.022 * Math.abs(Math.sin(s));          // the figure rises a little with each step
      const drift = 0.04 * noise3(time * 0.3, c.phase, 0); // and the arm holding it tires and recovers
      const soar = c.fly ? 0.12 * Math.sin(time * 1.3 + c.phase) : 0;
      const low = Math.max(-0.1, WALL_TOP - 0.04 - c.height);
      c.item.position.set(c.x, low + (SHOW_Y - low) * shown + (bob + drift + soar) * shown, c.z);
      c.item.rotation.z = 0.03 * Math.sin(s * 0.5 + c.phase) + (c.fly ? 0.12 * Math.sin(time * 1.3 + c.phase + 1) : 0);
      c.item.rotation.x = 0.02 * Math.sin(s * 0.5 + c.phase + 2);
    }
    for (let i = parties.length - 1; i >= 0; i--) {
      if (!carriers.some((c) => c.party === parties[i])) parties.splice(i, 1);
    }
  }

  // the procession has been going on long before we arrive
  for (let i = 0; i < 400; i++) step(0.1);

  group.userData.tick = step;
  /** Talking carriers, with where their voices seem to come from: their shadow on the wall (515b). */
  group.userData.voices = () => carriers.filter((c) => c.talk).map((c) => ({
    id: c.id,
    speaking: c.speaking,
    pitch: c.pitch,
    pos: new THREE.Vector3(c.x * (FIRE.z - WALL_Z) / (FIRE.z - c.z), 2.4, WALL_Z),
  }));
  return group;
}

function smoothstep(t) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}

function makePrisoners(xs) {
  const group = new THREE.Group();
  const skin = rock(0x4b3d31);
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.5, metalness: 0.8 });

  const beam = new THREE.Mesh(new THREE.BoxGeometry(8, 0.22, 0.26), rock(0x2c2219));
  beam.position.set(0, 0.11, -0.55);
  beam.castShadow = beam.receiveShadow = true;
  group.add(beam);

  for (const x of xs) {
    const p = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 10), skin);
    torso.position.y = 0.62;
    torso.rotation.x = 0.12;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), skin);
    head.position.set(0, 1.07, -0.03);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.55), skin);
    legs.position.set(0, 0.2, -0.28);
    // shackle on the neck: they cannot turn their heads (514a)
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 16), iron);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.93, -0.02);
    p.add(torso, head, legs, collar);
    for (let k = 0; k < 4; k++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 5, 10), iron);
      link.position.set(0, 0.2 - k * 0.05, -0.45 - k * 0.04);
      link.rotation.set(k % 2 ? Math.PI / 2 : 0, 0, k % 2 ? 0 : Math.PI / 2);
      p.add(link);
    }
    p.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    p.position.set(x, 0, 0);
    p.rotation.y = (rand(x) - 0.5) * 0.12;
    group.add(p);
  }
  return group;
}
