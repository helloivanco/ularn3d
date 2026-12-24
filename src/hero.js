import * as THREE from "three";
import { P, Sculpt, lathe, sharedContactShadow } from "./kit.js";

/*
 * The adventurer: a sculpted, animated hero with a look per Ularn class.
 * The world animates the named pivots: body, left-leg, right-leg, left-arm,
 * right-arm, cape and weapon (the grip in the right hand). Built facing +Z and
 * turned to face -Z inside the group, matching the world's heading math.
 */
const ball = (s, hex, x, y, z, rx, ry = rx, rz = rx, o = {}) => s.add(P.sphere(), hex, { at: [x, y, z], size: [rx, ry, rz], ...o });
const cap = (s, hex, x, y, z, w, h, d = w, o = {}) => s.add(P.capsule(), hex, { at: [x, y, z], size: [w, h / 2, d], ...o });
const cyl = (s, hex, x, y, z, r, h, o = {}) => s.add(P.cylinder(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const cone = (s, hex, x, y, z, r, h, o = {}) => s.add(P.cone(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const spike = (s, hex, x, y, z, r, h, o = {}) => s.add(P.spike(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const box = (s, hex, x, y, z, w, h, d, o = {}) => s.add(P.box(), hex, { at: [x, y, z], size: [w, h, d], ...o });

const LOOKS = {
  Adventurer: { cloth: 0x3f7a76, cape: 0x2f5f6a, trim: 0xd2b46a, skin: 0xe2b48f, hair: 0x5a3b24, helm: "nasal", jerkin: 0x6b4a30 },
  Wizard: { cloth: 0x4f478a, cape: 0x3a3270, trim: 0xe0c46a, skin: 0xe8c3a0, hair: 0xdedad2, hat: "wizard", robe: true, beard: 0xe8e4da },
  Rogue: { cloth: 0x3c4a4e, cape: 0x1f2a2e, trim: 0x9aa0a0, skin: 0xd9a888, hair: 0x2a1e18, hood: true, jerkin: 0x2e2622 },
  Elf: { cloth: 0x4f8a5a, cape: 0x2f6a44, trim: 0xe8d58a, skin: 0xf2d8bc, hair: 0xf0e0a0, ears: true, circlet: true, slim: true },
  Dwarf: { cloth: 0x7a5a36, cape: 0x8a3a2a, trim: 0xd8b05a, skin: 0xe0a882, hair: 0xb8642a, beard: 0xc06a2a, helm: "horned", stout: true, jerkin: 0x5a5a5e },
  Ogre: { cloth: 0x6a5a3a, cape: 0x4a3a24, trim: 0x8a7a5a, skin: 0x8fa060, hair: 0x2a2418, tusks: true, big: true, jerkin: 0x5a4630 },
  Klingon: { cloth: 0x7a3a30, cape: 0x3a1c18, trim: 0xb08a5a, skin: 0xb07a5a, hair: 0x1a1210, ridges: true, jerkin: 0x2a2220, beard: 0x1a1210 },
  Rambo: { cloth: 0x5a6a3a, cape: null, trim: 0x3a3a2a, skin: 0xd8a07a, hair: 0x2a1e14, headband: 0xc0302a, bareArms: true },
};

export function heroModel(character = "Adventurer") {
  const look = LOOKS[character] || LOOKS.Adventurer;
  const k = look.big ? 1.18 : look.stout ? 0.92 : 1;
  const wide = look.big ? 1.25 : look.stout ? 1.22 : look.slim ? 0.9 : 1;
  const S = new Sculpt("hero");
  const legH = 0.35 * k * (look.stout ? 0.82 : 1);
  const hipY = legH;
  const torsoH = 0.33 * k;
  const shoulderY = hipY + torsoH;
  const w = 0.15 * wide * k;
  const headR = 0.106 * k;
  const headY = shoulderY + headR * 0.95;
  const skin = look.skin;

  // Legs and boots.
  for (const side of [-1, 1]) {
    const leg = S.part(side < 0 ? "left-leg" : "right-leg", [side * w * 0.48, hipY, 0]);
    if (!look.robe) cap(leg, 0x3e3a36, side * w * 0.5, hipY * 0.6, 0, w * 0.64, hipY * 0.85, w * 0.68, { finish: "cloth" });
    cap(leg, 0x3a2a1e, side * w * 0.5, hipY * 0.22, 0, w * 0.7, hipY * 0.42, w * 0.72, { finish: "cloth" });
    cap(leg, 0x34261b, side * w * 0.5, 0.035, w * 0.22, w * 0.64, w * 1.0, w * 0.48, { rot: [Math.PI / 2, 0, 0], finish: "cloth" });
    cyl(leg, 0x6b4a30, side * w * 0.5, hipY * 0.42, 0, w * 0.4, hipY * 0.08, { finish: "cloth" });
  }
  const body = S.part("body", [0, hipY, 0]);
  // Robe or tunic, then a leather jerkin and belt.
  if (look.robe) {
    body.add(lathe("hero-robe", [[0.001, 0], [1.1, 0.02], [0.96, 0.4], [0.78, 0.85], [0.66, 1]]), look.cloth,
      { at: [0, 0.0, 0], size: [w * 1.75, shoulderY - 0.02, w * 1.5], finish: "cloth" });
    cyl(body, look.trim, 0, 0.03, 0, w * 1.9, 0.03, { finish: "metal" });
    box(body, look.trim, 0, hipY * 0.6, w * 1.05, w * 0.3, hipY * 1.1, 0.02, { finish: "metal" });
  }
  const tunic = lathe("hero-tunic", [[0.001, -0.1], [0.92, -0.08], [1.02, 0.06], [0.84, 0.24], [0.88, 0.52], [1.02, 0.8], [0.92, 0.95], [0.5, 1.0], [0.001, 1.02]]);
  body.add(tunic, look.cloth, { at: [0, hipY - torsoH * 0.08, 0], size: [w * 1.12, torsoH * 1.04, w * 0.84], finish: "cloth" });
  if (look.jerkin) cap(body, look.jerkin, 0, hipY + torsoH * 0.6, 0, w * 2.24, torsoH * 0.82, w * 1.72, { finish: look.jerkin === 0x5a5a5e ? "metal" : "cloth" });
  cyl(body, 0x2e2118, 0, hipY + torsoH * 0.12, 0, w * 0.98, torsoH * 0.12, { finish: "cloth" });
  // The buckle stands taller than the belt; flush with it, their faces fought.
  box(body, look.trim, 0, hipY + torsoH * 0.12, w * 0.95, w * 0.34, torsoH * 0.17, w * 0.08, { finish: "metal" });
  // Strap across the chest and a pauldron on the off shoulder.
  if (!look.robe) box(body, 0x3a2818, 0, hipY + torsoH * 0.6, w * 0.82, w * 0.22, torsoH * 1.05, w * 0.06, { rot: [0, 0, 0.75], finish: "cloth" });
  ball(body, look.trim === 0x9aa0a0 ? 0x5a6064 : 0x9aa6aa, -w * 1.0, shoulderY - torsoH * 0.04, 0, w * 0.46, w * 0.3, w * 0.5, { rot: [0, 0, 0.35], finish: "metal" });
  // Lantern hanging from the belt: the hero's warm signature.
  const lantern = body.part("lantern", [-w * 0.95, hipY + torsoH * 0.05, w * 0.35]);
  cyl(lantern, 0x4a4436, -w * 0.95, hipY - torsoH * 0.12, w * 0.35, w * 0.2, w * 0.05, { finish: "metal" });
  ball(lantern, 0xffd48a, -w * 0.95, hipY - torsoH * 0.27, w * 0.35, w * 0.16, w * 0.2, w * 0.16, { finish: "glow" });
  for (const a of [0, Math.PI / 2]) box(lantern, 0x4a4436, -w * 0.95, hipY - torsoH * 0.27, w * 0.35, w * 0.36, w * 0.42, 0.006, { rot: [0, a, 0], finish: "metal" });
  ball(lantern, 0xffd48a, -w * 0.95, hipY - torsoH * 0.27, w * 0.35, w * 0.3, w * 0.34, w * 0.3, { finish: "ghost" });

  // Arms on shoulder pivots; the weapon grip lives in the right hand.
  const armL = torsoH * 1.02;
  const arms = {};
  for (const side of [-1, 1]) {
    const arm = body.part(side < 0 ? "left-arm" : "right-arm", [side * w * 1.04, shoulderY - torsoH * 0.1, 0]);
    arms[side] = arm;
    const ax = side * w * 1.16;
    cap(arm, look.bareArms ? skin : look.cloth, ax, shoulderY - armL * 0.3, 0, w * 0.54, armL * 0.62, w * 0.54, { finish: look.bareArms ? "skin" : "cloth", rot: [0, 0, side * 0.08] });
    cap(arm, look.bareArms ? skin : 0x5a4030, ax + side * w * 0.04, shoulderY - armL * 0.72, 0.01, w * 0.48, armL * 0.5, w * 0.48, { finish: look.bareArms ? "skin" : "cloth" });
    cyl(arm, 0x4a3324, ax + side * w * 0.05, shoulderY - armL * 0.84, 0.012, w * 0.27, armL * 0.12, { finish: "cloth" });
    ball(arm, skin, ax + side * w * 0.05, shoulderY - armL * 1.0, 0.015, w * 0.32, w * 0.34, w * 0.3);
  }
  // Head.
  const head = body.part("head", [0, shoulderY, 0]);
  cyl(head, skin, 0, shoulderY + headR * 0.1, 0, headR * 0.44, headR * 0.45);
  ball(head, skin, 0, headY, 0, headR, headR * 1.03, headR * 0.98);
  ball(head, skin, 0, headY - headR * 0.08, headR * 0.96, headR * 0.16, headR * 0.2, headR * 0.16);
  ball(head, 0x5a2a22, 0, headY - headR * 0.42, headR * 0.86, headR * 0.26, headR * 0.05, headR * 0.1);
  for (const side of [-1, 1]) {
    ball(head, 0xb9ad97, side * headR * 0.36, headY + headR * 0.14, headR * 0.86, headR * 0.15, headR * 0.12, headR * 0.13, { finish: "gloss" });
    ball(head, 0x2b4a5a, side * headR * 0.36, headY + headR * 0.14, headR * 0.92, headR * 0.11, headR * 0.11, headR * 0.07, { finish: "gloss" });
    cap(head, look.hair, side * headR * 0.36, headY + headR * 0.38, headR * 0.86, headR * 0.1, headR * 0.4, headR * 0.1, { rot: [0, 0, Math.PI / 2 + side * 0.12], finish: "cloth" });
  }
  if (look.ears) for (const side of [-1, 1]) spike(head, skin, side * headR * 1.0, headY + headR * 0.2, 0, headR * 0.16, headR * 0.75, { rot: [0, 0, -side * 1.25] });
  if (look.tusks) for (const side of [-1, 1]) spike(head, 0xf1ead2, side * headR * 0.32, headY - headR * 0.32, headR * 0.86, headR * 0.1, headR * 0.36);
  if (look.ridges) for (let i = 0; i < 4; i++) cap(head, 0x8a5a40, 0, headY + headR * (0.5 + i * 0.12), headR * (0.82 - i * 0.12), headR * 0.5, headR * 0.12, headR * 0.12, { rot: [0, 0, Math.PI / 2] });
  if (look.beard) cone(head, look.beard, 0, headY - headR * 0.75, headR * 0.58, headR * 0.7, headR * (look.stout ? 1.4 : 1.0), { rot: [Math.PI + 0.25, 0, 0], finish: "cloth" });
  // Hair, then headgear by class.
  // A helm covers the hair (the brows keep its colour): a hair shell under the
  // helm crossed it at a grazing angle and the two flickered at the nape.
  if (!look.helm && !look.hood) ball(head, look.hair, 0, headY + headR * 0.2, -headR * 0.14, headR * 1.06, headR * 0.96, headR * 1.04, { finish: "cloth" });
  if (look.helm === "nasal" || look.helm === "horned") {
    const steel = look.helm === "horned" ? 0x8a8f94 : 0xa9b4b8;
    ball(head, steel, 0, headY + headR * 0.28, -0.005, headR * 1.12, headR * 0.86, headR * 1.12, { finish: "metal" });
    cyl(head, 0x8a7046, 0, headY + headR * 0.12, -0.005, headR * 1.13, headR * 0.14, { finish: "metal" });
    box(head, steel, 0, headY + headR * 0.0, headR * 1.05, headR * 0.12, headR * 0.6, headR * 0.06, { finish: "metal" });
    if (look.helm === "horned") for (const side of [-1, 1]) {
      cap(head, 0xe8dcc0, side * headR * 1.1, headY + headR * 0.55, 0, headR * 0.26, headR * 0.7, headR * 0.26, { rot: [0, 0, -side * 1.2] });
      spike(head, 0xe8dcc0, side * headR * 1.5, headY + headR * 0.95, 0, headR * 0.12, headR * 0.5, { rot: [0, 0, -side * 0.3] });
    }
  }
  if (look.hat === "wizard") {
    cyl(head, look.cloth, 0, headY + headR * 0.62, 0, headR * 1.55, headR * 0.1, { finish: "cloth" });
    cone(head, look.cloth, 0, headY + headR * 1.75, -headR * 0.18, headR * 1.0, headR * 2.3, { rot: [-0.22, 0, 0], finish: "cloth" });
    cyl(head, look.trim, 0, headY + headR * 0.75, 0, headR * 1.02, headR * 0.16, { finish: "metal" });
    ball(head, 0xfff0a0, 0, headY + headR * 0.75, headR * 1.0, headR * 0.12, headR * 0.12, headR * 0.06, { finish: "glow" });
  }
  if (look.hood) {
    ball(head, look.cape, 0, headY + headR * 0.18, -headR * 0.15, headR * 1.24, headR * 1.18, headR * 1.18, { finish: "cloth" });
    spike(head, look.cape, 0, headY + headR * 0.95, -headR * 0.75, headR * 0.55, headR * 0.9, { rot: [-1.15, 0, 0], finish: "cloth" });
    ball(head, 0x2a2420, 0, headY - headR * 0.35, headR * 0.7, headR * 0.72, headR * 0.34, headR * 0.4, { finish: "cloth" });
  }
  if (look.circlet) {
    cyl(head, look.trim, 0, headY + headR * 0.45, 0, headR * 1.06, headR * 0.08, { finish: "metal" });
    ball(head, 0x6ad8a0, 0, headY + headR * 0.48, headR * 1.04, headR * 0.1, headR * 0.1, headR * 0.06, { finish: "glow" });
  }
  if (look.headband) {
    cyl(head, look.headband, 0, headY + headR * 0.42, 0, headR * 1.06, headR * 0.14, { finish: "cloth" });
    cap(head, look.headband, headR * 0.2, headY + headR * 0.2, -headR * 1.05, headR * 0.1, headR * 0.9, headR * 0.08, { rot: [0.3, 0, -0.4], finish: "cloth" });
  }
  // Cape from the shoulders.
  if (look.cape) {
    const cape = body.part("cape", [0, shoulderY - 0.01, -w * 0.95]);
    // A cape that falls to the knees between the arms, lined and hemmed.
    const drop = torsoH * 1.25 + hipY * 0.15;
    cape.add(lathe("hero-cape", [[0.001, 1.0], [0.55, 0.98], [0.78, 0.6], [0.92, 0.12], [0.88, 0.0]], 16), look.cape,
      { at: [0, shoulderY - drop - 0.01, -w * 1.1], size: [w * 1.0, drop, w * 0.22], finish: "cloth" });
    cap(cape, look.trim, 0, shoulderY - 0.02, -w * 0.9, w * 0.3, w * 1.9, w * 0.3, { rot: [0, 0, Math.PI / 2], finish: "metal" });

  }

  const model = S.build({ gradient: [0, headY + headR] });
  model.rotation.y = Math.PI;
  const group = new THREE.Group();
  group.name = "hero";
  group.add(model);
  // An empty grip group in the right hand; the world fills it with the wielded weapon.
  const rightArm = model.getObjectByName("right-arm");
  const grip = new THREE.Group();
  grip.name = "weapon";
  // Hand position relative to the shoulder pivot (pivots are authored in model space).
  grip.position.set(w * 0.17, -armL + torsoH * 0.1, 0.02);
  grip.rotation.x = 0.35;
  rightArm.add(grip);
  group.add(sharedContactShadow(0.3, 0.5));
  group.userData.heroLook = character in LOOKS ? character : "Adventurer";
  return group;
}
