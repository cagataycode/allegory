import * as THREE from "three";

/* 3D value noise and fbm in GLSL, shared by the rock, fire and coal shaders. */
export const NOISE_GLSL = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y),
      u.z);
  }
  float fbm4(vec3 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return s / 0.9375;
  }
`;

/**
 * Rock with fine surface detail, computed in world space so no UVs are needed:
 * a bump from fbm noise, darker crevices, mineral banding and damp, glossier patches.
 * `scale` is the size of the detail (1 / metres), `bump` its strength.
 */
export function rockMaterial(color, { scale = 2.2, bump = 0.9, damp = 0.35, side = THREE.FrontSide } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, side });
  const key = `rock-${scale}-${bump}-${damp}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRockPos;")
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vec4 rockP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rockP = instanceMatrix * rockP;
        #endif
        vRockPos = (modelMatrix * rockP).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vRockPos;\n${NOISE_GLSL}
        float rockH(vec3 p) {
          float n = fbm4(p * ${scale.toFixed(3)});
          float c = 1.0 - abs(fbm4(p * ${(scale * 1.7).toFixed(3)} + 9.0) * 2.0 - 1.0); // fine ridged cracks
          return n * 0.75 - pow(c, 10.0) * 0.12;
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float rH = rockH(vRockPos);
        float rBig = vnoise(vRockPos * ${(scale * 0.12).toFixed(3)});
        float band = 0.5 + 0.5 * sin(vRockPos.y * 3.1 + rBig * 6.0);
        diffuseColor.rgb *= mix(0.55, 1.2, rH) * mix(0.85, 1.12, band) * mix(0.8, 1.1, rBig);
        float rDamp = smoothstep(0.55, 0.75, vnoise(vRockPos * ${(scale * 0.2).toFixed(3)} + 7.0)) * ${damp.toFixed(3)};
        diffuseColor.rgb *= 1.0 - 0.35 * rDamp;`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.45, rDamp);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          // Surface gradient of the height from screen-space derivatives (Mikkelsen 2010):
          // the height is evaluated once per pixel instead of four times.
          vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 dpx = dFdx(vRockPos), dpy = dFdy(vRockPos);
          vec3 r1 = cross(dpy, wn), r2 = cross(wn, dpx);
          float det = dot(dpx, r1);
          vec3 g = (dFdx(rH) * r1 + dFdy(rH) * r2) * sign(det) / max(abs(det), 1e-8);
          wn = normalize(wn - ${(bump * 0.012).toFixed(4)} * g);
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        }`);
  };
  return mat;
}

/**
 * Percentage-closer soft shadows for point lights. The fire is not a point:
 * edges near a caster are crisp and widen with distance. `shadow.radius` is
 * read as the radius of the flame in metres.
 */
export function installSoftPointShadows() {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes("pcssPointShadow")) return;
  const fn = /* glsl */ `
    float pcssPointShadow(sampler2D shadowMap, vec3 dir, float dp, float lightRadius, float near, float far, float texelY) {
      vec3 tA = normalize(cross(dir, abs(dir.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
      vec3 tB = cross(dir, tA);
      float rot = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float rRecv = dp * (far - near) + near;
      float search = lightRadius * 0.22;
      float blockSum = 0.0, blockN = 0.0;
      for (int i = 0; i < 16; i++) {
        float r = sqrt((float(i) + 0.5) / 16.0) * search;
        float a = float(i) * 2.39996323 + rot;
        float z = unpackRGBAToDepth(texture2D(shadowMap, cubeToUV(dir + (tA * cos(a) + tB * sin(a)) * r, texelY)));
        if (z < dp) { blockSum += z; blockN += 1.0; }
      }
      if (blockN < 0.5) return 1.0;
      float rBlock = (blockSum / blockN) * (far - near) + near;
      float pen = clamp(lightRadius * (rRecv - rBlock) / max(rBlock * rRecv, 1e-3), 6.0 * texelY, search);
      float s = 0.0;
      for (int i = 0; i < 24; i++) {
        float r = sqrt((float(i) + 0.5) / 24.0) * pen;
        float a = float(i) * 2.39996323 + rot;
        s += texture2DCompare(shadowMap, cubeToUV(dir + (tA * cos(a) + tB * sin(a)) * r, texelY), dp);
      }
      return s / 24.0;
    }
  `;
  const pcf = /vec2 offset = vec2\( - 1, 1 \) \* shadowRadius \* texelSize\.y;[\s\S]*?\) \* \( 1\.0 \/ 9\.0 \);/;
  if (!pcf.test(chunk)) { console.warn("soft point shadows: shader chunk not recognised, keeping PCF"); return; }
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk
    .replace("float getPointShadow(", `${fn}\n\tfloat getPointShadow(`)
    .replace(pcf, "shadow = pcssPointShadow( shadowMap, bd3D, dp, shadowRadius, shadowCameraNear, shadowCameraFar, texelSize.y );");
}
