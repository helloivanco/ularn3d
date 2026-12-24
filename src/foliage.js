import * as THREE from "three";

/*
 * Leaves, needles and grass. Twig cards are painted once on a small canvas and
 * cut out by alpha test, which needs no sorting; everything sways on one
 * shared clock in the vertex shader, so wind costs nothing on the CPU.
 */
export const windUniform = { value: 0 };
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const SIZE = 256;
function twigTexture(kind) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d");
  c.lineCap = "round";
  if (kind === "needles") {
    // A bough seen from above: a stem with side twigs bristling with needles.
    const bristle = (x0, y0, x1, y1, seed) => {
      const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 1.7);
      const along = Math.atan2(y1 - y0, x1 - x0);
      for (let i = 0; i < n; i++) {
        const t = i / n, side = i % 2 ? 1 : -1;
        const a = along + side * (0.75 + hash(seed + i) * 0.35);
        const len = 17 * (1 - t * 0.45) * (0.75 + hash(seed + i * 3) * 0.4);
        const v = 118 + hash(seed + i * 7) * 100;
        c.strokeStyle = `rgb(${v * 0.84},${v},${v * 0.72})`;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
        c.lineTo(x0 + (x1 - x0) * t + Math.cos(a) * len, y0 + (y1 - y0) * t + Math.sin(a) * len);
        c.stroke();
      }
    };
    for (let i = 0; i < 7; i++) for (const side of [-1, 1]) {
      const y = 236 - i * 31, reach = 104 - i * 13;
      bristle(128, y, 128 + side * reach, y - reach * 0.55, i * 40 + side * 9);
    }
    bristle(128, 250, 128, 14, 900);
  } else {
    // A spray of broad leaves, darker ones behind.
    for (let i = 0; i < 95; i++) {
      const a = hash(i) * Math.PI * 2, r = Math.sqrt(hash(i + 100)) * 98;
      const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
      const v = 95 + (i / 95) * 105 + hash(i + 200) * 40;
      c.save();
      c.translate(x, y);
      c.rotate(a + (hash(i + 300) - 0.5) * 2.2);
      c.fillStyle = `rgb(${v * 0.9},${v},${v * 0.6})`;
      c.beginPath();
      c.moveTo(-15, 0);
      c.quadraticCurveTo(0, -11, 17, 0);
      c.quadraticCurveTo(0, 11, -15, 0);
      c.fill();
      c.strokeStyle = `rgba(${v * 0.55},${v * 0.62},${v * 0.35},0.7)`;
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(-13, 0);
      c.lineTo(14, 0);
      c.stroke();
      c.restore();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.userData.shared = true;
  return map;
}
/* Bend with the wind, more the higher a vertex stands above its root. */
function sway(material, strength, key) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = windUniform;
    shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root = instanceMatrix[3].xyz;
        float gust = sin(uWind * 1.1 + root.x * 0.35 + root.z * 0.21) * 0.6 + sin(uWind * 2.7 + root.x * 1.3 - root.z * 0.9 + position.y) * 0.4;
        float lift = max(position.y, 0.0);
        transformed.xz += vec2(0.8, 0.45) * gust * lift * lift * ${strength.toFixed(3)};
      #endif`,
    );
  };
  material.customProgramCacheKey = () => key;
  return material;
}
let materials = null;
export function foliageMaterials() {
  return (materials ||= {
    pine: sway(new THREE.MeshLambertMaterial({ map: twigTexture("needles"), alphaTest: 0.35, vertexColors: true, side: THREE.DoubleSide }), 0.006, "sway-tree"),
    broad: sway(new THREE.MeshLambertMaterial({ map: twigTexture("leaves"), alphaTest: 0.4, vertexColors: true, side: THREE.DoubleSide }), 0.01, "sway-tree-2"),
    grass: sway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 1.5, "sway-grass"),
  });
}

/* Collects cards: quads with their own normals, so crowns shade as volumes. */
class Cards {
  constructor() {
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.color = [];
    this.index = [];
  }
  quad(corners, normals, tints) {
    const base = this.position.length / 3;
    corners.forEach((p, i) => {
      this.position.push(...p);
      this.normal.push(...normals[i]);
      this.uv.push(...[[0, 0], [1, 0], [1, 1], [0, 1]][i]);
      this.color.push(...tints[i]);
    });
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    return g;
  }
}
const unit = (x, y, z) => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
/* Whorls of drooping boughs, shorter toward the tip, darker near the trunk. */
export function pineCrown() {
  const cards = new Cards();
  const whorls = 7;
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1);
    const y = 0.55 + t * 1.95, reach = 0.98 * (1 - t * 0.8), n = w > 4 ? 4 : 6;
    for (let i = 0; i < n; i++) {
      const a = ((i + (w % 2) * 0.5) / n) * Math.PI * 2 + hash(w * 9 + i) * 0.3;
      const cx = Math.cos(a), cz = Math.sin(a), px = -cz, pz = cx;
      const half = reach * 0.5, droop = reach * (0.42 - t * 0.2);
      const at = (out, side, down) => [cx * out + px * side, y - down, cz * out + pz * side];
      const inner = [0.16, 0.24, 0.13].map((v) => v * (0.7 + t * 0.3)), outer = [0.3, 0.44, 0.24].map((v) => v * (0.75 + t * 0.35));
      cards.quad(
        [at(0, -half, -0.05), at(0, half, -0.05), at(reach, half, droop), at(reach, -half, droop)],
        [unit(cx * 0.3 - px * 0.3, 1, cz * 0.3 - pz * 0.3), unit(cx * 0.3 + px * 0.3, 1, cz * 0.3 + pz * 0.3), unit(cx + px * 0.4, 0.8, cz + pz * 0.4), unit(cx - px * 0.4, 0.8, cz - pz * 0.4)],
        [inner, inner, outer, outer],
      );
    }
  }
  return cards.build();
}
/* Leaf sprays scattered over three lobes, lit as if the lobes were solid. */
export function broadCrown() {
  const cards = new Cards();
  const lobes = [[0, 1.5, 0, 0.82, 20], [0.5, 1.75, -0.24, 0.6, 12], [-0.44, 1.7, 0.34, 0.58, 12], [0.05, 2.2, 0.05, 0.55, 11]];
  let seed = 1;
  for (const [x, y, z, r, n] of lobes)
    for (let i = 0; i < n; i++, seed++) {
      const up = 1 - (2 * (i + 0.5)) / n, a = i * 2.4 + seed;
      const flat = Math.sqrt(1 - up * up);
      const o = [Math.cos(a) * flat, up, Math.sin(a) * flat];
      const middle = [x + o[0] * r * 0.72, y + o[1] * r * 0.62, z + o[2] * r * 0.72];
      // Tilt each spray off its lobe's surface so none lie in one plane.
      const lean = unit(o[0] + (hash(seed) - 0.5) * 1.1, o[1] + 0.35, o[2] + (hash(seed + 50) - 0.5) * 1.1);
      const s = unit(lean[2], 0, -lean[0]);
      const u = [lean[1] * s[2] - lean[2] * s[1], lean[2] * s[0] - lean[0] * s[2], lean[0] * s[1] - lean[1] * s[0]];
      const half = r * (0.62 + hash(seed + 9) * 0.2);
      const corner = (a2, b2) => middle.map((m, k) => m + s[k] * a2 * half + u[k] * b2 * half);
      const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      const shade = 0.52 + 0.42 * (0.5 + up * 0.5);
      cards.quad(
        corners,
        corners.map((p) => unit(p[0] - x, p[1] - y + 0.3, p[2] - z)),
        corners.map(() => [0.38 * shade, 0.5 * shade, 0.2 * shade]),
      );
    }
  return cards.build();
}
/* A tuft of curved blades, dark at the root and sunlit at the tip. */
export function grassTuft(blades = 7) {
  const position = [], normal = [], color = [], index = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + hash(b) * 0.9;
    const r = 0.03 + hash(b + 20) * 0.11, h = 0.1 + hash(b + 40) * 0.12, lean = 0.03 + hash(b + 60) * 0.07;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.011;
    const turn = a + 1.2 + hash(b + 80);
    const sx = Math.cos(turn) * w, sz = Math.sin(turn) * w;
    const base = position.length / 3;
    const bend = (t) => [x + Math.cos(a) * lean * t * t, h * t, z + Math.sin(a) * lean * t * t];
    for (const [t, k] of [[0, 1], [0.55, 0.8]]) {
      const p = bend(t);
      position.push(p[0] - sx * k, p[1], p[2] - sz * k, p[0] + sx * k, p[1], p[2] + sz * k);
    }
    position.push(...bend(1));
    for (let i = 0; i < 5; i++) {
      normal.push(...unit(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25));
      const v = i < 2 ? 0.36 : i < 4 ? 0.8 : 1.15;
      color.push(v, v, v);
    }
    index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}
