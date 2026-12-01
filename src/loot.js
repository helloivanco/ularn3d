import * as THREE from "three";
import { P, Sculpt, lathe, hash, sharedContactShadow } from "./kit.js";
import { weaponModel } from "./armory.js";

/*
 * Floor loot as small sculpted props. Engine ids, args and names are unchanged;
 * this is presentation only. Unidentified potions and scrolls keep a generic
 * look so nothing is revealed early. Small treasures hover and turn slowly.
 */
const ball = (s, hex, x, y, z, rx, ry = rx, rz = rx, o = {}) => s.add(P.sphere(), hex, { at: [x, y, z], size: [rx, ry, rz], ...o });
const cap = (s, hex, x, y, z, w, h, d = w, o = {}) => s.add(P.capsule(), hex, { at: [x, y, z], size: [w, h / 2, d], ...o });
const cyl = (s, hex, x, y, z, r, h, o = {}) => s.add(P.cylinder(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const box = (s, hex, x, y, z, w, h, d, o = {}) => s.add(P.box(), hex, { at: [x, y, z], size: [w, h, d], ...o });
const spike = (s, hex, x, y, z, r, h, o = {}) => s.add(P.spike(), hex, { at: [x, y, z], size: [r, h, r], ...o });
const ring = (s, hex, x, y, z, r, o = {}) => s.add(P.torus(), hex, { at: [x, y, z], size: [r, r, r], ...o });

const GOLD = 0xe0b44a;
const POTION_COLORS = [
  0x6a7fd8, // sleep
  0xd8344a, // healing
  0xf2c94c, // raise level
  0x9a5ad8, // increase ability
  0x3ab0c8, // wisdom
  0xd86a2a, // strength
  0xe86ab0, // raise charisma
  0x8ad84a, // dizziness
  0x4a8ad8, // learning
  0xd8d84a, // object detection
  0xd84a4a, // monster detection
  0xb0b0c8, // forgetfulness
  0xa8d8f0, // water
  0x2a2a3a, // blindness
  0xc84ad8, // confusion
  0xffa82a, // heroism
  0x8a6a4a, // sturdiness
  0xe85a1a, // giant strength
  0xff5a2a, // fire resistance
  0xffd84a, // treasure finding
  0xff3a5a, // instant healing
  0x5ae8a8, // cure dianthroritis
  0x3ad84a, // poison
  0xe8f0ff, // see invisible
];
const SCROLL_SEALS = [0x3a8ad8, 0xd83a3a, 0xf2c94c, 0xe8e0d0, 0x8a2a2a, 0x9a5ad8, 0xd86a2a, 0x4ad8d8, 0x6a7fd8, 0x8ad84a,
  0xe86a3a, 0x5ad86a, 0xd8d8f0, 0xc8c8a0, 0x4a4a5a, 0x3ab08a, 0x6a6ad8, 0x5ae8e8, 0xa86ad8, 0xe0e0e0, 0xf0d070, 0x1a1a1a, 0x8a5a3a, 0xff6a8a, 0x3ac85a];

function potion(color, known) {
  const S = new Sculpt("loot");
  const liquid = known ? color : 0x8a7fa0;
  const bottle = lathe("potion", [[0.001, 0], [0.55, 0.0], [0.95, 0.12], [1.0, 0.38], [0.8, 0.62], [0.34, 0.74], [0.3, 0.98], [0.36, 1.02], [0.001, 1.03]], 20);
  S.add(bottle, 0x6f8c96, { at: [0, 0.02, 0], size: [0.12, 0.28, 0.12], finish: "glass" });
  S.add(lathe("liquid", [[0.001, 0], [0.5, 0.0], [0.86, 0.12], [0.9, 0.36], [0.72, 0.56], [0.001, 0.56]], 20), liquid,
    { at: [0, 0.03, 0], size: [0.12, 0.28, 0.12], finish: known ? "glow" : "gloss" });
  cyl(S, 0x8a5a36, 0, 0.32, 0, 0.034, 0.06, { finish: "cloth" });
  if (!known) ball(S, 0xf0e8ff, 0.03, 0.12, 0.06, 0.018, 0.018, 0.018, { finish: "glow" });
  return { S, hover: 0.06, spin: 0.7, shadow: 0.14 };
}
function scroll(seal, known) {
  const S = new Sculpt("loot");
  cyl(S, 0xefe2bf, 0, 0.07, 0, 0.055, 0.34, { rot: [0, 0, Math.PI / 2], finish: "cloth" });
  for (const x of [-0.18, 0.18]) cyl(S, 0x6b4a2c, x, 0.07, 0, 0.02, 0.05, { rot: [0, 0, Math.PI / 2], finish: "cloth" });
  box(S, 0xe6d6ae, 0, 0.012, 0.09, 0.3, 0.008, 0.14, { finish: "cloth", rot: [0.05, 0, 0] });
  cyl(S, known ? seal : 0xb02a2a, 0, 0.07, 0.056, 0.035, 0.03, { rot: [Math.PI / 2, 0, 0], finish: "gloss" });
  if (known) box(S, seal, 0, 0.07, 0, 0.04, 0.115, 0.115, { finish: "cloth" });
  return { S, hover: 0.05, spin: 0.35, shadow: 0.16 };
}
function gem(color, cut = "brilliant") {
  const S = new Sculpt("loot");
  if (cut === "brilliant") {
    S.add(lathe("brilliant", [[0.001, 0], [0.92, 0.42], [1.0, 0.5], [0.6, 0.72], [0.001, 0.74]], 8), color, { at: [0, 0.08, 0], size: [0.11, 0.24, 0.11], finish: "crystal" });
  } else {
    S.add(P.gem(), color, { at: [0, 0.16, 0], size: [0.09, 0.13, 0.09], finish: "crystal" });
  }
  ball(S, color, 0, 0.17, 0, 0.03, 0.03, 0.03, { finish: "glow" });
  return { S, hover: 0.07, spin: 1.1, shadow: 0.1 };
}
function goldPile() {
  const S = new Sculpt("loot");
  for (let i = 0; i < 34; i++) {
    const a = hash(i) * Math.PI * 2, r = Math.sqrt(hash(i + 50)) * 0.2;
    const h = Math.max(0, 0.11 - r * 0.45) * (0.6 + hash(i + 90) * 0.6);
    cyl(S, i % 5 === 0 ? 0xf6d36a : GOLD, Math.sin(a) * r, 0.012 + h + (i % 3) * 0.004, Math.cos(a) * r, 0.045, 0.012,
      { rot: [(hash(i + 7) - 0.5) * 0.9, 0, (hash(i + 8) - 0.5) * 0.9], finish: "metal" });
  }
  for (let i = 0; i < 3; i++) ball(S, 0xfff2b0, (hash(i + 30) - 0.5) * 0.2, 0.1, (hash(i + 31) - 0.5) * 0.16, 0.008, 0.008, 0.008, { finish: "glow" });
  return { S, hover: 0, spin: 0, shadow: 0.24 };
}
function ringItem(stone) {
  const S = new Sculpt("loot");
  ring(S, GOLD, 0, 0.15, 0, 0.085, { finish: "metal" });
  S.add(P.gem(), stone, { at: [0, 0.25, 0], size: [0.038, 0.046, 0.038], finish: "crystal" });
  ball(S, stone, 0, 0.25, 0, 0.018, 0.018, 0.018, { finish: "glow" });
  return { S, hover: 0.06, spin: 1.3, shadow: 0.08 };
}
function armor(kind) {
  const S = new Sculpt("loot");
  const palette = {
    leather: [0x7a5230, 0x5a3a20, "cloth"], studded: [0x6a4a2c, 0xb8b0a0, "cloth"], ring: [0x8f969a, 0x6a7074, "metal"],
    chain: [0xa8b0b4, 0x7a8286, "metal"], splint: [0x9aa0a4, 0x6a5a3a, "metal"], plate: [0xc0c8cc, 0xd8b05a, "metal"],
    stainless: [0xe8f0f4, 0x9fb8c8, "metal"], elven: [0xd0f0e0, 0x8ad8b0, "metal"], platemail: [0xb0b8bc, 0xc89a4a, "metal"],
  }[kind];
  const [body, trim, finish] = palette;
  const torso = lathe("cuirass", [[0.001, -0.08], [0.9, -0.06], [1.0, 0.1], [0.86, 0.3], [0.9, 0.55], [1.05, 0.82], [0.7, 1.0], [0.001, 1.01]], 18);
  S.add(torso, body, { at: [0, 0.07, 0.02], size: [0.17, 0.32, 0.075], rot: [-Math.PI / 2 + 0.15, 0, 0], finish });
  for (const x of [-1, 1]) ball(S, trim, x * 0.16, 0.08, -0.2, 0.06, 0.035, 0.06, { finish: "metal" });
  box(S, trim, 0, 0.1, 0.05, 0.3, 0.02, 0.03, { finish: kind === "leather" ? "cloth" : "metal" });
  if (kind === "studded") for (let i = 0; i < 8; i++) ball(S, 0xd8d0c0, (i % 4 - 1.5) * 0.06, 0.1, -0.1 + Math.floor(i / 4) * 0.12, 0.012, 0.012, 0.012, { finish: "metal" });
  return { S, hover: 0, spin: 0, shadow: 0.24 };
}
function shield() {
  const S = new Sculpt("loot");
  cyl(S, 0x7a3a2a, 0, 0.05, 0, 0.2, 0.03, { rot: [0.25, 0, 0], finish: "cloth" });
  S.add(P.thinTorus(), 0xa8b0b4, { at: [0, 0.05, 0], size: [0.2, 0.2, 0.3], rot: [Math.PI / 2 + 0.25, 0, 0], finish: "metal" });
  ball(S, GOLD, 0, 0.075, -0.005, 0.05, 0.025, 0.05, { rot: [0.25, 0, 0], finish: "metal" });
  box(S, 0xe0c060, 0, 0.068, 0, 0.36, 0.012, 0.035, { rot: [0.25, 0, 0], finish: "metal" });
  return { S, hover: 0, spin: 0, shadow: 0.22 };
}
function orb(core, shell = 0xd8f0ff) {
  const S = new Sculpt("loot");
  cyl(S, 0x5a4a3a, 0, 0.03, 0, 0.07, 0.05, { finish: "metal" });
  ball(S, core, 0, 0.17, 0, 0.055, 0.055, 0.055, { finish: "glow" });
  ball(S, shell, 0, 0.17, 0, 0.1, 0.1, 0.1, { finish: "glass" });
  return { S, hover: 0.04, spin: 0.6, shadow: 0.12 };
}
function special(id) {
  const S = new Sculpt("loot");
  let hover = 0.06, spin = 0.8, shadow = 0.12;
  if (id === 45) { // amulet of invisibility
    S.add(P.thinTorus(), GOLD, { at: [0, 0.2, 0], size: [0.08, 0.1, 0.08], finish: "metal" });
    S.add(P.gem(), 0xbfe8ff, { at: [0, 0.09, 0], size: [0.04, 0.055, 0.03], finish: "crystal" });
    ball(S, 0xbfe8ff, 0, 0.09, 0, 0.06, 0.06, 0.06, { finish: "ghost" });
  } else if (id === 47) { // scarab of negate spirit
    ball(S, 0x2a6ad8, 0, 0.11, 0, 0.08, 0.05, 0.1, { finish: "gloss" });
    box(S, GOLD, 0, 0.155, 0, 0.008, 0.012, 0.18, { finish: "metal" });
    ball(S, GOLD, 0, 0.11, 0.1, 0.04, 0.03, 0.035, { finish: "metal" });
    for (const x of [-1, 1]) for (const z of [-0.05, 0, 0.05]) cap(S, GOLD, x * 0.08, 0.08, z, 0.012, 0.06, 0.012, { rot: [0, 0, x * 1.1], finish: "metal" });
  } else if (id === 48) { // cube of undead control
    box(S, 0x2a2a3a, 0, 0.14, 0, 0.13, 0.13, 0.13, { rot: [0.6, 0.7, 0], finish: "gloss" });
    box(S, 0x7affb0, 0, 0.14, 0, 0.135, 0.02, 0.135, { rot: [0.6, 0.7, 0], finish: "glow" });
    box(S, 0x7affb0, 0, 0.14, 0, 0.02, 0.135, 0.135, { rot: [0.6, 0.7, 0], finish: "glow" });
  } else if (id === 49) { // device of theft prevention
    box(S, 0x8a6a3a, 0, 0.07, 0, 0.16, 0.12, 0.12, { finish: "metal" });
    cyl(S, 0xd8c08a, 0, 0.07, 0.065, 0.04, 0.02, { rot: [Math.PI / 2, 0, 0], finish: "metal" });
    box(S, 0xd83a3a, 0, 0.07, 0.078, 0.006, 0.04, 0.006, { finish: "glow" });
    hover = 0; spin = 0;
  } else if (id === 85) { // brass lamp
    S.add(lathe("lamp", [[0.001, 0], [0.7, 0.05], [1.0, 0.35], [0.7, 0.6], [0.35, 0.72], [0.001, 0.75]], 16), 0xd8a84a, { at: [0, 0.02, 0], size: [0.11, 0.18, 0.08], finish: "metal" });
    cap(S, 0xd8a84a, 0.13, 0.1, 0, 0.03, 0.14, 0.03, { rot: [0, 0, -1.1], finish: "metal" });
    S.add(P.thinTorus(), 0xd8a84a, { at: [-0.12, 0.1, 0], size: [0.04, 0.04, 0.04], rot: [Math.PI / 2, 0, 0], finish: "metal" });
    ball(S, 0xfff0a0, 0.19, 0.135, 0, 0.012, 0.012, 0.012, { finish: "glow" });
    hover = 0.02; spin = 0.3;
  } else if (id === 86) { // hand of fear
    ball(S, 0xe8e0c8, 0, 0.06, 0, 0.07, 0.03, 0.06);
    for (let i = 0; i < 4; i++) cap(S, 0xe8e0c8, -0.045 + i * 0.03, 0.08, 0.1, 0.018, 0.1, 0.018, { rot: [1.2, 0, 0] });
    cap(S, 0xe8e0c8, 0.07, 0.06, 0.02, 0.02, 0.08, 0.02, { rot: [0.5, 0, -1.0] });
    ball(S, 0xb04aff, 0, 0.09, 0, 0.11, 0.06, 0.11, { finish: "ghost" });
    hover = 0.02; spin = 0.4;
  } else if (id === 87) { // talisman of the sphere
    cyl(S, GOLD, 0, 0.16, 0, 0.08, 0.015, { rot: [Math.PI / 2, 0, 0], finish: "metal" });
    ball(S, 0x5ae8ff, 0, 0.16, 0.01, 0.045, 0.045, 0.045, { finish: "glow" });
    S.add(P.thinTorus(), 0xfff0b0, { at: [0, 0.16, 0], size: [0.1, 0.1, 0.1], finish: "metal" });
  } else if (id === 88) { // wand of wonder
    cyl(S, 0x3a2a4a, 0, 0.05, 0, 0.012, 0.3, { rot: [0, 0, Math.PI / 2 - 0.2], finish: "gloss" });
    ball(S, 0xffe08a, 0.15, 0.08, 0, 0.025, 0.025, 0.025, { finish: "glow" });
    for (let i = 0; i < 5; i++) spike(S, 0xfff0b0, 0.15 + Math.cos(i * 1.256) * 0.03, 0.08 + Math.sin(i * 1.256) * 0.03, 0, 0.008, 0.03, { rot: [0, 0, i * 1.256 - Math.PI / 2], finish: "glow" });
    hover = 0.02; spin = 0.5;
  } else if (id === 40) { // belt of striking
    S.add(P.torus(), 0x6a4a2c, { at: [0, 0.03, 0], size: [0.14, 0.14, 0.3], rot: [Math.PI / 2, 0, 0], finish: "cloth" });
    box(S, GOLD, 0, 0.035, 0.14, 0.06, 0.05, 0.02, { finish: "metal" });
    hover = 0; spin = 0;
  } else if (id === 43) { // book
    box(S, 0x6a2a2a, 0, 0.04, 0, 0.22, 0.05, 0.28, { rot: [0, 0.3, 0], finish: "cloth" });
    box(S, 0xf0e6c8, 0.01, 0.04, 0, 0.2, 0.036, 0.26, { rot: [0, 0.3, 0], finish: "cloth" });
    box(S, GOLD, 0, 0.066, 0, 0.06, 0.004, 0.06, { rot: [0, 0.3, 0], finish: "metal" });
    hover = 0; spin = 0;
  } else if (id === 83) { // cookie
    cyl(S, 0xc8904a, 0, 0.025, 0, 0.1, 0.035, { finish: "cloth" });
    for (let i = 0; i < 6; i++) ball(S, 0x3a2414, (hash(i) - 0.5) * 0.12, 0.045, (hash(i + 4) - 0.5) * 0.12, 0.014, 0.008, 0.014, { finish: "cloth" });
    hover = 0; spin = 0;
  } else return null;
  return { S, hover, spin, shadow };
}

const ARMOR = { 23: "platemail", 24: "chain", 25: "leather", 60: "ring", 61: "studded", 62: "splint", 63: "plate", 64: "stainless", 92: "elven" };
const RING_STONES = { 32: 0x5ae8a8, 33: 0x3ac85a, 34: 0x6a8ad8, 35: 0xffe04a, 36: 0x8ad8f0, 37: 0xd84a3a, 38: 0xb06ad8, 39: 0xff6a2a };
const WEAPONS = { 26: "sword", 27: "hammer", 28: "sword", 29: "sword", 30: "spear", 31: "dagger", 57: "axe", 58: "sword", 59: "flail", 65: "lance", 89: "staff", 90: "sword", 91: "sword" };
const GEMS = { 50: [0xeef8ff, "brilliant"], 51: [0xe0203a, "brilliant"], 52: [0x20c060, "brilliant"], 53: [0x2a5ae0, "brilliant"] };

function design(id, arg, known) {
  if (id === 42) return potion(POTION_COLORS[arg] ?? 0x8a7fa0, known && POTION_COLORS[arg] !== undefined);
  if (id === 41) return scroll(SCROLL_SEALS[arg] ?? 0xb02a2a, known);
  if (id === 18) return goldPile();
  if (GEMS[id]) return gem(...GEMS[id]);
  if (RING_STONES[id]) return ringItem(RING_STONES[id]);
  if (ARMOR[id]) return armor(ARMOR[id]);
  if (id === 68) return shield();
  if (id === 3) return orb(0xfff0a0);
  if (id === 46) return orb(0xff6a3a, 0xffd8c8);
  if (WEAPONS[id]) {
    const model = weaponModel(WEAPONS[id], id);
    return { built: model, lying: true, hover: 0, spin: 0, shadow: 0.26 };
  }
  return special(id);
}

const templates = new Map();
/* A loot prop for this floor tile, or null when the item keeps its classic model. */
export function lootModel(tile) {
  const known = tile.known !== false;
  const key = `${tile.id}:${tile.id === 41 || tile.id === 42 ? tile.arg ?? 0 : 0}:${known ? 1 : 0}`;
  if (!templates.has(key)) {
    const d = design(tile.id, tile.arg ?? 0, known);
    if (!d) {
      templates.set(key, null);
    } else {
      const group = new THREE.Group();
      group.name = "loot";
      const model = d.built || d.S.build({ gradient: [0, 0.35], shadeLow: 0.78 });
      model.name = "loot-model";
      if (d.lying) {
        // Weapons rest diagonally on the floor, blade along the tile.
        model.scale.setScalar(0.55);
        model.rotation.set(-Math.PI / 2, 0, -0.75);
        model.position.set(0.02, 0.035, 0.05);
      }
      const holder = new THREE.Group();
      holder.name = "loot-float";
      holder.add(model);
      group.add(holder, sharedContactShadow(d.shadow, 0.45));
      group.userData.loot = { hover: d.hover, spin: d.spin };
      templates.set(key, group);
    }
  }
  const template = templates.get(key);
  if (!template) return null;
  const clone = template.clone(true);
  clone.userData.loot = { ...template.userData.loot, phase: hash(tile.x * 31 + tile.y * 7) * 6.28 };
  const consumable = tile.id === 41 || tile.id === 42;
  clone.userData.look = consumable ? `${tile.id}:${known ? tile.arg ?? 0 : "unknown"}` : `${tile.id}`;
  return clone;
}

/* Hover and turn small treasures; the contact shadow breathes with the height. */
export function animateLoot(group, time, reduced) {
  const loot = group.userData.loot;
  if (!loot || (!loot.hover && !loot.spin)) return false;
  const holder = group.children[0];
  const shadow = group.children[1];
  if (reduced) {
    holder.position.y = loot.hover;
    return false;
  }
  const t = time + loot.phase;
  const lift = loot.hover * (1 + Math.sin(t * 2.1) * 0.35);
  holder.position.y = lift;
  holder.rotation.y = t * loot.spin;
  if (shadow) {
    const base = (shadow.userData.base ??= shadow.scale.x);
    const k = base * (1 - lift * 1.4);
    shadow.scale.set(k, 1, k);
  }
  return true;
}
