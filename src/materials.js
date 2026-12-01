import * as THREE from "three";
import { shadeInCaves, programKeyOf } from "./cave-shade.js";

const maps = new Map();
const materials = new Map();
let anisotropy = 4;
/* Sharp floor and wall texture at grazing angles (the camera looks down at 60°). */
export function setTextureAnisotropy(value) {
  anisotropy = Math.max(1, value || 1);
  for (const map of maps.values()) {
    map.anisotropy = anisotropy;
    map.needsUpdate = true;
  }
}
const TEX = 512;
export const noise = (x, y = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
/* Fine, tileable grain baked into every surface so it never looks plasticky. */
function grain(c, amount, seed) {
  const image = c.getImageData(0, 0, TEX, TEX);
  const d = image.data;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const g = (noise(p % TEX + seed, Math.floor(p / TEX) * 1.37) - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + g));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + g));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + g));
  }
  c.putImageData(image, 0, 0);
}
/* Draw a shape at (x, y) and at its wrapped copies so textures tile seamlessly. */
function wrapped(draw, x, y, margin) {
  for (const ox of [0, -TEX, TEX]) for (const oy of [0, -TEX, TEX]) {
    if (ox && (x + ox < -margin || x + ox > TEX + margin)) continue;
    if (oy && (y + oy < -margin || y + oy > TEX + margin)) continue;
    draw(x + ox, y + oy);
  }
}
function paintStone(c, roof) {
  const size = roof ? 64 : 128;
  c.fillStyle = roof ? "#2c3433" : "#4a524d";
  c.fillRect(0, 0, TEX, TEX);
  for (let y = 0; y < TEX / size; y++)
    for (let x = -1; x < TEX / size + 1; x++) {
      const px = x * size + (y % 2 ? size / 2 : 0);
      const py = y * size;
      const seed = (x + 40) * 13 + y * 7;
      const v = (roof ? 104 : 134) + Math.floor(noise(seed, 50) * (roof ? 52 : 34));
      const warm = Math.floor((noise(seed, 51) - 0.5) * 10);
      const inset = roof ? 3 : 3.5;
      const w = size - inset * 2, h = size - inset * 2;
      wrapped((ox, oy) => {
        // Bevelled stone: lit top-left edge, shaded bottom-right, worn centre.
        const g = c.createLinearGradient(ox, oy, ox + w, oy + h);
        const bevel = roof ? 22 : 13;
        g.addColorStop(0, `rgb(${v + bevel + warm},${v + bevel + 2},${v + bevel - 4 - warm})`);
        g.addColorStop(0.45, `rgb(${v + warm},${v + 3},${v - 3 - warm})`);
        g.addColorStop(1, `rgb(${v - bevel - 4 + warm},${v - bevel - 2},${v - bevel - 6 - warm})`);
        c.fillStyle = g;
        c.beginPath();
        c.roundRect(ox + inset, oy + inset, w, h, roof ? 3 : 10 + noise(seed, 52) * 8);
        c.fill();
        c.fillStyle = `rgba(255,255,255,${0.05 + noise(seed, 53) * 0.06})`;
        c.beginPath();
        c.ellipse(ox + inset + w * (0.35 + noise(seed, 54) * 0.3), oy + inset + h * (0.35 + noise(seed, 55) * 0.3), w * 0.3, h * 0.22, noise(seed, 56) * 3, 0, Math.PI * 2);
        c.fill();
        if (!roof) {
          // Hairline cracks and chipped corners.
          c.strokeStyle = "rgba(28,32,30,0.28)";
          c.lineWidth = 1.4;
          for (let k = 0; k < 2; k++) {
            if (noise(seed, 60 + k) < 0.45) continue;
            let cx = ox + inset + noise(seed, 61 + k) * w, cy = oy + inset + noise(seed, 62 + k) * h;
            c.beginPath();
            c.moveTo(cx, cy);
            for (let j = 0; j < 4; j++) {
              cx += (noise(seed + j, 63 + k) - 0.5) * 34;
              cy += (noise(seed + j, 64 + k) - 0.5) * 34;
              c.lineTo(cx, cy);
            }
            c.stroke();
          }
          c.fillStyle = "rgba(58,64,60,0.5)";
          if (noise(seed, 66) > 0.55) {
            c.beginPath();
            c.arc(ox + inset + (noise(seed, 67) > 0.5 ? w : 0), oy + inset + (noise(seed, 68) > 0.5 ? h : 0), 8 + noise(seed, 69) * 10, 0, Math.PI * 2);
            c.fill();
          }
        }
      }, px, py, size);
    }
  // Speckle: mineral flecks and pitting.
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = noise(i, 11) > 0.55 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)";
    const r = 0.6 + noise(i, 14) * 1.6;
    c.fillRect(noise(i, 12) * TEX, noise(i, 13) * TEX, r, r);
  }
  grain(c, 10, roof ? 7 : 3);
}
function paintGrass(c) {
  c.fillStyle = "#6e7c5c";
  c.fillRect(0, 0, TEX, TEX);
  // Soft patches of lighter and darker turf.
  for (let i = 0; i < 26; i++) {
    const x = noise(i, 1) * TEX, y = noise(i, 2) * TEX, r = 40 + noise(i, 3) * 90;
    wrapped((ox, oy) => {
      const g = c.createRadialGradient(ox, oy, 0, ox, oy, r);
      const light = noise(i, 4) > 0.5;
      g.addColorStop(0, light ? "rgba(170,182,120,0.22)" : "rgba(40,58,34,0.2)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(ox - r, oy - r, r * 2, r * 2);
    }, x, y, r);
  }
  // Individual blades.
  c.lineCap = "round";
  for (let i = 0; i < 9000; i++) {
    const x = noise(i, 5) * TEX, y = noise(i, 6) * TEX;
    const len = 4 + noise(i, 7) * 9;
    const lean = (noise(i, 8) - 0.5) * 5;
    const v = noise(i, 9);
    c.strokeStyle = v > 0.7 ? `rgba(${176 + v * 30},${190 + v * 20},${120},0.55)` : v < 0.25 ? "rgba(38,54,32,0.5)" : `rgba(${96 + v * 40},${118 + v * 40},${70},0.5)`;
    c.lineWidth = 1 + noise(i, 10) * 1.3;
    wrapped((ox, oy) => {
      c.beginPath();
      c.moveTo(ox, oy);
      c.quadraticCurveTo(ox + lean * 0.4, oy - len * 0.6, ox + lean, oy - len);
      c.stroke();
    }, x, y, 16);
  }
  // A few clover flowers.
  for (let i = 0; i < 40; i++) {
    c.fillStyle = noise(i, 30) > 0.5 ? "rgba(236,230,196,0.8)" : "rgba(222,204,120,0.75)";
    c.beginPath();
    c.arc(noise(i, 31) * TEX, noise(i, 32) * TEX, 1.5 + noise(i, 33) * 1.5, 0, Math.PI * 2);
    c.fill();
  }
  grain(c, 10, 5);
}
function paintWood(c) {
  c.fillStyle = "#8f7d63";
  c.fillRect(0, 0, TEX, TEX);
  const plank = 128;
  for (let x = 0; x < TEX; x += plank) {
    const v = noise(x, 3);
    c.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 240 : 0},${v > 0.5 ? 210 : 0},${0.04 + v * 0.06})`;
    c.fillRect(x, 0, plank, TEX);
    for (let i = 0; i < 40; i++) {
      c.strokeStyle = `rgba(48,36,24,${0.05 + noise(i + x, 4) * 0.16})`;
      c.lineWidth = 0.8 + noise(i + x, 5) * 1.4;
      const gx = x + 6 + noise(i + x, 6) * (plank - 12);
      c.beginPath();
      c.moveTo(gx, 0);
      c.bezierCurveTo(gx + 6, TEX * 0.33, gx - 7, TEX * 0.66, gx, TEX);
      c.stroke();
    }
    for (let k = 0; k < 2; k++) {
      const kx = x + 20 + noise(x, 7 + k) * (plank - 40), ky = noise(x, 9 + k) * TEX;
      c.fillStyle = "rgba(60,42,26,0.45)";
      c.beginPath();
      c.ellipse(kx, ky, 5, 9, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "rgba(30,24,18,0.75)";
    c.fillRect(x, 0, 3, TEX);
  }
  grain(c, 12, 9);
}

// Deterministic, locally generated surface maps: no network assets or loading races.
export function texture(kind) {
  if (maps.has(kind)) return maps.get(kind);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TEX;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (kind === "grass") paintGrass(c);
  else if (kind === "wood") paintWood(c);
  else paintStone(c, kind === "roof");
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;
  map.generateMipmaps = true;
  maps.set(kind, map);
  return map;
}
export function mat(color, extra = {}) {
  const key = `${color?.isColor ? color.getHex() : color}|${Object.entries(
    extra,
  )
    .map(
      ([k, v]) => `${k}:${v?.isTexture ? v.uuid : v?.isColor ? v.getHex() : v}`,
    )
    .join("|")}`;
  if (!materials.has(key))
    materials.set(
      key,
      shadeInCaves(new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...extra })),
    );
  return materials.get(key);
}
// Instanced floors/walls fill the screen. Lambert without a bump map cuts the
// Balanced fragment cost that MeshStandardMaterial + bump paid on every pixel.
export function matLambert(color, extra = {}) {
  const key = `L|${color?.isColor ? color.getHex() : color}|${Object.entries(
    extra,
  )
    .map(
      ([k, v]) => `${k}:${v?.isTexture ? v.uuid : v?.isColor ? v.getHex() : v}`,
    )
    .join("|")}`;
  if (!materials.has(key))
    materials.set(key, shadeInCaves(new THREE.MeshLambertMaterial({ color, ...extra })));
  return materials.get(key);
}
/* Unlit dungeon terrain: no lights, no fog. Caves darken it by distance from
 * the hero (cave-shade.js), the same at every zoom. */
export function matBasic(color, extra = {}) {
  const key = `B|${color?.isColor ? color.getHex() : color}|${Object.entries(
    extra,
  )
    .map(
      ([k, v]) => `${k}:${v?.isTexture ? v.uuid : v?.isColor ? v.getHex() : v}`,
    )
    .join("|")}`;
  if (!materials.has(key))
    materials.set(key, shadeInCaves(new THREE.MeshBasicMaterial({ color, ...extra })));
  return materials.get(key);
}
export function surface(kind, color, extra = {}) {
  const map = texture(kind);
  return mat(color, {
    map,
    bumpMap: map,
    bumpScale: kind === "grass" ? 0.018 : 0.035,
    roughness: kind === "roof" ? 0.85 : 0.88,
    ...extra,
  });
}
export function surfaceLambert(kind, color, extra = {}) {
  return matLambert(color, { map: texture(kind), ...extra });
}
export function surfaceBasic(kind, color, extra = {}) {
  return matBasic(color, { map: texture(kind), ...extra });
}

/*
 * Map a surface's texture in world space (x/z) so neighbouring tiles share one
 * continuous lawn instead of repeating the same square on every tile.
 */
export function worldMapped(material, scale = 0.45) {
  if (material.userData.worldMapped) return material;
  material.userData.worldMapped = true;
  const previous = material.onBeforeCompile;
  const previousKey = programKeyOf(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec4 kitWorldUv = modelMatrix * instanceMatrix * vec4(position, 1.0);
      #else
        vec4 kitWorldUv = modelMatrix * vec4(position, 1.0);
      #endif
      #ifdef USE_MAP
        vMapUv = kitWorldUv.xz * ${scale.toFixed(3)};
      #endif
      #ifdef USE_BUMPMAP
        vBumpMapUv = kitWorldUv.xz * ${scale.toFixed(3)};
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `${previousKey()}|world-mapped-${scale}`;
  material.needsUpdate = true;
  return material;
}
