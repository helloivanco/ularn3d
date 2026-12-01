import * as THREE from "three";

/*
 * Cave gloom: the hero's lantern lights a warm pool around them and the cave
 * falls away into cold dark beyond it. It is a shader term on each material,
 * not a light, so it costs no draw calls or shadow passes and looks the same
 * at every zoom and on every graphics tier. Explored tiles never go black: the
 * far floor keeps a dim outline, and creatures keep more than the stone does,
 * so a shape at the edge of the light still reads as a threat. Glowing parts
 * (eyes, lanterns, ghosts, spell light) are left alone and shine out of the
 * dark. Town sets `amount` to 0 and is untouched.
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
  warm: [0.96, 0.87, 0.72],
  /* With the brighter far floor a strong blue read as moonlight; keep it a hint. */
  cold: [0.76, 0.82, 0.93],
};

export const caveUniforms = {
  uCaveCenter: { value: new THREE.Vector2() },
  uCaveAmount: { value: 0 },
  uCaveReach: { value: new THREE.Vector2(CAVE_SHADE.inner, CAVE_SHADE.outer) },
};

/* Same curve as the shader, for tests and probes. Returns linear light. */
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

/*
 * Add the gloom to a material. `floor` is the light kept at the far edge.
 * Chains any onBeforeCompile the material already has (rim light, world UVs).
 */
export function shadeInCaves(material, floor = CAVE_SHADE.stone) {
  if (!material || material.userData.caveShade !== undefined) return material;
  material.userData.caveShade = floor;
  const previous = material.onBeforeCompile;
  const previousKey = programKeyOf(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, caveUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vCaveGround;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        #ifdef USE_INSTANCING
          vCaveGround = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;
        #else
          vCaveGround = (modelMatrix * vec4(transformed, 1.0)).xz;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vCaveGround;
        uniform vec2 uCaveCenter;
        uniform vec2 uCaveReach;
        uniform float uCaveAmount;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        {
          float caveDistance = distance(vCaveGround, uCaveCenter);
          float caveLit = 1.0 - smoothstep(uCaveReach.x, uCaveReach.y, caveDistance);
          caveLit *= caveLit;
          vec3 caveTint = mix(${vec3(CAVE_SHADE.cold)} * ${floor.toFixed(3)}, ${vec3(CAVE_SHADE.warm)}, caveLit);
          gl_FragColor.rgb *= mix(vec3(1.0), caveTint, uCaveAmount);
        }`,
      );
  };
  material.customProgramCacheKey = () => `${previousKey()}|cave-${floor}`;
  material.needsUpdate = true;
  return material;
}
