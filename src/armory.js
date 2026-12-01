import * as THREE from "three";
import { P, Sculpt, slab, lathe } from "./kit.js";

/*
 * Sculpted weapons, shared by the hero's hand and the floor. A weapon is built
 * with its grip at the origin and the business end pointing up +Y, about one
 * unit long for a sword; callers scale it.
 */
const STEEL = 0xc9d3d6;
const GOLD = 0xd9b45a;
const LEATHER = 0x4a3324;
const WOOD = 0x6e5236;

const ball = (s, hex, x, y, z, r, o = {}) => s.add(P.sphere(), hex, { at: [x, y, z], size: typeof r === "number" ? [r, r, r] : r, ...o });
const cyl = (s, hex, x, y, z, r, h, o = {}) => s.add(P.cylinder(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const box = (s, hex, x, y, z, w, h, d, o = {}) => s.add(P.box(), hex, { at: [x, y, z], size: [w, h, d], ...o });
const spike = (s, hex, x, y, z, r, h, o = {}) => s.add(P.spike(), hex, { at: [x, y, z], size: [r, h, r], ...o });

function bladeShape(len, width, tip = 0.16) {
  const w = width / 2;
  return [[-w, 0], [w, 0], [w * 0.92, len * (1 - tip)], [0, len], [-w * 0.92, len * (1 - tip)]];
}
function sword(S, { len = 0.78, width = 0.07, blade = STEEL, guard = GOLD, grip = LEATHER, pommel = GOLD, glow = null, guardW = 0.24 } = {}) {
  S.add(slab(`blade:${len}:${width}`, bladeShape(len, width), 0.014, 0.006), blade, { at: [0, 0.05, 0], finish: glow ? "glow" : "metal" });
  // Fuller: a darker groove down the blade on both faces.
  box(S, darken(blade), 0, 0.05 + len * 0.42, 0, width * 0.2, len * 0.62, 0.02, { finish: "metal" });
  // The aura rises from just above the guard: started inside it, its faces
  // met the guard's and shimmered.
  if (glow) S.add(slab(`aura:${len}:${width}`, bladeShape(len * 0.99, width * 1.9), 0.004, 0), glow, { at: [0, 0.07, 0], finish: "ghost" });
  box(S, guard, 0, 0.045, 0, guardW, 0.035, 0.05, { finish: "metal" });
  ball(S, guard, -guardW / 2, 0.045, 0, 0.025, { finish: "metal" });
  ball(S, guard, guardW / 2, 0.045, 0, 0.025, { finish: "metal" });
  cyl(S, grip, 0, -0.06, 0, 0.022, 0.17, { finish: "cloth" });
  for (let i = 0; i < 4; i++) cyl(S, darken(grip, 0.7), 0, -0.12 + i * 0.04, 0, 0.025, 0.012, { finish: "cloth" });
  ball(S, pommel, 0, -0.16, 0, 0.034, { finish: "metal" });
}

/* Build a weapon by wielded type (bridge `weaponView3D`) or floor item id. */
export function weaponModel(type, id) {
  const S = new Sculpt("weapon-model");
  if (id === 28) sword(S, { blade: 0xfff0b8, glow: 0xffc85a, guard: 0xf3c64a });
  else if (id === 90) sword(S, { blade: 0xbfe8ff, glow: 0x7fd8ff, len: 0.82, guard: 0x9fb8c8 });
  else if (id === 91) sword(S, { blade: 0xe8a0a0, glow: 0xff5a4a, len: 0.86, guard: 0x3a2020, pommel: 0xc8303a });
  else if (id === 26) sword(S, { blade: 0xd8e4ff, len: 0.8, guard: 0x8fa8d8, pommel: 0x6a8ad8 });
  else if (id === 29) sword(S, { len: 1.02, width: 0.09, guardW: 0.32 });
  else if (type === "dagger" || id === 31) sword(S, { len: 0.46, width: 0.065, guardW: 0.15 });
  else if (type === "staff" || id === 89) {
    cyl(S, WOOD, 0, 0.3, 0, 0.024, 1.15, { finish: "cloth" });
    for (let i = 0; i < 3; i++) cyl(S, GOLD, 0, 0.62 + i * 0.12, 0, 0.03, 0.018, { finish: "metal" });
    S.add(P.thinTorus(), GOLD, { at: [0, 0.9, 0], size: [0.07, 0.07, 0.07], finish: "metal" });
    ball(S, 0x8fe6ff, 0, 0.9, 0, 0.055, { finish: "glow" });
    ball(S, 0x8fe6ff, 0, 0.9, 0, 0.09, { finish: "ghost" });
  } else if (type === "spear" || id === 30) {
    cyl(S, WOOD, 0, 0.32, 0, 0.018, 1.05, { finish: "cloth" });
    S.add(slab("spearhead", [[-0.035, 0], [0.035, 0], [0.025, 0.12], [0, 0.2], [-0.025, 0.12]], 0.02, 0.005), STEEL, { at: [0, 0.84, 0], finish: "metal" });
    cyl(S, LEATHER, 0, 0.83, 0, 0.022, 0.05, { finish: "cloth" });
  } else if (type === "lance" || id === 65) {
    cyl(S, 0x3a2a24, 0, 0.3, 0, 0.022, 1.0, { finish: "cloth" });
    S.add(lathe("lance", [[0.001, 0], [0.09, 0.0], [0.05, 0.25], [0.001, 0.62]]), 0xd8d0e8, { at: [0, 0.78, 0], size: [1, 1, 1], finish: "metal" });
    S.add(lathe("vamplate", [[0.001, 0.0], [0.11, 0.02], [0.03, 0.12], [0.001, 0.13]]), 0x8a2a3a, { at: [0, 0.05, 0], finish: "metal" });
    ball(S, 0xb04aff, 0, 1.38, 0, 0.03, { finish: "glow" });
  } else if (type === "axe" || id === 57) {
    cyl(S, WOOD, 0, 0.22, 0, 0.022, 0.82, { finish: "cloth" });
    S.add(slab("axehead", [[0, -0.1], [0.08, -0.06], [0.2, -0.16], [0.24, 0], [0.2, 0.16], [0.08, 0.06], [0, 0.1]], 0.03, 0.008), STEEL, { at: [0.015, 0.56, 0], finish: "metal" });
    S.add(slab("axehead", [[0, -0.1], [0.08, -0.06], [0.2, -0.16], [0.24, 0], [0.2, 0.16], [0.08, 0.06], [0, 0.1]], 0.03, 0.008), STEEL, { at: [-0.015, 0.56, 0], size: [-1, 1, 1], finish: "metal" });
    spike(S, STEEL, 0, 0.66, 0, 0.02, 0.08, { finish: "metal" });
  } else if (type === "hammer" || id === 27) {
    cyl(S, WOOD, 0, 0.18, 0, 0.026, 0.7, { finish: "cloth" });
    box(S, 0xb8a46a, 0, 0.55, 0, 0.32, 0.16, 0.16, { finish: "metal" });
    for (const x of [-1, 1]) cyl(S, 0x9a8650, x * 0.17, 0.55, 0, 0.09, 0.04, { rot: [0, 0, Math.PI / 2], finish: "metal" });
    for (const x of [-0.08, 0.08]) cyl(S, GOLD, x, 0.55, 0, 0.085, 0.02, { rot: [0, 0, Math.PI / 2], finish: "metal" });
  } else if (type === "flail" || id === 59) {
    cyl(S, WOOD, 0, 0.12, 0, 0.024, 0.46, { finish: "cloth" });
    for (let i = 0; i < 4; i++) S.add(P.thinTorus(), STEEL, { at: [0.02 * i, 0.38 + i * 0.05, 0], size: [0.022, 0.022, 0.022], rot: [0, i % 2 ? Math.PI / 2 : 0, 0], finish: "metal" });
    ball(S, 0x8f989a, 0.1, 0.62, 0, 0.075, { finish: "metal" });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      spike(S, 0xd8dee0, 0.1 + Math.sin(a) * 0.08, 0.62 + Math.cos(a) * 0.08, 0, 0.014, 0.05, { rot: [0, 0, -a], finish: "metal" });
    }
  } else if (type === "unarmed") {
    return null;
  } else sword(S);
  return S.build({ gradient: [-0.2, 1], shadeLow: 0.85 });
}

function darken(hex, k = 0.6) {
  return new THREE.Color(hex).multiplyScalar(k).getHex();
}
