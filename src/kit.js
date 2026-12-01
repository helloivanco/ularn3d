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
  capsule: () => prim("capsule", () => new THREE.CapsuleGeometry(0.5, 1, 5, 12)),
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

// One material per finish, shared by every model.
const rimShader = (material, rim, tint) => {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      float kitRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
      totalEmissiveRadiance += (vec3(${tint.join(",")}) * 0.55 + diffuseColor.rgb * 0.45) * kitRim * ${rim.toFixed(2)};`,
    );
  };
  material.customProgramCacheKey = () => `kit-rim-${rim}-${tint.join("-")}`;
  return material;
};
export const FINISH = {
  skin: rimShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.02 }), 0.55, [0.62, 0.78, 0.86]),
  cloth: rimShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), 0.45, [0.62, 0.78, 0.86]),
  metal: rimShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.62 }), 0.4, [0.85, 0.9, 1.0]),
  gloss: rimShader(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 }), 0.4, [0.9, 0.95, 1.0]),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  glass: rimShader(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.42,
    clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, side: THREE.DoubleSide,
  }), 0.9, [0.85, 0.95, 1.0]),
  crystal: rimShader(new THREE.MeshPhysicalMaterial({
    vertexColors: true, flatShading: true, roughness: 0.06, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.02,
    transparent: true, opacity: 0.86, specularIntensity: 1,
  }), 0.9, [1.0, 1.0, 1.0]),
  ghost: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
  membrane: rimShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), 0.6, [1.0, 0.75, 0.6]),
};
for (const material of Object.values(FINISH)) material.userData.shared = true;
// Caves fall into gloom away from the hero; figures keep more light than the
// stone so a creature at the edge of the lantern still reads. Glowing eyes,
// lanterns and ghosts stay bright in the dark.
for (const [name, material] of Object.entries(FINISH))
  if (name !== "glow" && name !== "ghost") shadeInCaves(material, CAVE_SHADE.figure);
export const ORDER = ["skin", "cloth", "metal", "gloss", "crystal", "membrane", "glow", "glass", "ghost"];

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
    color.set(hex).multiplyScalar(shade);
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
    this.pieces.push({ g, finish });
    return this;
  }
  part(name, pivot = [0, 0, 0]) {
    const child = new Sculpt(name);
    child.pivot.set(...pivot);
    this.children.push(child);
    return child;
  }
  /* Bake into a Group: one merged mesh per finish, child sculpts as pivot groups. */
  build({ gradient = [0, 1], shadeLow = 0.68 } = {}) {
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
      const built = child.build({ gradient, shadeLow });
      built.position.sub(this.pivot);
      group.add(built);
    }
    this.pieces.length = 0;
    return group;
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
