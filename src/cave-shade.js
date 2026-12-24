import * as THREE from "three";

/*
 * Light in the caves. The hero's lantern lights a warm pool around them, wall
 * torches add pools of their own, and the cave falls away into cold dark
 * beyond. It is all a shader term on each material rather than three.js
 * lights, so it adds no draw calls and looks the same at every zoom and on
 * every graphics tier. Walls, creatures and objects block the light: their
 * shadows come from two small top-down maps drawn by lantern-field.js.
 *
 * Explored tiles never go black: the far floor keeps a dim outline, and
 * creatures keep more than the stone does, so a shape at the edge of the light
 * still reads as a threat. Glowing parts (eyes, lanterns, ghosts, spell light)
 * are left alone and shine out of the dark. Town sets `amount` to 0.
 */
export const CAVE_SHADE = {
  /* Tiles of full lantern light around the hero, then the fall-off. The pool
     covers most of the default view, as the playtester who loved 1.3.19's
     even light preferred; only the far edges of the screen dim. */
  inner: 3.5,
  outer: 10,
  /* Linear light left on the stone at the far edge (about 58% perceived). */
  stone: 0.3,
  /* Creatures, the hero and loot keep more, so silhouettes stay readable. */
  figure: 0.55,
  /* Lantern warmth near the hero; cool blue-grey in the dark. */
  warm: [1.0, 0.8, 0.56],
  /* With the brighter far floor a strong blue read as moonlight; keep it a hint. */
  cold: [0.74, 0.83, 0.98],
};

const blank = (r, g, b, a) => {
  const map = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  map.needsUpdate = true;
  return map;
};
export const caveUniforms = {
  uCaveCenter: { value: new THREE.Vector2() },
  uCaveAmount: { value: 0 },
  uCaveReach: { value: new THREE.Vector2(CAVE_SHADE.inner, CAVE_SHADE.outer) },
  uCaveCold: { value: new THREE.Vector3(...CAVE_SHADE.cold) },
  uCaveTime: { value: 0 },
  /* Lantern visibility: R = past walls, G = past creatures and objects. */
  uLampMap: { value: blank(255, 255, 0, 255) },
  uLampRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  /* Torch light in RGB, corner shade where floor meets wall in A. */
  uGlowMap: { value: blank(0, 0, 0, 255) },
  uGlowRect: { value: new THREE.Vector4(0, 0, 1, 1) },
};

/* The lantern's reach, for tests and probes. Returns linear light on open floor. */
export function caveLight(distance, floor = CAVE_SHADE.stone, reach = CAVE_SHADE) {
  const t = Math.min(1, Math.max(0, (distance - reach.inner) / (reach.outer - reach.inner)));
  const lit = 1 - t * t * (3 - 2 * t);
  return floor + (1 - floor) * lit * lit;
}

/*
 * The key three.js uses to tell shader variants apart. Without an explicit one
 * it is the onBeforeCompile source, so a wrapper must fold the wrapped key in
 * or two differently patched materials would share one program.
 */
export function programKeyOf(material) {
  const onBeforeCompile = material.onBeforeCompile;
  return Object.prototype.hasOwnProperty.call(material, "customProgramCacheKey")
    ? material.customProgramCacheKey.bind(material)
    : () => onBeforeCompile.toString();
}

const vec3 = (v) => `vec3(${v.map((n) => n.toFixed(3)).join(", ")})`;

const VERTEX_HEAD = `#include <common>
varying vec3 vCavePos;
varying vec3 vCaveNormal;`;
const VERTEX_BODY = `#include <project_vertex>
{
  #ifdef USE_INSTANCING
    mat4 caveMatrix = modelMatrix * instanceMatrix;
  #else
    mat4 caveMatrix = modelMatrix;
  #endif
  vCavePos = (caveMatrix * vec4(transformed, 1.0)).xyz;
  // Undo the squared scale so stretched boxes keep true normals.
  vec3 caveScale = vec3(dot(caveMatrix[0].xyz, caveMatrix[0].xyz), dot(caveMatrix[1].xyz, caveMatrix[1].xyz), dot(caveMatrix[2].xyz, caveMatrix[2].xyz));
  vCaveNormal = mat3(caveMatrix) * (normal / max(caveScale, vec3(1e-8)));
}`;
const FRAGMENT_HEAD = `#include <common>
varying vec3 vCavePos;
varying vec3 vCaveNormal;
uniform vec2 uCaveCenter;
uniform vec2 uCaveReach;
uniform vec3 uCaveCold;
uniform float uCaveAmount;
uniform float uCaveTime;
uniform sampler2D uLampMap;
uniform vec4 uLampRect;
uniform sampler2D uGlowMap;
uniform vec4 uGlowRect;
/* Light reaching a point: ambient gloom, the lantern and the torches. */
vec3 caveIlluminate(vec3 at, vec3 n, float keep, float figure, out vec3 toLamp, out float lampLight) {
  // Read the maps just in front of the surface, not inside the wall behind it.
  vec2 ground = at.xz + n.xz * 0.16 * (1.0 - figure);
  vec4 glow = texture2D(uGlowMap, (ground - uGlowRect.xy) * uGlowRect.zw);
  vec2 lamp = texture2D(uLampMap, (ground - uLampRect.xy) * uLampRect.zw).rg;
  float upper = (1.0 - figure) * smoothstep(0.2, 0.34, at.y) * step(0.5, n.y);
  lamp = mix(lamp, vec2(0.72), upper);
  // Creature shadows fall on the floor and climb only a wall's foot.
  float thrown = mix(lamp.g, 1.0, max(figure, smoothstep(0.05, 0.75, at.y)));
  vec2 away = uCaveCenter - at.xz;
  float far = length(away);
  float lit = 1.0 - smoothstep(uCaveReach.x, uCaveReach.y, far);
  lit *= lit;
  toLamp = normalize(vec3(away.x, 1.25 + far * 0.3 - at.y * 0.6, away.y));
  float facing = dot(n, toLamp);
  float shape = mix(max(0.0, facing * 0.92 + 0.08), max(0.0, facing * 0.72 + 0.28), figure);
  float near = 1.62 / (1.0 + far * far * 0.016);
  lampLight = lit * mix(0.2, 1.0, lamp.r) * mix(0.12, 1.0, thrown);
  float corner = mix(glow.a, 1.0, figure * 0.7);
  vec3 gloom = uCaveCold * keep * corner * (0.82 + 0.18 * n.y);
  // Lantern light bounces: even its shadows keep a little warmth near the hero.
  vec3 bounce = ${vec3(CAVE_SHADE.warm)} * lit * 0.2 * corner;
  vec3 torch = glow.rgb * 2.2 * (0.72 + 0.28 * n.y) * corner;
  return gloom + bounce + ${vec3(CAVE_SHADE.warm)} * lampLight * shape * near * mix(1.0, corner, 0.6) + torch;
}`;

/*
 * Photo-scanned surfaces (materials.js) sampled in world space, so stone runs
 * on from tile to tile and never stretches over a scaled box. Tops map from
 * above; everything steeper maps along its own slope.
 */
const scanHead = `
uniform sampler2D uScanMap;
uniform sampler2D uScanRelief;
vec3 scanNormal;
float scanHeight;`;
const scanColour = ({ scale, relief, macro, flat }) => `#include <map_fragment>
{
  vec3 face = ${flat ? "vec3(0.0, 1.0, 0.0)" : "normalize(vCaveNormal)"};
  vec3 steep = abs(face);
  vec2 at; vec3 across;
  if (${flat ? "true" : "steep.y > 0.86"}) {
    at = vec2(vCavePos.x, -vCavePos.z);
    across = vec3(1.0, 0.0, 0.0);
  } else {
    float run = max(length(face.xz), 0.2);
    at = steep.x > steep.z
      ? vec2(-sign(face.x) * vCavePos.z, vCavePos.y / run)
      : vec2(sign(face.z) * vCavePos.x, vCavePos.y / run);
    across = normalize(vec3(face.z, 0.0, -face.x));
  }
  at *= ${scale.toFixed(4)};
  vec3 scan = texture2D(uScanMap, at).rgb;
  ${macro ? "scan *= 0.62 + 0.38 * texture2D(uScanMap, at * 0.173 + 0.37).g / 0.24;" : ""}
  diffuseColor.rgb *= scan;
  vec3 bump = texture2D(uScanRelief, at).xyz;
  scanHeight = bump.z;
  bump.xy = (bump.xy * 2.0 - 1.0) * ${relief.toFixed(2)};
  across = normalize(across - face * dot(face, across));
  scanNormal = normalize(across * bump.x + cross(face, across) * bump.y + face * sqrt(max(0.08, 1.0 - dot(bump.xy, bump.xy))));
}`;

/*
 * Light a material in the caves. `keep` is the light kept at the far edge.
 * `scan` also gives it a photo-scanned surface. Chains any onBeforeCompile the
 * material already has.
 */
export function shadeInCaves(material, keep = CAVE_SHADE.stone, scan = null) {
  if (!material || material.userData.caveShade !== undefined) return material;
  material.userData.caveShade = keep;
  const previous = material.onBeforeCompile;
  const previousKey = programKeyOf(material);
  const flat = material.isMeshBasicMaterial; // no lighting stage, so no `normal`
  const figure = keep >= CAVE_SHADE.figure ? 1 : 0;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, caveUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", VERTEX_HEAD)
      .replace("#include <project_vertex>", VERTEX_BODY);
    let fragment = shader.fragmentShader.replace("#include <common>", FRAGMENT_HEAD + (scan ? scanHead : ""));
    if (scan) {
      shader.uniforms.uScanMap = { value: scan.map };
      shader.uniforms.uScanRelief = { value: scan.reliefMap };
      fragment = fragment
        .replace("#include <map_fragment>", scanColour(scan))
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(scanNormal, 0.0)).xyz);")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (0.45 - scanHeight) * 0.22, 0.3, 1.0);");
    }
    const normal = scan ? "scanNormal" : flat ? "vec3(0.0, 1.0, 0.0)" : "transformNormalByInverseViewMatrix(normal, viewMatrix)";
    fragment = fragment.replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
      // A sharp glint can pass what the render target holds; bloom would spread it.
      gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(24.0));
      if (uCaveAmount > 0.0) {
        vec3 caveLamp; float caveLampLight;
        vec3 caveN = ${normal};
        vec3 caveTint = caveIlluminate(vCavePos, caveN, ${keep.toFixed(3)}, ${figure}.0, caveLamp, caveLampLight);
        gl_FragColor.rgb *= mix(vec3(1.0), caveTint, uCaveAmount);
        ${scan?.wet ? `// Damp stone: the lantern glints off it, brightest in the low joints.
        vec3 caveEye = normalize(cameraPosition - vCavePos);
        float wet = 1.0 - smoothstep(0.1, 0.75, scanHeight);
        float glint = pow(max(dot(caveN, normalize(caveLamp + caveEye)), 0.0), mix(14.0, 70.0, wet));
        gl_FragColor.rgb += ${vec3(CAVE_SHADE.warm)} * glint * caveLampLight * mix(0.035, 0.3, wet);` : ""}
        ${scan?.lava ? `// Molten rock glows up through the deepest joints.
        float heat = (1.0 - smoothstep(0.02, 0.3, scanHeight)) * smoothstep(0.42, 0.62, texture2D(uScanRelief, vCavePos.xz * 0.043 + 0.2).z);
        gl_FragColor.rgb += vec3(2.4, 0.5, 0.06) * heat * heat * (0.85 + 0.15 * sin(uCaveTime * 1.3 + vCavePos.x + vCavePos.z * 1.7));` : ""}
      }`,
    );
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () =>
    `${previousKey()}|cave-${keep}${scan ? `|scan-${scan.scale}-${scan.relief}-${!!scan.macro}-${!!scan.flat}-${!!scan.wet}-${!!scan.lava}` : ""}`;
  material.needsUpdate = true;
  return material;
}
