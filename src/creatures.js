import * as THREE from "three";
import { P, Sculpt, wingGeometry, lathe, hash, sharedContactShadow } from "./kit.js";
import { shadeInCaves, CAVE_SHADE } from "./cave-shade.js";

/*
 * Every Ularn creature as a sculpted 3D model. Models face +Z (south, toward
 * the default camera), stand on y = 0 and fit inside one tile. Each species is
 * built once and cloned; clones share geometry and the kit's few materials.
 * Rigs name their moving parts so `animateCreature` can bring them to life.
 */

const ball = (s, hex, x, y, z, rx, ry = rx, rz = rx, o = {}) =>
  s.add(P.sphere(), hex, { at: [x, y, z], size: [rx, ry, rz], ...o });
const cap = (s, hex, x, y, z, w, h, d = w, o = {}) =>
  s.add(P.capsule(), hex, { at: [x, y, z], size: [w, h / 2, d], ...o });
const cyl = (s, hex, x, y, z, r, h, o = {}) => s.add(P.cylinder(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const cone = (s, hex, x, y, z, r, h, o = {}) => s.add(P.cone(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const spike = (s, hex, x, y, z, r, h, o = {}) => s.add(P.spike(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const box = (s, hex, x, y, z, w, h, d, o = {}) => s.add(P.box(), hex, { at: [x, y, z], size: [w, h, d], ...o });

function eyes(s, x, y, z, size, { iris = 0x1b1512, glow = null, gap = 1, spread = 0.12 } = {}) {
  const r = size * (glow != null ? 0.72 : 0.8);
  z += (size - r) * 0.35; // smaller eyes sit as far forward in the head
  for (const side of [-1, 1]) {
    const ex = x + side * spread * gap;
    if (glow != null) {
      ball(s, glow, ex, y, z, r, r, r * 0.6, { finish: "glow" });
    } else {
      ball(s, 0xb9ad97, ex, y, z, r, r * 0.86, r * 0.7, { finish: "gloss" });
      ball(s, iris, ex, y, z + r * 0.42, r * 0.66, r * 0.66, r * 0.4, { finish: "gloss" });
    }
  }
}

function weaponIn(s, kind, x, y, z, scale = 1, metal = 0xb8c3c8) {
  const k = scale;
  if (kind === "club") {
    cap(s, 0x6b4a2c, x, y + 0.12 * k, z + 0.02, 0.06 * k, 0.32 * k, 0.06 * k, { rot: [0.25, 0, 0] });
    ball(s, 0x5c3f25, x, y + 0.3 * k, z + 0.07, 0.07 * k);
  } else if (kind === "spear") {
    cyl(s, 0x7a5a36, x, y + 0.12 * k, z, 0.013 * k, 0.72 * k);
    spike(s, metal, x, y + 0.52 * k, z, 0.035 * k, 0.13 * k, { finish: "metal" });
  } else if (kind === "axe") {
    cyl(s, 0x6b4a2c, x, y + 0.08 * k, z, 0.016 * k, 0.5 * k);
    box(s, metal, x + 0.06 * k, y + 0.28 * k, z, 0.12 * k, 0.12 * k, 0.025 * k, { finish: "metal" });
  } else if (kind === "sword") {
    box(s, metal, x, y + 0.24 * k, z, 0.035 * k, 0.42 * k, 0.012 * k, { finish: "metal" });
    box(s, 0xc2a15a, x, y + 0.03 * k, z, 0.13 * k, 0.025 * k, 0.03 * k, { finish: "metal" });
    cyl(s, 0x4a3324, x, y - 0.04 * k, z, 0.016 * k, 0.1 * k);
  } else if (kind === "dagger") {
    box(s, metal, x, y + 0.11 * k, z, 0.03 * k, 0.18 * k, 0.01 * k, { finish: "metal" });
    box(s, 0x8b7046, x, y, z, 0.08 * k, 0.02 * k, 0.025 * k);
  } else if (kind === "staff") {
    cyl(s, 0x6d5134, x, y + 0.15 * k, z, 0.016 * k, 0.9 * k);
    ball(s, 0x8fe3ff, x, y + 0.62 * k, z, 0.05 * k, 0.05 * k, 0.05 * k, { finish: "glow" });
  } else if (kind === "bow") {
    s.add(P.thinTorus(), 0x7b5a35, { at: [x, y + 0.15 * k, z], size: [0.05 * k, 0.32 * k, 0.05 * k], rot: [0, Math.PI / 2, 0] });
  } else if (kind === "sack") {
    ball(s, 0x9b7a4c, x, y - 0.02, z - 0.05, 0.16 * k, 0.18 * k, 0.15 * k, { finish: "cloth" });
    ball(s, 0xf2c94c, x, y + 0.14 * k, z - 0.05, 0.06 * k, 0.03 * k, 0.06 * k, { finish: "metal" });
  }
}

/* Bipeds: everything from gnomes to demon princes. */
function humanoid(o) {
  const h = o.h ?? 0.9;
  const bulk = o.bulk ?? 1;
  const S = new Sculpt("creature");
  const legH = h * (o.legs ?? 0.37);
  const torsoH = h * 0.36;
  const headR = h * 0.116 * (o.head ?? 1);
  const w = 0.16 * bulk * (h / 0.9);
  const hipY = legH;
  const shoulderY = hipY + torsoH;
  const headY = shoulderY + headR * (o.neck ?? 0.9);
  const lean = o.hunch ?? 0;
  const skin = o.skin ?? 0xc9a27e;
  const cloth = o.cloth ?? 0x6a4b3a;
  const pants = o.pants ?? (o.robe ? cloth : 0x4a3d33);
  const boots = o.boots ?? 0x3b2f26;
  const bodyFinish = o.bodyFinish ?? "cloth";
  const chestZ = lean * 0.1;
  // Legs (or a robe that hides them).
  if (o.robe) {
    const flare = o.robeFlare ?? 1;
    S.add(lathe(`robe${flare}`, [[0.001, 0], [1.05 * flare, 0.02], [0.98 * flare, 0.08], [0.86, 0.35], [0.66, 0.8], [0.6, 1]]), cloth,
      { at: [0, 0, 0], size: [w * 1.6, hipY + torsoH * 0.55, w * 1.4], finish: bodyFinish });
    cyl(S, o.trim ?? 0xd8b765, 0, 0.03, 0, w * 1.66 * flare, 0.035, { finish: "metal" });
  } else {
    for (const side of [-1, 1]) {
      const leg = S.part(side < 0 ? "leg-l" : "leg-r", [side * w * 0.5, hipY, 0]);
      cap(leg, pants, side * w * 0.52, hipY * 0.58, 0, w * 0.66, hipY * 0.9, w * 0.7, { finish: "cloth" });
      // Boot: cuffed shaft plus a toe that points forward.
      cap(leg, boots, side * w * 0.52, hipY * 0.2, 0, w * 0.72, hipY * 0.38, w * 0.74, { finish: "cloth" });
      cap(leg, boots, side * w * 0.52, w * 0.17, w * 0.2, w * 0.66, w * 0.95, w * 0.5, { rot: [Math.PI / 2, 0, 0], finish: "cloth" });
      cyl(leg, o.cuff ?? 0x2a211b, side * w * 0.52, hipY * 0.37, 0, w * 0.4, hipY * 0.07, { finish: "cloth" });
    }
  }
  // Torso: a tunic that tapers from broad shoulders to the waist, with a hem.
  const body = S.part("body", [0, hipY, 0]);
  const tunic = lathe(`tunic${o.robe ? "r" : ""}`, [[0.001, -0.08], [0.9, -0.06], [0.98, 0.04], [0.82, 0.22], [0.86, 0.5], [1.0, 0.78], [0.92, 0.94], [0.55, 1.0], [0.001, 1.02]]);
  body.add(tunic, cloth, { at: [0, hipY - torsoH * 0.06, chestZ], size: [w * 1.12, torsoH * 1.04, w * 0.84], rot: [lean * 0.45, 0, 0], finish: bodyFinish });
  if (o.belly) ball(body, o.belly, 0, hipY + torsoH * 0.4, chestZ + w * 0.48, w * 0.72, torsoH * 0.36, w * 0.42);
  if (o.belt !== false && !o.robe) {
    cyl(body, o.belt ?? 0x3a2a1c, 0, hipY + torsoH * 0.14, chestZ, w * 0.96, torsoH * 0.11, { finish: "cloth" });
    // The buckle stands taller than the belt; flush with it, their faces fought.
    box(body, 0xcaa65a, 0, hipY + torsoH * 0.14, chestZ + w * 0.92, w * 0.32, torsoH * 0.16, w * 0.08, { finish: "metal" });
  }
  if (o.armor) {
    cap(body, o.armor, 0, hipY + torsoH * 0.64, chestZ + 0.01, w * 2.18, torsoH * 0.78, w * 1.62, { rot: [lean * 0.45, 0, 0], finish: "metal" });
    box(body, darker(o.armor, 0.7), 0, hipY + torsoH * 0.64, chestZ + w * 0.8, w * 0.12, torsoH * 0.6, w * 0.06, { finish: "metal" });
    for (const side of [-1, 1])
      ball(body, o.armor, side * w * 0.98, shoulderY - torsoH * 0.04, chestZ, w * 0.42, w * 0.28, w * 0.46, { finish: "metal", rot: [0, 0, -side * 0.35] });
  }
  // Arms on shoulder pivots: sleeve, forearm, a big readable hand.
  const armL = (o.arms ?? 1) * torsoH * 1.05;
  for (const side of [-1, 1]) {
    const arm = body.part(side < 0 ? "arm-l" : "arm-r", [side * w * 1.05, shoulderY - torsoH * 0.1, chestZ]);
    const ax = side * w * 1.18;
    cap(arm, o.sleeve ?? cloth, ax, shoulderY - armL * 0.3, chestZ, w * 0.56, armL * 0.62, w * 0.56, { finish: o.sleeveFinish ?? bodyFinish, rot: [0, 0, side * 0.08] });
    cap(arm, o.forearm ?? o.sleeve ?? skin, ax + side * w * 0.04, shoulderY - armL * 0.72, chestZ + 0.01, w * 0.46, armL * 0.5, w * 0.46, { finish: o.forearm || o.sleeve ? (o.sleeveFinish ?? bodyFinish) : "skin" });
    ball(arm, o.hands ?? skin, ax + side * w * 0.05, shoulderY - armL * 1.0, chestZ + 0.015, w * 0.34, w * 0.36, w * 0.3);
    if (o.claws) for (const c of [-1, 0, 1]) spike(arm, 0xe9e2cf, ax + side * w * 0.05 + c * w * 0.13, shoulderY - armL * 1.16, chestZ + 0.03, w * 0.07, w * 0.32, { rot: [Math.PI, 0, 0] });
    const grip = shoulderY - armL * 1.0;
    if (side > 0 && o.weapon) weaponIn(arm, o.weapon, ax + w * 0.05, grip, chestZ + 0.05, h / 0.9, o.weaponMetal);
    if (side < 0 && o.offhand) weaponIn(arm, o.offhand, ax - w * 0.05, grip, chestZ + 0.04, h / 0.9);
  }
  // Head with brow, mouth and features.
  const head = body.part("head", [0, shoulderY, chestZ]);
  const hz = chestZ + lean * 0.09;
  const face = o.face ?? skin;
  if (o.neckColor !== false) cyl(head, skin, 0, shoulderY + headR * 0.12, hz, headR * 0.42, headR * 0.45);
  ball(head, face, 0, headY, hz, headR, headR * (o.headTall ?? 1.02), headR * (o.headDeep ?? 0.98));
  if (o.snout) {
    cap(head, face, 0, headY - headR * 0.22, hz + headR * 0.78, headR * 0.72, headR * 0.78, headR * 0.86, { rot: [Math.PI / 2, 0, 0] });
    ball(head, 0x1c1410, 0, headY - headR * 0.12, hz + headR * 1.2, headR * 0.16, headR * 0.1, headR * 0.1, { finish: "gloss" });
  } else {
    ball(head, o.nose ?? face, 0, headY - headR * 0.08, hz + headR * 0.97, headR * 0.17, headR * 0.21, headR * 0.17);
    ball(head, o.mouth ?? 0x3a1c16, 0, headY - headR * 0.42, hz + headR * 0.86, headR * 0.28, headR * 0.06, headR * 0.12);
  }
  eyes(head, 0, headY + headR * 0.14, hz + headR * 0.83, headR * 0.19, { iris: o.iris, glow: o.glowEyes, spread: headR * 0.36 });
  // Brow ridge: a slight frown reads as "monster", a level one as "person".
  for (const side of [-1, 1])
    cap(head, o.brow ?? darker(face), side * headR * 0.36, headY + headR * 0.36, hz + headR * 0.88, headR * 0.12, headR * 0.42, headR * 0.12,
      { rot: [0, 0, Math.PI / 2 + side * (o.frown ?? 0.25)] });
  if (o.tusks) for (const side of [-1, 1]) spike(head, 0xf1ead2, side * headR * 0.34, headY - headR * 0.3, hz + headR * 0.86, headR * 0.1, headR * 0.4);
  if (o.ears === "pointy") for (const side of [-1, 1])
    spike(head, face, side * headR * 1.0, headY + headR * 0.18, hz, headR * 0.17, headR * 0.8, { rot: [0, 0, -side * 1.25] });
  if (o.ears === "big") for (const side of [-1, 1])
    ball(head, face, side * headR * 1.05, headY + headR * 0.15, hz, headR * 0.12, headR * 0.48, headR * 0.34, { rot: [0, 0, -side * 0.5] });
  if (o.beard) cone(head, o.beard, 0, headY - headR * 0.78, hz + headR * 0.56, headR * 0.64, headR * 1.15, { rot: [Math.PI + 0.25, 0, 0], finish: "cloth" });
  // A helm covers the hair: the two near-identical shells flickered.
  if (o.hair && o.hat !== "helm") ball(head, o.hair, 0, headY + headR * 0.24, hz - headR * 0.16, headR * 1.07, headR * 0.94, headR * 1.06, { finish: "cloth" });
  if (o.hat === "cone") {
    cone(head, o.hatColor ?? 0xb3382c, 0, headY + headR * 1.25, hz - headR * 0.1, headR * 0.98, headR * 1.85, { finish: "cloth", rot: [-0.18, 0, 0] });
    cyl(head, o.hatColor ?? 0xb3382c, 0, headY + headR * 0.42, hz, headR * 1.02, headR * 0.14, { finish: "cloth" });
  } else if (o.hat === "top") {
    cyl(head, o.hatColor ?? 0x24502e, 0, headY + headR * 1.25, hz, headR * 0.7, headR * 1.0, { finish: "cloth" });
    cyl(head, o.hatColor ?? 0x24502e, 0, headY + headR * 0.75, hz, headR * 1.25, headR * 0.12, { finish: "cloth" });
    cyl(head, 0xe8c547, 0, headY + headR * 0.9, hz, headR * 0.78, headR * 0.16, { finish: "metal" }); // band proud of the crown
  } else if (o.hat === "hood") {
    ball(head, o.hatColor ?? cloth, 0, headY + headR * 0.15, hz - headR * 0.18, headR * 1.22, headR * 1.16, headR * 1.16, { finish: "cloth" });
    spike(head, o.hatColor ?? cloth, 0, headY + headR * 0.9, hz - headR * 0.75, headR * 0.5, headR * 0.9, { rot: [-1.2, 0, 0], finish: "cloth" });
    if (!o.face) ball(head, 0x0b0b0e, 0, headY, hz + headR * 0.55, headR * 0.78, headR * 0.82, headR * 0.5, { finish: "cloth" });
  } else if (o.hat === "helm") {
    ball(head, o.hatColor ?? 0x8c969b, 0, headY + headR * 0.3, hz, headR * 1.08, headR * 0.82, headR * 1.08, { finish: "metal" });
  }
  if (o.crown) {
    cyl(head, 0xf0c74a, 0, headY + headR * 0.86, hz, headR * 0.74, headR * 0.24, { finish: "metal" });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      spike(head, 0xf0c74a, Math.sin(a) * headR * 0.68, headY + headR * 1.12, hz + Math.cos(a) * headR * 0.68, headR * 0.16, headR * 0.42, { finish: "metal" });
    }
    ball(head, 0xd8344a, 0, headY + headR * 0.9, hz + headR * 0.74, headR * 0.1, headR * 0.1, headR * 0.06, { finish: "gloss" });
  }
  if (o.horns) for (const side of [-1, 1]) {
    const len = headR * (o.hornLength ?? 1.2);
    cap(head, o.hornColor ?? 0xe2d7bd, side * headR * 0.66, headY + headR * 0.72, hz - headR * 0.05, headR * 0.3, len * 0.55, headR * 0.3, { rot: [-0.2, 0, -side * 0.75] });
    spike(head, o.hornColor ?? 0xe2d7bd, side * (headR * 0.66 + len * 0.42), headY + headR * 0.72 + len * 0.42, hz - headR * 0.12, headR * 0.15, len * 0.6, { rot: [-0.3, 0, -side * 0.2] });
  }
  if (o.cape) {
    const cape = body.part("cape", [0, shoulderY, chestZ - w * 0.62]);
    cape.add(lathe("cape", [[0.001, 0], [0.62, 0.02], [0.9, 0.4], [1.0, 1.0]], 14), o.cape,
      { at: [0, shoulderY - torsoH * 1.25, chestZ - w * 0.7], size: [w * 1.2, torsoH * 1.25, w * 0.32], rot: [0, 0, 0], finish: "cloth" });
  }
  if (o.wings) {
    for (const side of [-1, 1]) {
      const root = [side * w * 0.55, shoulderY - torsoH * 0.12, chestZ - w * 0.7];
      const wing = body.part(side < 0 ? "wing-l" : "wing-r", root);
      const span = o.wingSpan ?? h * 0.42;
      wing.add(wingGeometry(), o.wings, { at: root, size: [side * span, span * 0.85, 1], rot: [0.25, side * 0.95, side * 0.15], finish: "membrane" });
      cap(wing, darker(o.wings), root[0] + side * span * 0.3, root[1] + span * 0.36, root[2] - span * 0.35, span * 0.06, span * 0.75, span * 0.06,
        { rot: [0.25, side * 0.95, -side * 0.95] });
    }
  }
  if (o.tail) {
    const tail = body.part("tail", [0, hipY + torsoH * 0.08, chestZ - w * 0.7]);
    cap(tail, o.tail, 0, hipY * 0.62, chestZ - w * 1.35, w * 0.3, hipY * 1.0, w * 0.3, { rot: [-2.15, 0, 0] });
    spike(tail, o.tail, 0, hipY * 0.2, chestZ - w * 1.95, w * 0.24, w * 0.55, { rot: [-1.7, 0, 0] });
  }
  if (o.weaponBack) weaponIn(body, o.weaponBack, w * 0.3, hipY + torsoH * 0.25, chestZ - w * 0.95, h / 0.9);
  if (o.flames) {
    const flames = body.part("flames", [0, shoulderY, chestZ]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const big = i % 3 === 0;
      cone(flames, big ? 0xff7a1e : i % 2 ? 0xffb43c : 0xffe27a, Math.sin(a) * w * 1.0, shoulderY + torsoH * (big ? 0.2 : 0.05), chestZ + Math.cos(a) * w * 0.75,
        w * (big ? 0.2 : 0.14), torsoH * (big ? 0.8 : 0.55), { finish: "glow" });
    }
  }
  const model = S.build({ gradient: [0, h * 1.1] });
  return finish(model, { rig: "biped", height: h, shadow: w * 2.6 });
}
const darker = (hex, k = 0.55) => {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return c.getHex();
};

/* Four-legged beasts: jackals, hounds, lizards, rothes, forvalakas. */
function quadruped(o) {
  const S = new Sculpt("creature");
  const len = o.len ?? 0.56;
  const legH = o.legH ?? 0.2;
  const bodyR = o.bodyR ?? 0.12;
  const coat = o.coat ?? 0x9a7a52;
  const belly = o.belly ?? coat;
  const bodyY = legH + bodyR * 0.8;
  const front = len * 0.3, back = -len * 0.3;
  const body = S.part("body", [0, bodyY, 0]);
  // Deep chest, narrower waist, rounded haunch: an animal, not a sausage.
  ball(body, coat, 0, bodyY + bodyR * 0.05, front, bodyR * 1.12, bodyR * 1.08, bodyR * 1.1);
  cap(body, coat, 0, bodyY, 0, bodyR * 1.75, len * 0.6, bodyR * 1.6, { rot: [Math.PI / 2, 0, 0] });
  ball(body, coat, 0, bodyY + bodyR * 0.02, back, bodyR * 1.0, bodyR * 0.98, bodyR * 1.05);
  ball(body, belly, 0, bodyY - bodyR * 0.42, front * 0.4, bodyR * 0.78, bodyR * 0.5, len * 0.36);
  if (o.saddle) ball(body, o.saddle, 0, bodyY + bodyR * 0.7, 0, bodyR * 0.85, bodyR * 0.35, len * 0.32);
  if (o.spots) for (let i = 0; i < 9; i++)
    ball(body, o.spots, (hash(i) - 0.5) * bodyR * 1.5, bodyY + bodyR * (0.65 + hash(i + 9) * 0.3), (hash(i + 3) - 0.5) * len * 0.85, bodyR * 0.2, bodyR * 0.08, bodyR * 0.22);
  if (o.stripes) for (let i = 0; i < 5; i++)
    cap(body, o.stripes, 0, bodyY + bodyR * 0.62, back + i * (front - back) / 4, bodyR * 0.24, bodyR * 1.5, bodyR * 0.16, { rot: [0, 0, Math.PI / 2] });
  if (o.mane) cap(body, o.mane, 0, bodyY + bodyR * 0.85, front * 1.15, bodyR * 1.35, bodyR * 2.2, bodyR * 1.1, { rot: [0.9, 0, 0], finish: "cloth" });
  if (o.ridge) for (let i = 0; i < 6; i++)
    spike(body, o.ridge, 0, bodyY + bodyR * 0.98, front - i * (front - back) / 5, bodyR * 0.16, bodyR * 0.55, { rot: [-0.35, 0, 0] });
  // Legs: upper limb plus a darker paw, set slightly outside the body.
  for (const [i, lx, lz] of [[0, -1, 1], [1, 1, 1], [2, -1, -1], [3, 1, -1]]) {
    const x = lx * bodyR * 0.72, z = lz > 0 ? front * 0.95 : back * 0.95;
    const leg = S.part(`leg-${i}`, [x, bodyY - bodyR * 0.2, z]);
    cap(leg, coat, x, bodyY * 0.62, z, bodyR * 0.62, bodyY * 0.68, bodyR * 0.7);
    cap(leg, o.shin ?? coat, x * 1.02, bodyY * 0.28, z + 0.005, bodyR * 0.44, bodyY * 0.5, bodyR * 0.46);
    ball(leg, o.paw ?? darker(coat, 0.4), x * 1.04, 0.03, z + bodyR * 0.12, bodyR * 0.3, bodyR * 0.2, bodyR * 0.38);
  }
  // Neck and head, leaning forward from the chest.
  const headR = o.headR ?? bodyR * 1.22;
  const neckZ = front + bodyR * 0.55;
  const headY = bodyY + bodyR * (o.headUp ?? 1.25);
  const head = body.part("head", [0, bodyY + bodyR * 0.3, front + bodyR * 0.4]);
  cap(head, coat, 0, bodyY + bodyR * 0.55, neckZ, headR * 1.15, headR * 1.3, headR * 1.05, { rot: [0.75, 0, 0] });
  ball(head, o.face ?? coat, 0, headY, neckZ + headR * 0.45, headR, headR * 0.9, headR * 1.02);
  const snout = o.snout ?? 0.9;
  if (snout > 0) {
    cap(head, o.muzzle ?? belly, 0, headY - headR * 0.28, neckZ + headR * (0.9 + snout * 0.38), headR * 0.68, headR * snout * 1.1, headR * 0.6, { rot: [Math.PI / 2 - 0.12, 0, 0] });
    ball(head, 0x17110e, 0, headY - headR * 0.14, neckZ + headR * (0.98 + snout * 0.82), headR * 0.17, headR * 0.12, headR * 0.12, { finish: "gloss" });
    ball(head, o.mouthColor ?? 0x2a1210, 0, headY - headR * 0.52, neckZ + headR * (0.9 + snout * 0.5), headR * 0.34, headR * 0.05, headR * snout * 0.4);
  }
  eyes(head, 0, headY + headR * 0.24, neckZ + headR * 1.08, headR * 0.19, { glow: o.glowEyes, iris: o.iris ?? 0x2a1e10, spread: headR * 0.44 });
  for (const side of [-1, 1]) cap(head, darker(o.face ?? coat), side * headR * 0.42, headY + headR * 0.46, neckZ + headR * 1.0, headR * 0.12, headR * 0.4, headR * 0.12, { rot: [0, 0, Math.PI / 2 + side * 0.3] });
  if (o.ears !== false) for (const side of [-1, 1]) {
    if (o.ears === "round") {
      ball(head, coat, side * headR * 0.62, headY + headR * 0.78, neckZ + headR * 0.3, headR * 0.32, headR * 0.32, headR * 0.12);
      ball(head, 0xd9a0a0, side * headR * 0.62, headR * 0.78 + headY, neckZ + headR * 0.36, headR * 0.2, headR * 0.2, headR * 0.06);
    } else {
      spike(head, coat, side * headR * 0.55, headY + headR * 0.9, neckZ + headR * 0.25, headR * 0.28, headR * 0.75, { rot: [-0.2, 0, -side * 0.28] });
    }
  }
  if (o.horns) for (const side of [-1, 1]) {
    cap(head, o.horns, side * headR * 0.85, headY + headR * 0.68, neckZ + headR * 0.35, headR * 0.26, headR * 0.7, headR * 0.26, { rot: [0.1, 0, -side * 1.35] });
    spike(head, o.horns, side * headR * 1.35, headY + headR * 1.0, neckZ + headR * 0.35, headR * 0.13, headR * 0.6, { rot: [0.1, 0, -side * 0.2] });
  }
  if (o.fangs) for (const side of [-1, 1])
    spike(head, 0xf1ead2, side * headR * 0.22, headY - headR * 0.62, neckZ + headR * 1.4, headR * 0.06, headR * 0.3, { rot: [Math.PI, 0, 0] });
  if (o.torso) { // centaur: a rider's torso grows from the shoulders
    cap(head, o.torso.cloth, 0, bodyY + bodyR * 1.65, front + bodyR * 0.2, bodyR * 1.5, bodyR * 2.1, bodyR * 1.15, { finish: "cloth" });
    for (const side of [-1, 1]) cap(head, o.torso.skin, side * bodyR * 0.85, bodyY + bodyR * 1.45, front + bodyR * 0.45, bodyR * 0.38, bodyR * 1.5, bodyR * 0.38, { rot: [0.6, 0, side * 0.2] });
    ball(head, o.torso.skin, 0, bodyY + bodyR * 3.05, front + bodyR * 0.25, bodyR * 0.6);
    ball(head, o.torso.hair, 0, bodyY + bodyR * 3.22, front + bodyR * 0.12, bodyR * 0.63, bodyR * 0.55, bodyR * 0.6, { finish: "cloth" });
    eyes(head, 0, bodyY + bodyR * 3.1, front + bodyR * 0.75, bodyR * 0.1, { spread: bodyR * 0.24 });
    weaponIn(head, "bow", bodyR * 0.95, bodyY + bodyR * 1.3, front + bodyR * 0.8, 1);
  }
  // Tail: hangs back and down, swishes from its root.
  const tl = o.tailLen ?? 0.26;
  const tail = S.part("tail", [0, bodyY + bodyR * 0.35, back - bodyR * 0.85]);
  cap(tail, o.tailColor ?? coat, 0, bodyY + bodyR * 0.15 - tl * 0.25, back - bodyR * 0.85 - tl * 0.4, bodyR * (o.tailThick ?? 0.38), tl, bodyR * (o.tailThick ?? 0.38), { rot: [-2.2, 0, 0] });
  if (o.tailTip) ball(tail, o.tailTip, 0, bodyY - tl * 0.55, back - bodyR * 0.85 - tl * 0.75, bodyR * 0.3);
  if (o.fire) {
    const flames = body.part("flames", [0, bodyY + bodyR, 0]);
    for (let i = 0; i < 5; i++)
      cone(flames, i % 2 ? 0xff7b25 : 0xffc04a, (hash(i) - 0.5) * bodyR * 0.8, bodyY + bodyR * 1.15, front - i * (front - back) / 4, bodyR * 0.26, bodyR * 0.95, { finish: "glow" });
  }
  const model = S.build({ gradient: [0, bodyY + bodyR * 1.5] });
  return finish(model, { rig: "quad", height: headY + headR, shadow: Math.max(len, bodyR * 3) * 0.95, sx: bodyR * 3.4, sz: len * 1.5 });
}

/* Insects and bugs: ants, centipedes, assassin bugs, bitbugs, umber hulks' kin. */
function insect(o) {
  const S = new Sculpt("creature");
  const shell = o.shell ?? 0x3d2a1f;
  const r = o.r ?? 0.1;
  const segs = o.segments ?? 3;
  const y = r * 1.25;
  const body = S.part("body", [0, y, 0]);
  const zs = [];
  for (let i = 0; i < segs; i++) {
    const t = segs === 1 ? 0.5 : i / (segs - 1);
    const z = (0.5 - t) * (o.len ?? 0.55);
    zs.push(z);
    const big = segs > 4 ? 1 : i === segs - 1 ? 1.45 : i === 0 ? 0.95 : 0.8;
    ball(body, i % 2 && o.stripe ? o.stripe : shell, 0, y + (segs > 4 ? 0 : (i === segs - 1 ? r * 0.25 : 0)), z, r * big, r * big * 0.85, r * big * (segs > 4 ? 0.9 : 1.15), { finish: "gloss" });
  }
  const headZ = zs[0] + r * 0.9;
  eyes(body, 0, y + r * 0.35, headZ, r * 0.28, { glow: o.glowEyes, iris: 0x111111, spread: r * 0.55 });
  for (const side of [-1, 1]) {
    s_antenna(body, o.antenna ?? shell, side, r, y, headZ);
    if (o.mandibles !== false) spike(body, o.mandibleColor ?? 0x2a1a12, side * r * 0.35, y - r * 0.4, headZ + r * 0.35, r * 0.12, r * 0.6, { rot: [1.9, 0, side * 0.35] });
  }
  const legCount = o.legPairs ?? 3;
  for (let i = 0; i < legCount; i++) {
    const z = segs > 4 ? zs[Math.min(segs - 1, Math.floor((i / legCount) * segs))] : (zs[1] ?? 0) + (1 - i) * r * 0.7;
    for (const side of [-1, 1]) {
      const leg = S.part(`leg-${i}-${side < 0 ? "l" : "r"}`, [side * r * 0.6, y, z]);
      cap(leg, o.legs ?? shell, side * r * 1.4, y + r * 0.1, z, r * 0.16, r * 1.5, r * 0.16, { rot: [0, 0, side * 1.25] });
      cap(leg, o.legs ?? shell, side * r * 2.25, y * 0.45, z, r * 0.13, y * 1.05, r * 0.13, { rot: [0, 0, -side * 0.35] });
    }
  }
  if (o.stinger) spike(body, o.stinger, 0, y + r * 0.9, zs[segs - 1] - r * 1.3, r * 0.2, r * 0.9, { rot: [-2.2, 0, 0] });
  const model = S.build({ gradient: [0, y + r * 1.5] });
  return finish(model, { rig: "insect", height: y + r * 1.2, shadow: (o.len ?? 0.55) * 0.75, sx: r * 5, sz: (o.len ?? 0.55) + r * 2 });
}
function s_antenna(s, hex, side, r, y, headZ) {
  cap(s, hex, side * r * 0.3, y + r * 0.95, headZ + r * 0.35, r * 0.06, r * 1.1, r * 0.06, { rot: [0.7, 0, -side * 0.45] });
  ball(s, hex, side * r * 0.55, y + r * 1.45, headZ + r * 0.75, r * 0.1);
}

/* Serpents and worms: a chain of animated segments. */
function serpent(o) {
  const S = new Sculpt("creature");
  const n = o.segments ?? 8;
  const r = o.r ?? 0.075;
  const len = o.len ?? 0.72;
  const scale = o.scale ?? 0x4f7a3a;
  const segLen = (len / n) * 1.7;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const z = (0.5 - t) * len;
    const rr = r * (1 - t * 0.62);
    const seg = S.part(`seg-${i}`, [0, rr, z]);
    // Overlapping capsules along the body read as one smooth coil. Each turns a
    // little on its own axis, so no two neighbours' facets share a plane.
    const twist = (i % 3) * 0.07;
    cap(seg, scale, 0, rr * 0.95, z, rr * 2.1, segLen, rr * 1.95, { rot: [Math.PI / 2, twist, 0] });
    cap(seg, o.belly ?? 0xd8c98f, 0, rr * 0.42, z, rr * 1.4, segLen * 0.9, rr * 0.9, { rot: [Math.PI / 2, twist, 0] });
    if (o.band && i % 2 === 0) ball(seg, o.band, 0, rr * 1.78, z, rr * 0.62, rr * 0.16, rr * 0.95);
    if (o.spines && i % 2 === 1) spike(seg, o.spines, 0, rr * 2.0, z, rr * 0.32, rr * 0.9, { rot: [-0.3, 0, 0] });
  }
  if (!o.face) spike(S, scale, 0, r * 0.3, -len / 2 - r * 0.35, r * 0.22, r * 1.2, { rot: [-Math.PI / 2, 0, 0] });
  // Raised neck and head at the front.
  const head = S.part("head", [0, r, len / 2]);
  const hy = o.rear ?? r * 3.2;
  cap(head, scale, 0, hy * 0.55, len / 2 + r * 0.25, r * 1.7, hy, r * 1.55, { rot: [-0.3, 0, 0] });
  if (o.hood) for (const side of [-1, 1]) ball(head, o.hood, side * r * 1.1, hy * 0.95, len / 2 + r * 0.1, r * 1.5, r * 2.2, r * 0.45, { rot: [0, side * 0.35, 0] });
  if (o.face) {
    ball(head, o.face, 0, hy + r * 0.9, len / 2 + r * 0.5, r * 1.5);
    ball(head, o.hair ?? 0x1c1712, 0, hy + r * 1.25, len / 2 + r * 0.25, r * 1.58, r * 1.3, r * 1.45, { finish: "cloth" });
    cap(head, o.hair ?? 0x1c1712, 0, hy, len / 2 - r * 0.6, r * 1.4, r * 2.4, r * 0.7, { finish: "cloth" });
    eyes(head, 0, hy + r * 1.0, len / 2 + r * 1.72, r * 0.27, { spread: r * 0.55, glow: o.glowEyes });
  } else {
    // A wedge-shaped viper head.
    ball(head, scale, 0, hy + r * 0.35, len / 2 + r * 1.0, r * 1.45, r * 0.95, r * 1.85);
    ball(head, o.band ?? darker(scale), 0, hy + r * 0.95, len / 2 + r * 0.9, r * 0.9, r * 0.25, r * 1.3);
    eyes(head, 0, hy + r * 0.7, len / 2 + r * 1.75, r * 0.3, { glow: o.glowEyes ?? 0xffd23a, spread: r * 0.75 });
    if (o.fangs !== false) for (const side of [-1, 1]) spike(head, 0xf3ecd8, side * r * 0.42, hy - r * 0.2, len / 2 + r * 2.2, r * 0.14, r * 0.55, { rot: [Math.PI, 0, 0] });
    cap(head, 0xc2304a, 0, hy - r * 0.05, len / 2 + r * 2.55, r * 0.12, r * 0.8, r * 0.12, { rot: [Math.PI / 2, 0, 0] });
  }
  if (o.wings) for (const side of [-1, 1]) {
    const root = [side * r * 0.9, r * 1.9, len * 0.18];
    const wing = S.part(side < 0 ? "wing-l" : "wing-r", root);
    wing.add(wingGeometry(), o.wings, { at: root, size: [side * 0.3, 0.24, 1], rot: [-0.25, side * 0.4, 0], finish: "membrane" });
  }
  const model = S.build({ gradient: [0, hy + r * 2] });
  return finish(model, { rig: "serpent", height: hy + r * 2, shadow: len * 0.6, segments: n, sx: r * 5, sz: len * 1.1 });
}

/* Dragons: a heavy quadruped body, long neck, horned head, wings and tail. */
function dragon(o) {
  const S = new Sculpt("creature");
  const scale = o.scale ?? 0x9b2a22;
  const belly = o.belly ?? 0xe0b36a;
  const k = (o.size ?? 1) * 0.9;
  const bodyY = 0.32 * k;
  const body = S.part("body", [0, bodyY, 0]);
  ball(body, scale, 0, bodyY, -0.02 * k, 0.19 * k, 0.16 * k, 0.34 * k);
  ball(body, scale, 0, bodyY + 0.02 * k, 0.17 * k, 0.16 * k, 0.15 * k, 0.16 * k);
  ball(body, belly, 0, bodyY - 0.07 * k, 0.04 * k, 0.13 * k, 0.09 * k, 0.26 * k);
  for (let i = 0; i < 6; i++) spike(body, o.spines ?? 0xe8d6a6, 0, bodyY + 0.18 * k - i * 0.012 * k, (0.22 - i * 0.1) * k, 0.03 * k, 0.1 * k, { rot: [-0.4, 0, 0] });
  for (const [i, lx, lz] of [[0, -1, 1], [1, 1, 1], [2, -1, -1], [3, 1, -1]]) {
    const x = lx * 0.15 * k, z = lz * 0.17 * k;
    const leg = S.part(`leg-${i}`, [x, bodyY - 0.05 * k, z]);
    cap(leg, scale, x, (bodyY - 0.05 * k) * 0.5, z, 0.1 * k, bodyY, 0.11 * k);
    for (const c of [-1, 0, 1]) spike(leg, 0xeee6d3, x + c * 0.025 * k, 0.02, z + 0.06 * k, 0.012 * k, 0.05 * k, { rot: [Math.PI / 2, 0, 0] });
  }
  const head = S.part("head", [0, bodyY + 0.1 * k, 0.24 * k]);
  cap(head, scale, 0, bodyY + 0.2 * k, 0.3 * k, 0.12 * k, 0.3 * k, 0.12 * k, { rot: [0.55, 0, 0] });
  const hy = bodyY + 0.36 * k, hz = 0.38 * k;
  ball(head, scale, 0, hy, hz, 0.12 * k, 0.1 * k, 0.13 * k);
  ball(head, belly, 0, hy - 0.06 * k, hz + 0.1 * k, 0.07 * k, 0.03 * k, 0.09 * k);
  cap(head, scale, 0, hy - 0.025 * k, hz + 0.12 * k, 0.1 * k, 0.16 * k, 0.08 * k, { rot: [Math.PI / 2, 0, 0] });
  eyes(head, 0, hy + 0.035 * k, hz + 0.07 * k, 0.022 * k, { glow: o.eyes ?? 0xffd54a, spread: 0.06 * k });
  for (const side of [-1, 1]) {
    spike(head, o.horns ?? 0xf0e5c8, side * 0.055 * k, hy + 0.08 * k, hz - 0.06 * k, 0.022 * k, 0.16 * k, { rot: [-0.9, 0, -side * 0.35] });
    spike(head, 0xf3ecd8, side * 0.03 * k, hy - 0.07 * k, hz + 0.17 * k, 0.01 * k, 0.04 * k, { rot: [Math.PI, 0, 0] });
  }
  if (o.breath) ball(head, o.breath, 0, hy - 0.04 * k, hz + 0.24 * k, 0.025 * k, 0.02 * k, 0.03 * k, { finish: "glow" });
  for (const side of [-1, 1]) {
    const wing = body.part(side < 0 ? "wing-l" : "wing-r", [side * 0.12 * k, bodyY + 0.14 * k, 0.04 * k]);
    wing.add(wingGeometry(), o.membrane ?? scale, { at: [side * 0.12 * k, bodyY + 0.14 * k, 0.04 * k], size: [side * 0.4 * k, 0.36 * k, 1], rot: [0.3, side * 0.7, side * 0.1], finish: "membrane" });
    cap(wing, darker(scale), side * 0.24 * k, bodyY + 0.3 * k, -0.08 * k, 0.03 * k, 0.42 * k, 0.03 * k, { rot: [0.3, side * 0.7, -side * 1.0] });
  }
  const tail = S.part("tail", [0, bodyY, -0.3 * k]);
  cap(tail, scale, 0, bodyY - 0.12 * k, -0.5 * k, 0.11 * k, 0.44 * k, 0.11 * k, { rot: [-2.0, 0, 0] });
  spike(tail, o.spines ?? 0xe8d6a6, 0, bodyY - 0.26 * k, -0.74 * k, 0.06 * k, 0.14 * k, { rot: [-1.9, 0, 0] });
  const model = S.build({ gradient: [0, hy + 0.1 * k] });
  return finish(model, { rig: "dragon", height: hy + 0.15 * k, shadow: 0.55 * k, sx: 0.9 * k, sz: 1.2 * k });
}

/* The lemming: a plump, whiskered field rodent. */
function rodent(o = {}) {
  const S = new Sculpt("creature");
  const fur = o.fur ?? 0xc8863e;
  const cream = o.cream ?? 0xf3dfc0;
  const body = S.part("body", [0, 0.13, 0]);
  ball(body, fur, 0, 0.15, -0.02, 0.17, 0.14, 0.2);
  ball(body, cream, 0, 0.11, 0.06, 0.12, 0.09, 0.13);
  ball(body, fur, 0, 0.21, -0.07, 0.13, 0.08, 0.13); // back fluff
  const head = body.part("head", [0, 0.17, 0.12]);
  ball(head, fur, 0, 0.2, 0.16, 0.115, 0.1, 0.105);
  ball(head, cream, 0, 0.165, 0.235, 0.07, 0.055, 0.05);
  ball(head, 0xd9778a, 0, 0.185, 0.29, 0.018, 0.014, 0.012, { finish: "gloss" });
  eyes(head, 0, 0.225, 0.235, 0.024, { iris: 0x0d0907, spread: 0.055 });
  for (const side of [-1, 1]) {
    ball(head, fur, side * 0.075, 0.29, 0.12, 0.04, 0.045, 0.018);
    ball(head, 0xe8a7a5, side * 0.075, 0.29, 0.128, 0.026, 0.03, 0.008);
    for (const t of [-1, 1]) cyl(head, 0xf7efe2, side * 0.06, 0.18 + t * 0.008, 0.26, 0.0025, 0.09, { rot: [0, 0, Math.PI / 2 + side * t * 0.18] });
  }
  for (const [i, x, z] of [[0, -0.09, 0.09], [1, 0.09, 0.09], [2, -0.1, -0.1], [3, 0.1, -0.1]]) {
    const foot = S.part(`leg-${i}`, [x, 0.04, z]);
    ball(foot, 0xe7b9a5, x, 0.02, z + 0.02, 0.035, 0.022, 0.045);
  }
  const tail = S.part("tail", [0, 0.1, -0.2]);
  ball(tail, cream, 0, 0.1, -0.215, 0.025);
  const model = S.build({ gradient: [0, 0.32] });
  return finish(model, { rig: "quad", height: 0.32, shadow: 0.24, sx: 0.36, sz: 0.48 });
}

function floatingEye(o = {}) {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0.48, 0]);
  ball(body, 0xefe9dc, 0, 0.48, 0, 0.22, 0.22, 0.22, { finish: "gloss" });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ball(body, 0xc4364b, Math.sin(a) * 0.19, 0.48 + Math.cos(a) * 0.17, 0.08, 0.012, 0.06, 0.01, { rot: [0, 0, -a] });
  }
  const iris = body.part("head", [0, 0.48, 0.1]);
  ball(iris, o.iris ?? 0x2f7fb5, 0, 0.48, 0.17, 0.11, 0.11, 0.06, { finish: "gloss" });
  ball(iris, 0x050505, 0, 0.48, 0.215, 0.05, 0.05, 0.03, { finish: "gloss" });
  ball(iris, 0xffffff, 0.03, 0.51, 0.235, 0.014, 0.014, 0.008, { finish: "glow" });
  ball(body, 0x8f8a7c, 0, 0.62, 0.02, 0.2, 0.08, 0.2); // brow
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const t = body.part(`leg-${i}`, [Math.sin(a) * 0.1, 0.3, Math.cos(a) * 0.1]);
    cap(t, 0xb98f8a, Math.sin(a) * 0.12, 0.22, Math.cos(a) * 0.12, 0.022, 0.16, 0.022, { rot: [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4] });
  }
  const model = S.build({ gradient: [0.1, 0.72] });
  return finish(model, { rig: "float", height: 0.72, shadow: 0.26, float: 0.04, sx: 0.5, sz: 0.5 });
}

function ghost(o) {
  const S = new Sculpt("creature");
  const h = o.h ?? 0.9;
  const body = S.part("body", [0, h * 0.4, 0]);
  const fin = o.finish ?? "ghost";
  body.add(lathe("ghost", [[0.001, 0], [0.95, 0.05], [0.7, 0.12], [0.9, 0.2], [0.72, 0.45], [0.55, 0.8], [0.001, 1.02]]), o.robe ?? 0x8fb3c8,
    { at: [0, h * 0.06, 0], size: [h * 0.32, h * 0.8, h * 0.3], finish: fin });
  ball(body, o.hood ?? o.robe ?? 0x8fb3c8, 0, h * 0.82, 0.01, h * 0.17, h * 0.19, h * 0.17, { finish: fin });
  ball(body, 0x07080c, 0, h * 0.8, h * 0.09, h * 0.12, h * 0.13, h * 0.07, { finish: "cloth" });
  eyes(body, 0, h * 0.82, h * 0.15, h * 0.028, { glow: o.eyes ?? 0x9ff7ff, spread: h * 0.05 });
  for (const side of [-1, 1]) {
    const arm = body.part(side < 0 ? "arm-l" : "arm-r", [side * h * 0.17, h * 0.62, 0]);
    cap(arm, o.robe ?? 0x8fb3c8, side * h * 0.25, h * 0.5, h * 0.08, h * 0.08, h * 0.32, h * 0.08, { rot: [0.7, 0, side * 0.35], finish: fin });
    if (o.claws) ball(arm, 0xd9e7ef, side * h * 0.3, h * 0.38, h * 0.2, h * 0.04, h * 0.04, h * 0.04, { finish: "glow" });
  }
  const model = S.build({ gradient: [0, h] });
  return finish(model, { rig: "float", height: h, shadow: h * 0.28, float: o.float ?? 0.08, sx: h * 0.6, sz: h * 0.6 });
}

function blob(o) {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0, 0]);
  const c = o.color ?? 0xd9c43c;
  const lumps = o.lumps ?? 7;
  for (let i = 0; i < lumps; i++) {
    const a = (i / lumps) * Math.PI * 2;
    const rr = (o.r ?? 0.3) * (0.42 + hash(i + (o.seed ?? 1)) * 0.3);
    ball(body, i % 3 === 0 && o.accent ? o.accent : c, Math.sin(a) * (o.r ?? 0.3) * 0.55, rr * 0.7, Math.cos(a) * (o.r ?? 0.3) * 0.5, rr, rr * 0.8, rr, { finish: o.finish ?? "gloss" });
  }
  ball(body, c, 0, (o.r ?? 0.3) * 0.75, 0, (o.r ?? 0.3) * 0.7, (o.r ?? 0.3) * 0.7, (o.r ?? 0.3) * 0.7, { finish: o.finish ?? "gloss" });
  if (o.spores) for (let i = 0; i < 9; i++)
    ball(body, o.spores, (hash(i + 4) - 0.5) * 0.5, 0.1 + hash(i + 7) * 0.4, (hash(i + 2) - 0.5) * 0.45, 0.018, 0.018, 0.018, { finish: "glow" });
  if (o.vines) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    cap(body, o.vines, Math.sin(a) * 0.3, 0.12, Math.cos(a) * 0.3, 0.035, 0.32, 0.035, { rot: [Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2], finish: "cloth" });
  }
  if (o.eyes) eyes(body, 0, (o.r ?? 0.3) * 1.15, (o.r ?? 0.3) * 0.62, 0.04, { glow: o.eyes, spread: 0.08 });
  const model = S.build({ gradient: [0, (o.r ?? 0.3) * 1.6] });
  return finish(model, { rig: "blob", height: (o.r ?? 0.3) * 1.6, shadow: (o.r ?? 0.3) * 1.15 });
}

function cube(o = {}) {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0, 0]);
  box(body, o.color ?? 0x6fd6a3, 0, 0.36, 0, 0.72, 0.7, 0.72, { finish: "glass" });
  // Undigested adventurer leftovers.
  ball(body, 0xe6dfcc, -0.12, 0.25, 0.05, 0.08, 0.07, 0.08);
  box(body, 0x9aa3a6, 0.14, 0.4, -0.08, 0.04, 0.22, 0.015, { finish: "metal", rot: [0.4, 0.3, 0.8] });
  ball(body, 0xf0c64a, 0.05, 0.12, 0.12, 0.04, 0.012, 0.04, { finish: "metal" });
  const model = S.build({ gradient: [0, 0.75] });
  return finish(model, { rig: "blob", height: 0.72, shadow: 0.42 });
}

function fungus(o) {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0, 0]);
  cyl(body, 0xe6dbc6, 0, 0.18, 0, 0.07, 0.36);
  body.add(lathe("cap", [[0.001, 0.0], [1, 0.05], [0.92, 0.32], [0.55, 0.62], [0.001, 0.72]]), o.cap ?? 0x8a3cc8,
    { at: [0, 0.32, 0], size: [0.3, 0.32, 0.3], finish: "gloss" });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    ball(body, o.dots ?? 0xf0d8ff, Math.sin(a) * 0.17, 0.48, Math.cos(a) * 0.17, 0.03, 0.015, 0.03);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const t = body.part(`leg-${i}`, [Math.sin(a) * 0.08, 0.2, Math.cos(a) * 0.08]);
    cap(t, o.tendril ?? 0xb469e6, Math.sin(a) * 0.2, 0.17, Math.cos(a) * 0.2, 0.025, 0.3, 0.025, { rot: [Math.cos(a) * 1.0, 0, -Math.sin(a) * 1.0] });
  }
  eyes(body, 0, 0.26, 0.07, 0.022, { glow: o.eyes ?? 0xfff07a, spread: 0.04 });
  const model = S.build({ gradient: [0, 0.6] });
  return finish(model, { rig: "blob", height: 0.6, shadow: 0.3 });
}

function urchin() {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0.24, 0]);
  ball(body, 0x3f8f3a, 0, 0.24, 0, 0.17, 0.15, 0.17, { finish: "gloss" });
  for (let i = 0; i < 26; i++) {
    const phi = Math.acos(1 - 2 * ((i + 0.5) / 26)), th = Math.PI * (1 + Math.sqrt(5)) * i;
    const dx = Math.sin(phi) * Math.cos(th), dy = Math.cos(phi), dz = Math.sin(phi) * Math.sin(th);
    if (dy < -0.6) continue;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz));
    const e = new THREE.Euler().setFromQuaternion(q);
    spike(body, i % 2 ? 0x9fd86b : 0x2e6b2b, dx * 0.22, 0.24 + dy * 0.2, dz * 0.22, 0.018, 0.16, { rot: [e.x, e.y, e.z] });
  }
  eyes(body, 0, 0.27, 0.15, 0.028, { glow: 0xf7ff8a, spread: 0.06 });
  const model = S.build({ gradient: [0, 0.48] });
  return finish(model, { rig: "blob", height: 0.48, shadow: 0.24 });
}

function vortex() {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0, 0]);
  for (let i = 0; i < 5; i++) {
    body.add(P.cone(), i % 2 ? 0x9fd8ff : 0xe3f6ff, { at: [0, 0.38, 0], size: [0.32 - i * 0.04, 0.78 - i * 0.05, 0.32 - i * 0.04], rot: [Math.PI, i * 0.7, 0], finish: "ghost" });
  }
  for (let i = 0; i < 10; i++) {
    const a = i * 1.7;
    ball(body, 0xc7a983, Math.sin(a) * (0.08 + i * 0.02), 0.1 + i * 0.06, Math.cos(a) * (0.08 + i * 0.02), 0.02);
  }
  const model = S.build({ gradient: [0, 0.8] });
  return finish(model, { rig: "spin", height: 0.8, shadow: 0.28 });
}

function xorn() {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0, 0]);
  body.add(lathe("xorn", [[0.001, 0], [0.9, 0.04], [1.05, 0.4], [0.92, 0.9], [0.55, 1.02], [0.001, 1.04]]), 0x8a7f73, { at: [0, 0.02, 0], size: [0.27, 0.62, 0.27] });
  for (let i = 0; i < 14; i++) ball(body, 0x6e655c, (hash(i) - 0.5) * 0.48, 0.12 + hash(i + 3) * 0.45, (hash(i + 5) - 0.5) * 0.48, 0.05, 0.04, 0.05);
  ball(body, 0x2a1210, 0, 0.66, 0, 0.12, 0.03, 0.12, { finish: "gloss" });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const arm = body.part(`arm-${i}`, [Math.sin(a) * 0.15, 0.6, Math.cos(a) * 0.15]);
    cap(arm, 0x8a7f73, Math.sin(a) * 0.25, 0.68, Math.cos(a) * 0.25, 0.05, 0.22, 0.05, { rot: [Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9] });
    for (const c of [-1, 1]) spike(arm, 0x3b322b, Math.sin(a) * 0.33 + c * 0.02, 0.76, Math.cos(a) * 0.33, 0.012, 0.06);
    ball(body, 0xffd36a, Math.sin(a + 1) * 0.2, 0.52, Math.cos(a + 1) * 0.2, 0.025, 0.025, 0.025, { finish: "glow" });
  }
  const model = S.build({ gradient: [0, 0.72] });
  return finish(model, { rig: "blob", height: 0.72, shadow: 0.32 });
}

function chest() {
  const S = new Sculpt("creature");
  const body = S.part("body", [0, 0, 0]);
  box(body, 0x7b5230, 0, 0.16, 0, 0.56, 0.3, 0.4);
  for (const x of [-0.24, 0.24]) box(body, 0x9a8f7a, x, 0.16, 0, 0.04, 0.32, 0.42, { finish: "metal" });
  for (let i = 0; i < 7; i++) spike(body, 0xf2ead2, -0.22 + i * 0.075, 0.33, 0.19, 0.022, 0.07, { rot: [Math.PI, 0, 0] });
  ball(body, 0xc2344a, 0, 0.3, 0.25, 0.09, 0.02, 0.12, { finish: "gloss" });
  const lid = body.part("head", [0, 0.31, -0.2]);
  box(lid, 0x84583a, 0, 0.36, 0.0, 0.58, 0.1, 0.42, { rot: [-0.45, 0, 0] });
  for (let i = 0; i < 7; i++) spike(lid, 0xf2ead2, -0.22 + i * 0.075, 0.38, 0.2, 0.022, 0.07, { rot: [0.45, 0, 0] });
  eyes(lid, 0, 0.47, 0.12, 0.035, { glow: 0xff5d3b, spread: 0.12 });
  const model = S.build({ gradient: [0, 0.55] });
  return finish(model, { rig: "blob", height: 0.5, shadow: 0.36 });
}

/*
 * How much larger than life a creature stands so it reads at a glance from the
 * overhead camera, as the 1.3.19 sprite cards did: small creatures grow toward
 * the hero's height, every creature grows a little, and none outgrows its tile.
 */
export function readableScale(height, footprint = 0) {
  let k = Math.min(1.4, Math.max(1.15, 0.78 / height));
  if (footprint) k = Math.min(k, Math.max(1, 1.05 / footprint));
  return k;
}

/*
 * The ground arrow every creature had in 1.3.19: a small peach wedge at the
 * front of its tile, pointing the way it faces. It marks where a creature
 * stands even at the edge of the lantern light.
 */
const headingShape = new THREE.Shape();
headingShape.moveTo(0, 0.16);
headingShape.lineTo(-0.1, -0.1);
headingShape.lineTo(0.1, -0.1);
headingShape.closePath();
const headingGeometry = new THREE.ShapeGeometry(headingShape);
headingGeometry.userData.shared = true;
const headingMaterial = shadeInCaves(new THREE.MeshBasicMaterial({ color: 0xe59b79, side: THREE.DoubleSide }), CAVE_SHADE.figure);
headingMaterial.userData.shared = true;

/* Shared finishing: readable size, contact shadow, heading arrow and rig data. */
function finish(model, { rig, height, shadow, float = 0, segments = 0, sx, sz }) {
  const group = new THREE.Group();
  group.name = "creature";
  // Sized from the sculpt's real extent (hats, horns and tails included).
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const k = readableScale(size.y || height, Math.max(size.x, size.z));
  model.scale.setScalar(k);
  // Grow from the ground: the lowest point keeps its height, so a base that
  // sat just above the floor never sinks into the contact shadow's plane.
  model.position.y = bounds.min.y * (1 - k);
  model.userData.baseScale = k;
  group.add(model);
  const blob = sharedContactShadow(Math.min(0.48, shadow * 0.75 * k), 0.45);
  if (sx && sz) blob.scale.set(Math.min(0.95, sx * k), 1, Math.min(0.95, sz * k));
  group.add(blob);
  const heading = new THREE.Mesh(headingGeometry, headingMaterial);
  heading.name = "creature-heading";
  heading.rotation.x = Math.PI / 2; // lies flat, tip toward +Z (the way the creature faces)
  heading.position.set(0, 0.035, 0.39);
  group.add(heading);
  // `float` drives a bob inside the (already scaled) model, so it stays in model units.
  group.userData.creature = { rig, height: height * k, float, segments };
  return group;
}

const D = 0.9; // reference humanoid height
const SPECIES = {
  1: () => rodent(),
  2: () => humanoid({ h: 0.6, head: 1.3, skin: 0xe2b48f, cloth: 0x4f6b8a, hat: "cone", hatColor: 0xb93a2e, beard: 0xf0ece2, weapon: "dagger" }),
  3: () => humanoid({ h: 0.82, skin: 0xd27a3a, cloth: 0x5a4632, armor: 0x9a958a, tusks: true, ears: "pointy", weapon: "club", iris: 0xffd400 }),
  4: () => quadruped({ coat: 0xb48a55, belly: 0xe8d2aa, len: 0.56, legH: 0.2, bodyR: 0.1, tailLen: 0.24, tailColor: 0x7b5a35 }),
  5: () => humanoid({ h: 0.62, skin: 0x8a6a4a, cloth: 0x6b4a32, snout: true, ears: "big", weapon: "spear", tail: 0x7a5b3d, iris: 0xff3b1f }),
  6: () => humanoid({ h: 0.92, bulk: 1.15, skin: 0x6f8f45, cloth: 0x4b3a2a, armor: 0x8f949a, tusks: true, ears: "pointy", weapon: "axe", hunch: 0.4 }),
  7: () => serpent({ scale: 0x4f8a3a, band: 0x2f5a24, belly: 0xe0d08a }),
  8: () => insect({ shell: 0x8a3b1e, stripe: 0x5a2312, segments: 8, r: 0.06, len: 0.78, legPairs: 7, legs: 0xc06a32 }),
  9: () => serpent({ scale: 0xb49a5b, band: 0x7a6236, belly: 0xefe2b0, wings: 0xd8c07a, segments: 6, len: 0.55 }),
  10: () => humanoid({ h: 0.86, skin: 0x7f8b7a, cloth: 0x4a4f45, snout: true, tail: 0x6c7867, weapon: "club", hunch: 0.5, belt: 0x3a3a2f }),
  11: () => insect({ shell: 0x3a1e14, segments: 3, r: 0.11, len: 0.5, antenna: 0x2a140c }),
  12: () => floatingEye(),
  13: () => humanoid({ h: 0.55, head: 1.25, skin: 0xf0c9a2, cloth: 0x2f8a46, hat: "top", hatColor: 0x23663a, beard: 0xd86a2a, offhand: "sack", belt: 0x1f1a14 }),
  14: () => humanoid({ h: 0.8, bulk: 0.8, skin: 0xbfe8dc, cloth: 0x4fb7a8, robe: true, hair: 0x2c6b8f, iris: 0x1a6a7a, bodyFinish: "gloss", legs: 0.3 }),
  15: () => humanoid({ h: 0.5, head: 1.2, skin: 0x8a2f3a, cloth: 0x5a1c24, horns: true, hornLength: 0.9, wings: 0x5a1c24, tail: 0x8a2f3a, glowEyes: 0xffd24a, claws: true }),
  16: () => insect({ shell: 0xa1562b, stripe: 0x7b3f1d, segments: 3, r: 0.13, len: 0.55, antenna: 0xd88a4a, mandibles: false }),
  17: () => humanoid({ h: 0.9, skin: 0x8fa58a, cloth: 0x4c4a44, sleeve: 0x8fa58a, hunch: 0.8, arms: 1.15, glowEyes: 0xcfff8a, pants: 0x3d3b35 }),
  18: () => insect({ shell: 0xa3221c, stripe: 0x3b0d0a, segments: 3, r: 0.1, len: 0.52, stinger: 0x1a0b0a, glowEyes: 0xff7a5a }),
  19: () => insect({ shell: 0x6c3ab0, stripe: 0x30c8b8, segments: 3, r: 0.065, len: 0.34, glowEyes: 0x7affff }),
  20: () => quadruped({ coat: 0x231a1a, belly: 0x3a2622, len: 0.6, legH: 0.22, bodyR: 0.12, glowEyes: 0xff5a1a, fangs: true, fire: true, paw: 0x140d0d, ridge: 0x5a1a12 }),
  21: () => quadruped({ coat: 0x9fd8ee, belly: 0xe7f7ff, len: 0.6, legH: 0.11, bodyR: 0.09, snout: 1.1, ears: false, ridge: 0xffffff, tailLen: 0.38, tailThick: 0.45, iris: 0x1b5a7a }),
  22: () => quadruped({ coat: 0x8a5a33, belly: 0xb98a5a, len: 0.6, legH: 0.3, bodyR: 0.12, headR: 0.06, headUp: 0.4, snout: 0.6, mane: 0x3a2a1a, torso: { cloth: 0x6b8a3a, skin: 0xe0b48f, hair: 0x3a2a1a }, tailColor: 0x2a1a10 }),
  23: () => humanoid({ h: 1.25, bulk: 1.25, skin: 0x5e7f4c, cloth: 0x4a3a2c, hunch: 0.9, arms: 1.35, tusks: true, ears: "pointy", claws: true, belly: 0x7f9a66 }),
  24: () => humanoid({ h: 1.2, bulk: 1.35, skin: 0xe9eef2, cloth: 0xf4f7fa, sleeve: 0xf4f7fa, face: 0xa9c7d6, hunch: 0.4, arms: 1.25, claws: true, pants: 0xe6ecf0, belt: false, iris: 0x1f5f9f }),
  25: () => dragon({ scale: 0xe9f1f6, belly: 0xc9dbe6, spines: 0x9fc7de, eyes: 0x4ad8ff, membrane: 0xcfe2ee, breath: 0xb8f4ff, size: 0.95 }),
  26: () => humanoid({ h: 0.88, bulk: 0.85, skin: 0xf0d6b8, cloth: 0x3f7a4a, cape: 0x2b5a36, ears: "pointy", hair: 0xe8d58a, weaponBack: "bow", weapon: "dagger", iris: 0x2f6a3a }),
  27: () => cube(),
  28: () => blob({ color: 0x8e5bd6, accent: 0x5bd6c8, r: 0.28, eyes: 0xffffff, seed: 5 }),
  29: () => vortex(),
  30: () => quadruped({ coat: 0x5a3f7a, belly: 0x8a6ab0, len: 0.58, legH: 0.18, bodyR: 0.12, horns: 0xe0d0b0, fangs: true, glowEyes: 0xd8ff4a, ridge: 0x3a2a55 }),
  31: () => fungus({ cap: 0x8a3cc8, dots: 0xf0d8ff, tendril: 0xb469e6 }),
  32: () => ghost({ robe: 0x2a2f3a, hood: 0x1c2029, eyes: 0x9ff7ff, claws: true, finish: "cloth", h: 0.95 }),
  33: () => quadruped({ coat: 0xd9a548, belly: 0xf2deb0, spots: 0x3a2412, len: 0.62, legH: 0.21, bodyR: 0.11, ears: "round", fangs: true, iris: 0x7fbf3a, tailLen: 0.36 }),
  34: () => humanoid({ h: 0.88, skin: 0xd9c7a0, cloth: 0x6f3d8f, robe: true, hat: "hood", hatColor: 0x5a2f75, glowEyes: 0xd6a8ff, weapon: "staff", face: 0xd9c7a0 }),
  35: () => quadruped({ coat: 0x8f8a7a, belly: 0xc9c2b0, len: 0.52, legH: 0.12, bodyR: 0.1, ears: "round", snout: 0.6, fangs: true, tailLen: 0.3, tailColor: 0xc99a8a }),
  36: () => quadruped({ coat: 0x6b4a32, belly: 0x8a6a4a, len: 0.62, legH: 0.2, bodyR: 0.14, horns: 0xe8dcc0, mane: 0x3b2a1c, snout: 0.6, iris: 0x1a1210 }),
  37: () => xorn(),
  38: () => humanoid({ h: 0.95, skin: 0xd8dde3, cloth: 0x1c1a24, cape: 0x6a0f1c, hair: 0x14121a, glowEyes: 0xff2a3a, ears: "pointy", belt: 0x6a0f1c, pants: 0x141218 }),
  39: () => humanoid({ h: 0.95, skin: 0xbfe4ff, cloth: 0xa8d8ff, robe: true, bodyFinish: "ghost", sleeveFinish: "ghost", glowEyes: 0xffffff, face: 0xbfe4ff }),
  40: () => ghost({ robe: 0xd8f0ff, eyes: 0x2a7aff, h: 0.62, float: 0.12 }),
  41: () => humanoid({ h: 0.85, bulk: 0.8, skin: 0xf2d9e6, cloth: 0xc75aa8, robe: true, hair: 0xf3e9ff, bodyFinish: "gloss", glowEyes: 0xffc4f4, crown: true }),
  42: () => blob({ color: 0x4f6b2e, accent: 0x6b4a2a, r: 0.32, vines: 0x3c5a22, eyes: 0xe8ff7a, finish: "cloth", seed: 9 }),
  43: () => blob({ color: 0xe0cf2c, accent: 0xb8a41c, r: 0.26, spores: 0xfff59a, seed: 13 }),
  44: () => humanoid({ h: 1.25, bulk: 1.4, skin: 0x5e4630, cloth: 0x4a3524, sleeve: 0x5e4630, hunch: 0.6, arms: 1.2, claws: true, glowEyes: 0xffaa3a, tusks: true, belly: 0x7a5c40, belt: false }),
  45: () => humanoid({ h: 0.66, head: 1.25, skin: 0xe2b48f, cloth: 0x7a2a8f, cape: 0xb12a35, crown: true, beard: 0xf5f2ea, weapon: "staff" }),
  46: () => chest(),
  47: () => humanoid({ h: 1.0, bulk: 1.05, skin: 0x5ab8e8, cloth: 0x3f8fd0, robe: true, robeFlare: 1.2, bodyFinish: "glass", sleeveFinish: "glass", face: 0x5ab8e8, glowEyes: 0xe8ffff, crown: true }),
  48: () => dragon({ scale: 0xb07a3a, belly: 0xe2c08a, spines: 0x6b4520, eyes: 0xffe14a, membrane: 0xc8945a, breath: 0xfff0a8, size: 1.0 }),
  49: () => dragon({ scale: 0x3f8a3a, belly: 0xcde08a, spines: 0x1f4a1c, eyes: 0xf7ff4a, membrane: 0x5fa84a, breath: 0xb8ff6a, size: 1.0 }),
  50: () => serpent({ scale: 0x6a3a8a, band: 0x4a2466, belly: 0xb08ac8, segments: 9, r: 0.12, len: 0.95, rear: 0.4, spines: 0xe0c8f0, glowEyes: 0xff4ad6 }),
  51: () => humanoid({ h: 0.6, head: 1.2, skin: 0x4f6fd0, cloth: 0x3a2a5a, ears: "big", weapon: "dagger", iris: 0xffe04a }),
  52: () => serpent({ scale: 0x2f6f8a, band: 0x1f4f63, belly: 0xc8e0d0, face: 0xc7e6df, hood: 0x2f6f8a, hair: 0x1c3a46, segments: 8, len: 0.75, r: 0.085, rear: 0.38, glowEyes: 0x9ffff0 }),
  53: () => dragon({ scale: 0xd6dde3, belly: 0xa9b6c0, spines: 0x8a9aa6, eyes: 0x6ad8ff, membrane: 0xc0ccd6, breath: 0xe0f8ff, size: 1.05 }),
  54: () => dragon({ scale: 0xe8e2d0, belly: 0xc9c2ad, spines: 0xb0a890, eyes: 0xffffff, membrane: 0xd8d0bc, breath: 0xfffbe0, size: 1.1 }),
  55: () => urchin(),
  56: () => dragon({ scale: 0xb3251c, belly: 0xf0b45a, spines: 0x3a0d0a, eyes: 0xffe24a, membrane: 0x7a1a14, breath: 0xffa52a, size: 1.12 }),
};
// Demon lords I–VII, the demon prince and the God of Hellfire.
const DEMONS = [
  [0x8a2a2a, 0x3a1010, 0.95], [0x6a2a7a, 0x2a0e3a, 1.0], [0x2a5a7a, 0x0e2a3a, 1.05], [0x7a6a2a, 0x3a300e, 1.1],
  [0x2a7a4a, 0x0e3a20, 1.15], [0x5a5a6a, 0x1c1c26, 1.2], [0x9a1a1a, 0x2a0606, 1.25],
];
DEMONS.forEach(([skin, wing, h], i) => {
  SPECIES[57 + i] = () => humanoid({ h, bulk: 1.15, skin, cloth: wing, sleeve: skin, horns: true, hornLength: 1.4 + i * 0.1, wings: wing, wingSpan: h * 0.4, tail: skin, claws: true, glowEyes: 0xffd23a, belly: 0x2a1a14, pants: wing, hunch: 0.3 });
});
SPECIES[64] = () => humanoid({ h: 1.3, skin: 0x3a0a14, cloth: 0x14060a, sleeve: 0x3a0a14, horns: true, hornLength: 1.8, hornColor: 0x14100c, wings: 0x24060c, wingSpan: 0.55, bulk: 1.1, tail: 0x3a0a14, claws: true, glowEyes: 0xff3a1a, crown: true, cape: 0x5a0a14, armor: 0x24201c });
SPECIES[65] = () => humanoid({ h: 1.4, bulk: 1.2, skin: 0xd84a1a, cloth: 0x5a0e06, sleeve: 0xd84a1a, horns: true, hornLength: 1.9, hornColor: 0x1a0e08, wings: 0x7a1206, wingSpan: 0.6, tail: 0xd84a1a, claws: true, glowEyes: 0xfff5a8, flames: true, belly: 0xff9a3a });
SPECIES[66] = () => humanoid({ h: 0.7, skin: 0x7fa03a, cloth: 0x6a4a2a, ears: "pointy", tusks: true, offhand: "sack", weapon: "dagger", iris: 0xffd400, hat: "hood", hatColor: 0x4a3a24, face: 0x7fa03a });

const templates = new Map();
/* Sculpt a species ahead of time: the first one takes some 25 ms. */
export function prepareCreature(id) {
  if (!SPECIES[id]) return false;
  if (!templates.has(id)) templates.set(id, SPECIES[id]());
  return true;
}
/* A sculpted model for a creature species, or null for an unknown id. */
export function creatureModel(id) {
  if (!prepareCreature(id)) return null;
  const model = templates.get(id).clone(true);
  model.userData.creature = { ...templates.get(id).userData.creature, phase: hash(templates.size + Math.random() * 1000) * 10 };
  model.userData.species = id;
  return model;
}
export const creatureSpecies = () => Object.keys(SPECIES).map(Number);

/* Per-frame life: breathing, gait, wing beats, tails, coils. */
export function animateCreature(group, time, moving, reduced) {
  const c = group.userData.creature;
  if (!c) return;
  if (!c.nodes) {
    c.nodes = {};
    group.traverse((o) => {
      if (o.isGroup && o.name && o.name !== "creature") c.nodes[o.name] = o;
    });
  }
  const n = c.nodes;
  const t = (reduced ? 0 : time) + c.phase;
  if (n.flames) n.flames.scale.set(1 + Math.sin(t * 17) * 0.06, 1 + Math.sin(t * 23) * 0.14, 1 + Math.cos(t * 19) * 0.06);
  const walk = moving ? 1 : 0;
  const gait = Math.sin(t * 13);
  const body = n.body;
  switch (c.rig) {
    case "biped": {
      if (body) body.position.y = n.body.userData.y0 ?? (n.body.userData.y0 = body.position.y);
      if (body) body.position.y = body.userData.y0 + Math.abs(gait) * 0.03 * walk + Math.sin(t * 2.2) * 0.006;
      if (n["leg-l"]) n["leg-l"].rotation.x = gait * 0.55 * walk;
      if (n["leg-r"]) n["leg-r"].rotation.x = -gait * 0.55 * walk;
      if (n["arm-l"]) n["arm-l"].rotation.x = -gait * 0.45 * walk + Math.sin(t * 1.7) * 0.05;
      if (n["arm-r"]) n["arm-r"].rotation.x = gait * 0.45 * walk - Math.sin(t * 1.7 + 1) * 0.05;
      if (n.head) n.head.rotation.y = Math.sin(t * 0.6) * 0.18;
      if (n.tail) n.tail.rotation.y = Math.sin(t * 2.4) * 0.35;
      if (n.cape) n.cape.rotation.x = 0.08 + Math.sin(t * 2) * 0.04 + walk * 0.18;
      if (n["wing-l"]) n["wing-l"].rotation.y = 0.15 + Math.sin(t * 3) * 0.28;
      if (n["wing-r"]) n["wing-r"].rotation.y = -0.15 - Math.sin(t * 3) * 0.28;
      break;
    }
    case "quad": {
      for (let i = 0; i < 4; i++) {
        const leg = n[`leg-${i}`];
        if (leg) leg.rotation.x = Math.sin(t * 14 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 * walk;
      }
      if (body) {
        body.userData.y0 ??= body.position.y;
        body.position.y = body.userData.y0 + Math.abs(gait) * 0.02 * walk;
        body.scale.y = 1 + Math.sin(t * 2.6) * 0.02;
      }
      if (n.head) n.head.rotation.x = Math.sin(t * 1.3) * 0.08 - walk * 0.1;
      if (n.tail) n.tail.rotation.y = Math.sin(t * (walk ? 10 : 3.2)) * 0.45;
      break;
    }
    case "insect": {
      for (const [name, leg] of Object.entries(n)) {
        if (!name.startsWith("leg-")) continue;
        const i = Number(name.split("-")[1]);
        const side = name.endsWith("l") ? 1 : -1;
        leg.rotation.y = Math.sin(t * (walk ? 22 : 3) + i * 1.9 + (side > 0 ? 0 : Math.PI)) * (walk ? 0.45 : 0.06);
      }
      if (body) body.rotation.z = Math.sin(t * 1.5) * 0.02;
      break;
    }
    case "serpent": {
      for (let i = 0; i < c.segments; i++) {
        const seg = n[`seg-${i}`];
        if (seg) seg.position.x = Math.sin(t * (walk ? 7 : 2.2) - i * 0.8) * 0.045 * (i / c.segments + 0.3);
      }
      if (n.head) {
        n.head.position.x = Math.sin(t * (walk ? 7 : 2.2) + 0.8) * 0.02;
        n.head.rotation.x = Math.sin(t * 1.6) * 0.07;
      }
      if (n["wing-l"]) n["wing-l"].rotation.z = Math.sin(t * 9) * 0.5;
      if (n["wing-r"]) n["wing-r"].rotation.z = -Math.sin(t * 9) * 0.5;
      break;
    }
    case "dragon": {
      if (body) body.scale.y = 1 + Math.sin(t * 1.8) * 0.025;
      const flap = Math.sin(t * (walk ? 7 : 1.6));
      if (n["wing-l"]) n["wing-l"].rotation.z = 0.15 + flap * (walk ? 0.55 : 0.18);
      if (n["wing-r"]) n["wing-r"].rotation.z = -0.15 - flap * (walk ? 0.55 : 0.18);
      if (n.tail) n.tail.rotation.y = Math.sin(t * 1.9) * 0.4;
      if (n.head) { n.head.rotation.y = Math.sin(t * 0.7) * 0.22; n.head.rotation.x = Math.sin(t * 1.1) * 0.06; }
      for (let i = 0; i < 4; i++) {
        const leg = n[`leg-${i}`];
        if (leg) leg.rotation.x = Math.sin(t * 11 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.45 * walk;
      }
      break;
    }
    case "float": {
      if (body) {
        body.userData.y0 ??= body.position.y;
        body.position.y = body.userData.y0 + Math.sin(t * 2) * (c.float || 0.05);
      }
      if (n.head) { n.head.rotation.y = Math.sin(t * 0.9) * 0.35; n.head.rotation.x = Math.sin(t * 0.7) * 0.15; }
      for (const [name, part] of Object.entries(n))
        if (name.startsWith("leg-") || name.startsWith("arm-")) part.rotation.z = Math.sin(t * 2.5 + name.length) * 0.15;
      break;
    }
    case "blob": {
      if (body) {
        const s = Math.sin(t * 2.4) * 0.035;
        body.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);
      }
      for (const [name, part] of Object.entries(n))
        if (name.startsWith("leg-") || name.startsWith("arm-")) part.rotation.x = Math.sin(t * 2 + name.length * 1.3) * 0.2;
      if (n.head) n.head.rotation.x = -0.1 - Math.max(0, Math.sin(t * 1.4)) * 0.35;
      break;
    }
    case "spin": {
      if (body) body.rotation.y = t * 4;
      break;
    }
    case "_unused": {
      if (body) body.rotation.y = t * 4;
      break;
    }
  }
}
