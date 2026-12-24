import * as THREE from "three";
import { shadeInCaves } from "./cave-shade.js";

const materials = new Map();
export const noise = (x, y = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/*
 * Photo-scanned surfaces (Poly Haven, CC0; packed by scripts/build-surfaces.py).
 * `scale` is repeats per tile, `relief` the strength of the bumps, `macro`
 * breaks up the repeat over large areas, `wet` lets cave stone glint.
 */
const SURFACES = {
  floor: { scale: 0.36, relief: 1.15, macro: true, wet: true },
  wall: { scale: 0.42, relief: 1.2, macro: true, wet: true },
  rock: { scale: 0.34, relief: 1.2, macro: true },
  lava: { file: "floor", scale: 0.36, relief: 1.2, macro: true, lava: true },
  path: { scale: 0.42, relief: 1.1 },
  masonry: { file: "wall", scale: 0.62, relief: 1.1 },
  block: { scale: 0.85, relief: 1 },
  grass: { scale: 0.3, relief: 0.7, macro: true, flat: true },
  roof: { scale: 0.72, relief: 1.2 },
  wood: { scale: 1.15, relief: 1 },
};
const scans = new Map();
let anisotropy = 4;
let announce = () => {};
const inBrowser = typeof document !== "undefined";

function loadMap(file, colour) {
  if (scans.has(file)) return scans.get(file).texture;
  // One neutral texel until the picture arrives, so nothing ever waits on it.
  const grey = document.createElement("canvas");
  grey.width = grey.height = 1;
  const c = grey.getContext("2d");
  c.fillStyle = colour ? "#858585" : "#808080";
  c.fillRect(0, 0, 1, 1);
  const texture = new THREE.Texture(grey);
  texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  const image = new Image();
  const ready = new Promise((resolve) => {
    image.onload = async () => {
      try {
        await image.decode(); // off the main thread, so the upload doesn't stall
      } catch {}
      texture.dispose(); // the GPU copy is a fixed size: start a new one
      texture.image = image;
      texture.needsUpdate = true;
      announce();
      resolve();
    };
    image.onerror = resolve; // the neutral texel stands in
  });
  image.src = `/textures/${file}.webp`;
  scans.set(file, { texture, ready });
  return texture;
}
function scanOf(kind) {
  const { file = kind, ...look } = SURFACES[kind];
  if (!inBrowser) return null; // models also build in unit tests, without pictures
  return { ...look, map: loadMap(file, true), reliefMap: loadMap(`${file}-n`, false) };
}
/* Sharp floor and wall texture at grazing angles (the camera looks down at 60°). */
export function setTextureAnisotropy(value) {
  anisotropy = Math.max(1, value || 1);
  for (const { texture } of scans.values()) {
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
  }
}
/* Tell the renderer when a picture lands, and wait (briefly) for all of them. */
export function onSurfaceLoaded(callback) {
  announce = callback;
}
export function surfacesReady(limit = 6000) {
  if (!inBrowser) return Promise.resolve();
  for (const kind of Object.keys(SURFACES)) scanOf(kind);
  return Promise.race([
    Promise.all([...scans.values()].map((scan) => scan.ready)),
    new Promise((resolve) => setTimeout(resolve, limit)),
  ]);
}
export const surfaceTextures = () => [...scans.values()].map((scan) => scan.texture);

const keyOf = (prefix, color, extra) =>
  `${prefix}|${color?.isColor ? color.getHex() : color}|${Object.entries(extra)
    .map(([k, v]) => `${k}:${v?.isTexture ? v.uuid : v?.isColor ? v.getHex() : v}`)
    .join("|")}`;
function shared(key, make) {
  if (!materials.has(key)) materials.set(key, make());
  return materials.get(key);
}
export function mat(color, extra = {}) {
  return shared(keyOf("S", color, extra), () =>
    shadeInCaves(new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...extra })));
}
export function surface(kind, color, extra = {}) {
  return shared(keyOf(`scan-S-${kind}`, color, extra), () =>
    shadeInCaves(new THREE.MeshStandardMaterial({ color, roughness: kind === "roof" ? 0.8 : 0.86, ...extra }), undefined, scanOf(kind)));
}
/* Balanced ground: diffuse light only, about half the cost of the full model. */
export function surfaceLambert(kind, color, extra = {}) {
  return shared(keyOf(`scan-L-${kind}`, color, extra), () =>
    shadeInCaves(new THREE.MeshLambertMaterial({ color, ...extra }), undefined, scanOf(kind)));
}
/* Cave stone takes no three.js lights at all: cave-shade.js lights it. */
export function surfaceBasic(kind, color, extra = {}) {
  return shared(keyOf(`scan-B-${kind}`, color, extra), () =>
    shadeInCaves(new THREE.MeshBasicMaterial({ color, ...extra }), undefined, scanOf(kind)));
}
