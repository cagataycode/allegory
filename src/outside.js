import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { Sky } from "three/addons/objects/Sky.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { fbm, rand, ramp } from "./util.js";

export const POOL = new THREE.Vector3(0, 0.03, -6);
// Monolith: thickness, width and height in the ratio 1 : 4 : 9.
export const MONOLITH = { pos: new THREE.Vector3(0, 0, -30), w: 2, h: 4.5, d: 0.5 };
export const ALIGN_EYE = new THREE.Vector3(0, 0.6, -18);

const SKY_R = 480;
const up = new THREE.Vector3(0, 1, 0);

/** Unit direction at a given elevation and azimuth (radians, 0 = towards -z). */
function dirFrom(elev, azim) {
  return new THREE.Vector3(Math.sin(azim) * Math.cos(elev), Math.sin(elev), -Math.cos(azim) * Math.cos(elev));
}

export function createOutside(renderer) {
  const scene = new THREE.Scene();
  // low night mist that thins and warms at sunrise (sky, stars, sun and moon ignore it)
  const mist = new THREE.FogExp2(0x0b1120, 0.016);
  scene.fog = mist;
  const nightMist = new THREE.Color(0x0b1120), dawnMist = new THREE.Color(0x6b4a34);

  // ---------- sky ----------
  // Physically based daylight (Preetham scattering) on top of a dim night gradient.
  // The same material is rendered into an environment map, so everything outside
  // is lit, and the monolith reflects, by the sky as it actually is at that moment.
  const skyMat = makeSkyMaterial();
  const skyUniforms = skyMat.uniforms;
  const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skyMat);
  sky.scale.setScalar(SKY_R * 1.6);
  sky.frustumCulled = false;
  sky.renderOrder = -2;
  scene.add(sky);

  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skyMat);
  envSky.scale.setScalar(100);
  envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envDawn = -1;
  function refreshEnvironment(dawn) {
    if (Math.abs(dawn - envDawn) < 0.015) return;
    envDawn = dawn;
    const next = pmrem.fromScene(envScene, 0, 0.1, 1000);
    scene.environment = next.texture;
    envRT?.dispose();
    envRT = next;
  }

  // ---------- stars ----------
  const N = 2600;
  const starPos = new Float32Array(N * 3);
  const starCol = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = rand(i * 2.1), v = rand(i * 3.7 + 1);
    const elev = Math.asin(0.02 + 0.98 * u);
    const d = dirFrom(elev, v * Math.PI * 2).multiplyScalar(SKY_R);
    starPos.set([d.x, d.y, d.z], i * 3);
    const b = 0.4 + 1.6 * Math.pow(rand(i * 5.3), 6);
    starCol.set([b, b * 0.97, b * (0.9 + 0.2 * rand(i))], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -1;
  scene.add(stars);

  // ---------- moon and sun ----------
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(7, 32, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.5), fog: false }),
  );
  scene.add(moon);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(13, 32, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 5.6, 4), fog: false }),
  );
  scene.add(sun);

  const sunLight = new THREE.DirectionalLight(0xffe2c0, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  Object.assign(sunLight.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 900 });
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight, sunLight.target);

  const moonLight = new THREE.DirectionalLight(0x9fb4ff, 0.5);
  scene.add(moonLight);
  const hemi = new THREE.HemisphereLight(0x3a4a7a, 0x0a0806, 0.12);
  scene.add(hemi);

  // ---------- ground ----------
  const groundGeo = new THREE.PlaneGeometry(900, 900, 180, 180);
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i);
    const r = Math.hypot(x, z + 15);
    const hills = fbm(x * 0.012, 0.3, z * 0.012) * 22 + fbm(x * 0.05, 1.1, z * 0.05) * 2.5;
    gp.setY(i, hills * ramp(r, 28, 110) - 0.02 * ramp(r, 0, 6));
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
    color: 0x2a2219, roughness: 1, flatShading: true,
  }));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- water ----------
  const pool = new Reflector(new THREE.CircleGeometry(3.2, 48), {
    textureWidth: Math.min(1024, innerWidth * devicePixelRatio * 0.5),
    textureHeight: Math.min(1024, innerHeight * devicePixelRatio * 0.5),
    color: 0x8a8f99,
  });
  pool.rotation.x = -Math.PI / 2;
  pool.position.copy(POOL);
  scene.add(pool);
  const rim = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 48), new THREE.MeshStandardMaterial({ color: 0x1a1510, roughness: 1 }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(POOL.x, 0.02, POOL.z);
  scene.add(rim);

  // ---------- the things themselves: trees and stones ----------
  const leaf = new THREE.MeshStandardMaterial({ color: 0x1d2a1c, roughness: 1, flatShading: true });
  const bark = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 1 });
  const treeSpots = [[-7, -12], [-10.5, -17], [-5.5, -21], [8, -13], [11, -19], [6.5, -24], [-14, -26], [15, -28]];
  for (const [x, z] of treeSpots) {
    const s = 0.8 + rand(x * z) * 0.6;
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 1.2 * s, 6), bark);
    trunk.position.y = 0.6 * s;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.9 * s, 5 * s, 7), leaf);
    crown.position.y = 3.4 * s;
    t.add(trunk, crown);
    t.position.set(x, 0, z);
    t.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    scene.add(t);
  }
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3a332b, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + rand(i) * 0.6, 0), stoneMat);
    const a = rand(i + 9) * Math.PI * 2, r = 5 + rand(i + 3) * 14;
    st.position.set(Math.cos(a) * r, 0.1, -12 + Math.sin(a) * r);
    st.rotation.set(rand(i) * 3, rand(i + 1) * 3, 0);
    st.castShadow = st.receiveShadow = true;
    scene.add(st);
  }

  // ---------- monolith ----------
  const { w, h, d } = MONOLITH;
  // eased edges catch a thin line of light; the faces mirror the sky
  const monolith = new THREE.Mesh(
    new RoundedBoxGeometry(w, h, d, 5, 0.025),
    new THREE.MeshPhysicalMaterial({
      color: 0x020202, roughness: 0.16, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.4,
    }),
  );
  monolith.position.set(MONOLITH.pos.x, h / 2, MONOLITH.pos.z);
  monolith.castShadow = monolith.receiveShadow = true;
  scene.add(monolith);

  // The alignment axis: from the low eye position over the monolith's top edge.
  const top = new THREE.Vector3(MONOLITH.pos.x, h, MONOLITH.pos.z);
  const axis = top.clone().sub(ALIGN_EYE).normalize();
  const axisElev = Math.asin(axis.y);

  return {
    scene,
    monolithTop: top,
    /** dawn: 0 night .. 1 sunrise complete. align: 0..1 moon slides onto the axis. */
    update({ dawn, align }) {
      // sun climbs from below the horizon to the axis
      const sunElev = THREE.MathUtils.lerp(-0.12, axisElev, dawn);
      const sunDir = dirFrom(sunElev, 0);
      sun.position.copy(ALIGN_EYE).addScaledVector(sunDir, SKY_R - 40);
      skyUniforms.uDawn.value = dawn;
      skyUniforms.sunPosition.value.copy(sunDir);
      skyUniforms.uLevel.value = 0.1 * ramp(dawn, 0.0, 0.35);
      refreshEnvironment(dawn);

      // moon: high and to the right at night, then directly above the sun
      const moonElev = THREE.MathUtils.lerp(0.5, axisElev + 0.17, align);
      const moonAz = THREE.MathUtils.lerp(0.28, 0, align);
      moon.position.copy(ALIGN_EYE).addScaledVector(dirFrom(moonElev, moonAz), SKY_R - 60);

      starMat.opacity = 1 - ramp(dawn, 0.1, 0.8);
      mist.color.lerpColors(nightMist, dawnMist, dawn);
      mist.density = 0.016 - 0.01 * dawn;

      sunLight.position.copy(sun.position);
      sunLight.target.position.copy(MONOLITH.pos);
      sunLight.intensity = 3.2 * ramp(dawn, 0.15, 0.9);
      moonLight.position.copy(moon.position);
      moonLight.intensity = 0.55 * (1 - ramp(dawn, 0.2, 0.9));
      hemi.intensity = 0.12 + 0.15 * dawn;
      hemi.color.setRGB(0.23 + 0.5 * dawn, 0.29 + 0.35 * dawn, 0.48 + 0.1 * dawn);
    },
  };
}

/** three's Sky shader, plus a night gradient and an overall level, so it can run from night to sunrise. */
function makeSkyMaterial() {
  const base = Sky.SkyShader;
  const uniforms = THREE.UniformsUtils.clone(base.uniforms);
  Object.assign(uniforms, { uDawn: { value: 0 }, uLevel: { value: 0 } });
  uniforms.turbidity.value = 9;
  uniforms.rayleigh.value = 2.4;
  uniforms.mieCoefficient.value = 0.006;
  uniforms.mieDirectionalG.value = 0.86;
  uniforms.sunPosition.value.set(0, -0.1, -1);
  const fragmentShader = base.fragmentShader
    .replace("uniform float mieDirectionalG;", "uniform float mieDirectionalG;\nuniform float uDawn, uLevel;")
    .replace("gl_FragColor = vec4( retColor, 1.0 );", `
      float hN = clamp(direction.y, 0.0, 1.0);
      vec3 night = mix(vec3(0.02, 0.03, 0.06), vec3(0.004, 0.006, 0.02), pow(hN, 0.45)) * (1.0 - 0.7 * uDawn);
      vec3 sky = retColor * uLevel + night;
      sky *= smoothstep(-0.25, 0.02, normalize(vWorldPosition - cameraPosition).y) * 0.85 + 0.15;
      gl_FragColor = vec4(sky, 1.0);`);
  return new THREE.ShaderMaterial({
    name: "AllegorySky", uniforms, vertexShader: base.vertexShader, fragmentShader,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
}

export { up };
