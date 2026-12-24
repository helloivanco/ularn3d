import * as THREE from "three";
import { shadeInCaves, CAVE_SHADE } from "./cave-shade.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/*
 * Sculpting kit shared by creatures, the hero and floor items.
 *
 * A model is sculpted from smooth primitives, each painted with a vertex color.
 * Parts that share a finish (skin, metal, glowing eyes, glass) are merged into
 * one mesh, so a creature costs a handful of draw calls and every model uses
 * the same few shader programs. Shading is baked into the colors (darker toward
 * the feet, lighter on top), so models keep their form without lights.
 */

const prims = new Map();
const prim = (key, make) => {
  if (!prims.has(key)) prims.set(key, make());
  return prims.get(key);
};
export const P = {
  sphere: () => prim("sphere", () => new THREE.SphereGeometry(1, 20, 14)),
  lowSphere: () => prim("lowSphere", () => new THREE.SphereGeometry(1, 10, 7)),
  gem: () => prim("gem", () => new THREE.OctahedronGeometry(1, 0)),
  facet: () => prim("facet", () => new THREE.IcosahedronGeometry(1, 0)),
  capsule: () => prim("capsule", () => new THREE.CapsuleGeometry(0.5, 1, 5, 14, 4)),
  lowCapsule: () => prim("lowCapsule", () => new THREE.CapsuleGeometry(0.5, 1, 2, 7)),
  cylinder: () => prim("cylinder", () => new THREE.CylinderGeometry(1, 1, 1, 16)),
  taper: () => prim("taper", () => new THREE.CylinderGeometry(0.55, 1, 1, 16)),
  cone: () => prim("cone", () => new THREE.ConeGeometry(1, 1, 16)),
  spike: () => prim("spike", () => new THREE.ConeGeometry(1, 1, 7)),
  box: () => prim("box", () => new THREE.BoxGeometry(1, 1, 1)),
  torus: () => prim("torus", () => new THREE.TorusGeometry(1, 0.22, 10, 28)),
  thinTorus: () => prim("thinTorus", () => new THREE.TorusGeometry(1, 0.08, 8, 32)),
  disc: () => prim("disc", () => new THREE.CircleGeometry(1, 24)),
};

/* Wing membrane: a fan of scalloped panels in the XY plane, root at the origin. */
export function wingGeometry() {
  return prim("wing", () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.15, 0.55);
    s.quadraticCurveTo(0.55, 0.9, 1.0, 0.75);
    s.quadraticCurveTo(0.92, 0.5, 1.02, 0.32);
    s.quadraticCurveTo(0.78, 0.22, 0.82, 0.02);
    s.quadraticCurveTo(0.58, 0.02, 0.52, -0.18);
    s.quadraticCurveTo(0.3, -0.05, 0, 0);
    const g = new THREE.ShapeGeometry(s, 6);
    return g;
  });
}
/* Lathe from a profile of [radius, height] pairs (used for bottles, helms, robes). */
export function lathe(key, points, segments = 20) {
  return prim(`lathe:${key}`, () =>
    new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments));
}
/* Extruded flat shape (blades, axe heads). Points in XY, depth along Z. */
export function slab(key, points, depth = 0.04, bevel = 0.012) {
  return prim(`slab:${key}`, () => {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, {
      depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1,
    });
    g.translate(0, 0, -depth / 2);
    g.deleteAttribute("uv");
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return g;
  });
}

/*
 * Fine surface detail for sculpted models: a small tiling volume of noise
 * (RGB = slope, A = value) sampled in model space, so hide, cloth and steel
 * have pores, creases and wear at any distance without a texture per model.
 */
let grainVolume = null;
function grainMap() {
  if (grainVolume) return grainVolume;
  const n = 32, value = new Float32Array(n * n * n);
  const lattice = (period, seed) => {
    const grid = new Float32Array(period ** 3).map((_, i) => hash(i * 1.37 + seed));
    const at = (x, y, z) => grid[((z % period) * period + (y % period)) * period + (x % period)];
    const ease = (t) => t * t * (3 - 2 * t);
    return (x, y, z) => {
      const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      const u = ease(x - X), v = ease(y - Y), w = ease(z - Z);
      const mix = (a, b, t) => a + (b - a) * t;
      return mix(
        mix(mix(at(X, Y, Z), at(X + 1, Y, Z), u), mix(at(X, Y + 1, Z), at(X + 1, Y + 1, Z), u), v),
        mix(mix(at(X, Y, Z + 1), at(X + 1, Y, Z + 1), u), mix(at(X, Y + 1, Z + 1), at(X + 1, Y + 1, Z + 1), u), v), w);
    };
  };
  const coarse = lattice(8, 3), fine = lattice(16, 11);
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++)
    value[i] = coarse(x / 4, y / 4, z / 4) * 0.62 + fine(x / 2, y / 2, z / 2) * 0.38;
  const data = new Uint8Array(n * n * n * 4);
  const at = (x, y, z) => value[(((z + n) % n) * n + ((y + n) % n)) * n + ((x + n) % n)];
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    data[i * 4] = 127.5 + (at(x + 1, y, z) - at(x - 1, y, z)) * 250;
    data[i * 4 + 1] = 127.5 + (at(x, y + 1, z) - at(x, y - 1, z)) * 250;
    data[i * 4 + 2] = 127.5 + (at(x, y, z + 1) - at(x, y, z - 1)) * 250;
    data[i * 4 + 3] = value[i] * 255;
  }
  grainVolume = new THREE.Data3DTexture(data, n, n, n);
  grainVolume.wrapS = grainVolume.wrapT = grainVolume.wrapR = THREE.RepeatWrapping;
  grainVolume.magFilter = THREE.LinearFilter;
  grainVolume.minFilter = THREE.LinearMipmapLinearFilter;
  grainVolume.generateMipmaps = true;
  grainVolume.unpackAlignment = 1;
  grainVolume.needsUpdate = true;
  return grainVolume;
}
export const releaseGrain = () => grainVolume?.dispose();

/*
 * One material per finish, shared by every model. `rim` is a faint edge light
 * that keeps a silhouette off dark stone. `grain` is the detail: how often it
 * repeats, how deep it cuts, and how much it mottles colour and wear.
 */
const detailed = (material, rim, tint, { repeat = [3, 3, 3], bump = 0, mottle = 0, wear = 0 } = {}) => {
  const grain = bump || mottle || wear;
  material.onBeforeCompile = (shader) => {
    if (grain) {
      shader.uniforms.uGrain = { value: grainMap() };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGrain;\nvarying mat3 vGrainTurn;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrain = position;\nvGrainTurn = normalMatrix;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGrain;\nvarying mat3 vGrainTurn;\nuniform highp sampler3D uGrain;\nvec4 grainA; vec4 grainB;")
        .replace("#include <map_fragment>", `#include <map_fragment>
          grainA = texture(uGrain, vGrain * vec3(${repeat.map((n) => n.toFixed(2)).join(", ")}));
          grainB = texture(uGrain, vGrain * vec3(${repeat.map((n) => (n * 3.7).toFixed(2)).join(", ")}) + 0.3);
          diffuseColor.rgb *= 1.0 + ((grainA.a - 0.5) * 1.5 + (grainB.a - 0.5) * 0.9) * ${mottle.toFixed(2)};`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + ((grainA.a - 0.5) + (grainB.a - 0.5)) * ${wear.toFixed(2)}, 0.05, 1.0);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          normal = normalize(normal - vGrainTurn * ((grainA.xyz - 0.5) + (grainB.xyz - 0.5) * 0.8) * ${bump.toFixed(2)});`);
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      float kitRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.2);
      totalEmissiveRadiance += (vec3(${tint.join(",")}) * 0.3 + diffuseColor.rgb * 0.7) * kitRim * ${rim.toFixed(2)};`,
    );
  };
  material.customProgramCacheKey = () => `kit-${rim}-${tint.join("-")}-${repeat.join("-")}-${bump}-${mottle}-${wear}`;
  return material;
};
export const FINISH = {
  skin: detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0 }), 0.2, [0.62, 0.78, 0.86],
    { repeat: [4.2, 4.2, 4.2], bump: 0.75, mottle: 0.42, wear: 0.35 }),
  cloth: detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }), 0.16, [0.62, 0.78, 0.86],
    { repeat: [5.5, 1.7, 5.5], bump: 1.15, mottle: 0.4, wear: 0.15 }),
  metal: detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.88 }), 0.14, [0.85, 0.9, 1.0],
    { repeat: [3.4, 3.4, 3.4], bump: 0.3, mottle: 0.35, wear: 0.6 }),
  gloss: detailed(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.02, clearcoat: 0.8, clearcoatRoughness: 0.12 }), 0.18, [0.9, 0.95, 1.0],
    { repeat: [4, 4, 4], bump: 0.28, mottle: 0.3, wear: 0.2 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  glass: detailed(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.42,
    clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, side: THREE.DoubleSide,
  }), 0.6, [0.85, 0.95, 1.0]),
  crystal: detailed(new THREE.MeshPhysicalMaterial({
    vertexColors: true, flatShading: true, roughness: 0.05, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.02,
    transparent: true, opacity: 0.88, specularIntensity: 1,
  }), 0.6, [1.0, 1.0, 1.0]),
  ghost: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
  membrane: detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }), 0.35, [1.0, 0.75, 0.6],
    { repeat: [5, 5, 5], bump: 0.7, mottle: 0.45 }),
};
for (const material of Object.values(FINISH)) material.userData.shared = true;
// Caves fall into gloom away from the hero; figures keep more light than the
// stone so a creature at the edge of the lantern still reads. Glowing eyes,
// lanterns and ghosts stay bright in the dark.
for (const [name, material] of Object.entries(FINISH))
  if (name !== "glow" && name !== "ghost") shadeInCaves(material, CAVE_SHADE.figure);
export const ORDER = ["skin", "cloth", "metal", "gloss", "crystal", "membrane", "glow", "glass", "ghost"];

/* Pigments, not poster paint: calm the saturation and keep whites off white. */
const tone = { h: 0, s: 0, l: 0 };
const VIVID = new Set(["glow", "ghost", "crystal", "glass"]);
function natural(c, finish) {
  if (VIVID.has(finish)) return c;
  c.getHSL(tone, THREE.SRGBColorSpace);
  const calm = finish === "metal" ? 0.92 : finish === "gloss" ? 0.85 : 0.7;
  const top = finish === "metal" ? 0.86 : 0.74;
  return c.setHSL(tone.h, tone.s * calm, Math.min(top, tone.l * (finish === "cloth" ? 0.86 : 0.93)), THREE.SRGBColorSpace);
}

const color = new THREE.Color();
const euler = new THREE.Euler();
const quat = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

/*
 * A Sculpt collects painted pieces. `part()` opens a named sub-sculpt that
 * becomes its own pivot group (legs, wings, a tail) so it can animate.
 */
export class Sculpt {
  constructor(name = "sculpt") {
    this.name = name;
    this.pieces = [];
    this.children = [];
    this.pivot = new THREE.Vector3();
  }
  add(geometry, hex, { at = [0, 0, 0], size = [1, 1, 1], rot = [0, 0, 0], finish = "skin", shade = 1 } = {}) {
    const s = typeof size === "number" ? [size, size, size] : size;
    const extent = Math.max(Math.abs(s[0]), Math.abs(s[1]), Math.abs(s[2]));
    if (extent < 0.045 && geometry === prims.get("sphere")) geometry = P.lowSphere();
    if (extent < 0.05 && geometry === prims.get("capsule")) geometry = P.lowCapsule();
    euler.set(rot[0], rot[1], rot[2]);
    quat.setFromEuler(euler);
    matrix.compose(new THREE.Vector3(...at), quat, new THREE.Vector3(...s));
    const g = geometry.index ? geometry.clone() : geometry.clone();
    g.applyMatrix4(matrix);
    natural(color.set(hex), finish).multiplyScalar(shade);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    for (const key of Object.keys(g.attributes))
      if (!["position", "normal", "uv", "color"].includes(key)) g.deleteAttribute(key);
    if (!g.index) g.setIndex([...Array(n).keys()]);
    // A mirrored piece (negative scale) reverses its triangles; flip them back
    // so double-sided wings and mirrored limbs light the same on both sides.
    if (matrix.determinant() < 0) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = a;
      }
      g.index.needsUpdate = true;
    }
    // Its shape as a rounded solid, for joining neighbours and shading creases.
    const round = SOLID.get(geometry) ?? null;
    this.pieces.push({ g, finish, solid: round && { ...round, inverse: matrix.clone().invert(), at: new THREE.Vector3(...at), radii: s.map(Math.abs) } });
    return this;
  }
  part(name, pivot = [0, 0, 0]) {
    const child = new Sculpt(name);
    child.pivot.set(...pivot);
    this.children.push(child);
    return child;
  }
  /* Bake into a Group: one merged mesh per finish, child sculpts as pivot groups. */
  build({ gradient = [0, 1], shadeLow = 0.68 } = {}, joined = false) {
    if (!joined) joinPieces(this);
    const group = new THREE.Group();
    group.name = this.name;
    group.position.copy(this.pivot);
    const buckets = new Map();
    for (const { g, finish } of this.pieces) {
      // Child pieces are authored in the parent's space; shift into pivot space.
      if (this.pivot.lengthSq()) g.translate(-this.pivot.x, -this.pivot.y, -this.pivot.z);
      if (!buckets.has(finish)) buckets.set(finish, []);
      buckets.get(finish).push(g);
    }
    for (const finish of ORDER) {
      const list = buckets.get(finish);
      if (!list) continue;
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (finish !== "glow" && finish !== "ghost") bakeShade(merged, this.pivot, gradient, shadeLow);
      merged.userData.shared = true;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, FINISH[finish]);
      mesh.name = `${this.name}:${finish}`;
      mesh.castShadow = true;
      group.add(mesh);
    }
    for (const child of this.children) {
      const built = child.build({ gradient, shadeLow }, true);
      built.position.sub(this.pivot);
      group.add(built);
    }
    this.pieces.length = 0;
    return group;
  }
}

/*
 * Primitives as rounded solids. `waist` is the half-length of a capsule's
 * straight middle; `r` the radius, both in the primitive's own units.
 */
const SOLID = new Map([
  [P.sphere(), { r: 1, waist: 0 }], [P.lowSphere(), { r: 1, waist: 0 }],
  [P.capsule(), { r: 0.5, waist: 0.5 }], [P.lowCapsule(), { r: 0.5, waist: 0.5 }],
]);
const local = new THREE.Vector3();
/* Signed distance (approximate) from a point to a piece, in model units. */
function distanceTo(solid, x, y, z) {
  local.set(x, y, z).applyMatrix4(solid.inverse);
  if (solid.waist) local.y = Math.sign(local.y) * Math.max(0, Math.abs(local.y) - solid.waist);
  local.multiplyScalar(1 / solid.r);
  const [a, b, c] = solid.radii;
  const k0 = local.length();
  if (k0 < 1e-4) return -Math.min(a, b, c) * solid.r;
  const k1 = Math.hypot(local.x / a, local.y / b, local.z / c) / solid.r;
  return (k0 * (k0 - 1)) / k1;
}
/*
 * Turn a stack of separate primitives into one body: where flesh or cloth
 * pieces meet, their skins are drawn out onto a common, smoothly blended
 * surface, and every crease is darkened by what crowds it. Done once per
 * model, so it costs nothing while playing.
 */
function joinPieces(root) {
  const pieces = [];
  (function gather(sculpt) {
    pieces.push(...sculpt.pieces);
    sculpt.children.forEach(gather);
  })(root);
  const solids = pieces.filter((p) => p.solid);
  for (const p of solids) {
    const [a, b, c] = p.solid.radii;
    p.reach = Math.max(a, c, b * (1 + p.solid.waist)) * p.solid.r * (p.solid.waist ? 2 : 1);
    p.least = Math.min(a, b, c) * p.solid.r;
    p.soft = p.finish === "skin" || p.finish === "cloth";
  }
  const slope = new THREE.Vector3();
  for (const piece of pieces) {
    if (VIVID.has(piece.finish)) continue;
    const position = piece.g.attributes.position, normal = piece.g.attributes.normal, tint = piece.g.attributes.color;
    piece.g.computeBoundingSphere();
    const { center, radius } = piece.g.boundingSphere;
    const near = solids.filter((o) => o !== piece && !VIVID.has(o.finish) && o.solid.at.distanceTo(center) < radius + o.reach + 0.12);
    if (!near.length) continue;
    const kin = piece.solid && piece.soft ? near.filter((o) => o.soft && o.finish === piece.finish) : [];
    for (let i = 0; i < position.count; i++) {
      let x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      let nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
      if (kin.length) {
        const field = (px, py, pz) => {
          let d = distanceTo(piece.solid, px, py, pz);
          for (const o of kin) {
            const k = Math.min(piece.least, o.least) * 0.55;
            const e = distanceTo(o.solid, px, py, pz);
            const h = Math.max(0, k - Math.abs(d - e)) / k;
            d = Math.min(d, e) - h * h * k * 0.25;
          }
          return d;
        };
        const here = field(x, y, z);
        // Only skin near a joint moves; what is buried stays buried.
        if (here < -1e-5 && here > -piece.least * 0.3) {
          const e = 0.002;
          slope.set(field(x + e, y, z) - here, field(x, y + e, z) - here, field(x, y, z + e) - here);
          if (slope.lengthSq() > 1e-12) {
            slope.normalize();
            x -= slope.x * here;
            y -= slope.y * here;
            z -= slope.z * here;
            position.setXYZ(i, x, y, z);
            slope.lerp(local.set(nx, ny, nz), 0.15).normalize();
            normal.setXYZ(i, slope.x, slope.y, slope.z);
            nx = slope.x; ny = slope.y; nz = slope.z;
          }
        }
      }
      let open = 1;
      for (const [step, weight] of [[0.03, 0.34], [0.075, 0.26], [0.15, 0.18]]) {
        let nearest = step;
        for (const o of near) {
          if (o.least < 0.012) continue; // eyelids and rivets don't cast gloom
          nearest = Math.min(nearest, distanceTo(o.solid, x + nx * step, y + ny * step, z + nz * step));
        }
        open -= weight * Math.min(1, Math.max(0, 1 - nearest / step));
      }
      tint.setXYZ(i, tint.getX(i) * open, tint.getY(i) * open * (0.94 + 0.06 * open), tint.getZ(i) * open * (0.9 + 0.1 * open));
    }
  }
}

/* Darken toward the model's feet: baked ambient occlusion that needs no lights. */
function bakeShade(geometry, pivot, [low, high], shadeLow) {
  const pos = geometry.attributes.position;
  const col = geometry.attributes.color;
  const span = Math.max(0.001, high - low);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + pivot.y;
    const t = Math.min(1, Math.max(0, (y - low) / span));
    const k = shadeLow + (1 - shadeLow) * Math.sqrt(t);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  col.needsUpdate = true;
}

/* Soft contact shadow under actors and loot: grounding without a light. */
let shadowTexture = null;
const shadowGeometry = new THREE.PlaneGeometry(1, 1);
shadowGeometry.rotateX(-Math.PI / 2);
shadowGeometry.userData.shared = true;
function shadowMap() {
  if (shadowTexture) return shadowTexture;
  // A radial falloff computed as data, so it also builds outside a browser.
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = d >= 1 ? 0 : Math.pow(1 - d, 1.6);
      data[(y * size + x) * 4 + 3] = Math.round(a * 255);
    }
  shadowTexture = new THREE.DataTexture(data, size, size);
  shadowTexture.magFilter = shadowTexture.minFilter = THREE.LinearFilter;
  shadowTexture.needsUpdate = true;
  shadowTexture.userData.shared = true;
  return shadowTexture;
}
const shadowMaterials = new Map();
export function sharedContactShadow(radius = 0.4, opacity = 0.42) {
  const key = opacity.toFixed(2);
  if (!shadowMaterials.has(key)) {
    const material = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: shadowMap(), transparent: true, depthWrite: false, opacity });
    material.userData.shared = true;
    shadowMaterials.set(key, material);
  }
  const mesh = new THREE.Mesh(shadowGeometry, shadowMaterials.get(key));
  mesh.scale.set(radius * 2, 1, radius * 2);
  mesh.position.y = 0.012;
  mesh.renderOrder = -1;
  mesh.name = "contact-shadow";
  return mesh;
}

/* Deterministic per-instance variation. */
export const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
