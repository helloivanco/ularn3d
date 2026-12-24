import * as THREE from "three";
import { mat, surface } from "./materials.js";
import { heroModel } from "./hero.js";
import { weaponModel } from "./armory.js";
export { mat } from "./materials.js";
const shared = new Map();
const geometry = (key, create) => {
  if (!shared.has(key)) {
    const g = create();
    g.userData.shared = true;
    shared.set(key, g);
  }
  return shared.get(key);
};
// Box/orb/ring are the common solids. Rounded boxes and high-segment tori
// cost ~9× the triangles at a distance where the extra silhouette is lost.
const boxGeo = geometry("box", () => new THREE.BoxGeometry(1, 1, 1));
// Detail 0 keeps spheres readable at dungeon scale with 1/4 the triangles.
const sphereGeo = geometry("orb", () => new THREE.IcosahedronGeometry(1, 0));
const letterMaps = new Map();
function letterTexture(letter, ink, paper) {
  const key = `${letter}:${ink}:${paper}`;
  if (letterMaps.has(key)) return letterMaps.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = ink;
  ctx.font = "bold 46px ui-monospace, SFMono-Regular, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(letter, 32, 35);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.userData.shared = true;
  letterMaps.set(key, map);
  return map;
}
function letterPlate(group, letter, ink, paper, x, y, z, w, h, rx = -Math.PI / 2) {
  const plate = new THREE.Mesh(
    geometry("letter-plate", () => new THREE.PlaneGeometry(1, 1)),
    mat(0xffffff, { map: letterTexture(letter, ink, paper) }),
  );
  plate.position.set(x, y, z);
  plate.scale.set(w, h, 1);
  plate.rotation.x = rx;
  plate.castShadow = true;
  group.add(plate);
  return plate;
}
function mesh(group, geo, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}
export function box(g, color, x, y, z, w, h, d, extra) {
  return mesh(g, boxGeo, mat(color, extra), x, y, z, w, h, d);
}
export function block(g, kind, color, x, y, z, w, h, d) {
  return mesh(g, boxGeo, surface(kind, color), x, y, z, w, h, d);
}
export function orb(g, color, x, y, z, r, extra) {
  return mesh(g, sphereGeo, mat(color, extra), x, y, z, r, r, r);
}
export function cone(g, color, x, y, z, r, h, n = 6) {
  return mesh(
    g,
    geometry(`cone${n}`, () => new THREE.ConeGeometry(1, 1, n)),
    mat(color, { flatShading: true }),
    x,
    y,
    z,
    r,
    h,
    r,
  );
}
export function cylinder(g, color, x, y, z, r, h, n = 6) {
  return mesh(
    g,
    geometry(`cylinder${n}`, () => new THREE.CylinderGeometry(1, 1, 1, n)),
    mat(color),
    x,
    y,
    z,
    r,
    h,
    r,
  );
}
export function ring(g, color, r = 0.4, y = 0.025) {
  const m = mesh(
    g,
    geometry("ring", () => new THREE.TorusGeometry(1, 0.026, 3, 12)),
    mat(color, {
      emissive: color,
      emissiveIntensity: 0.65,
      metalness: 0.5,
      roughness: 0.3,
    }),
    0,
    y,
    0,
    r,
    r,
    r,
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}
/* Turned stone or wood: a lathe profile of [radius, height] pairs. */
function turned(g, kind, color, key, points, x, y, z, w, h, d = w, segments = 28) {
  const geo = geometry(`turned:${key}`, () =>
    new THREE.LatheGeometry(points.map(([r, at]) => new THREE.Vector2(r, at)), segments));
  return mesh(g, geo, surface(kind, color), x, y, z, w, h, d);
}
/* A block with worn, rounded edges. */
function hewn(g, kind, color, x, y, z, w, h, d, round = 0.03) {
  const key = `hewn:${[w, h, d, round].map((n) => n.toFixed(3)).join()}`;
  return mesh(g, geometry(key, () => {
    const across = new THREE.Shape();
    const a = w / 2 - round, b = d / 2 - round;
    across.moveTo(-a, -b).lineTo(a, -b).lineTo(a, b).lineTo(-a, b).closePath();
    const solid = new THREE.ExtrudeGeometry(across, { depth: h - round * 2, bevelThickness: round, bevelSize: round, bevelSegments: 2 });
    return solid.translate(0, 0, -(h - round * 2) / 2).rotateX(-Math.PI / 2);
  }), surface(kind, color), x, y, z);
}
/* A weathered lump of scanned rock. */
function crag(g, color, x, y, z, w, h, d) {
  return mesh(g, geometry("crag", () => {
    const solid = new THREE.SphereGeometry(0.5, 14, 10), at = solid.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const [px, py, pz] = [at.getX(i), at.getY(i), at.getZ(i)];
      const k = 0.98 + 0.13 * Math.sin(px * 9 + py * 5) * Math.cos(pz * 8 - py * 4) + 0.07 * Math.sin(px * 17 - pz * 13 + py * 11);
      at.setXYZ(i, px * k, py * k, pz * k);
    }
    solid.computeVertexNormals();
    return solid;
  }), surface("rock", color), x, y, z, w, h, d);
}
const IRON = { metalness: 0.85, roughness: 0.48 };
const BRASS = { metalness: 0.95, roughness: 0.32 };
export function tree(scale = 1) {
  const g = new THREE.Group();
  block(g, "wood", 0x6b5a45, 0, 0.65, 0, 0.14, 1.3, 0.14);
  for (let i = 0; i < 4; i++) {
    const crown = cone(
      g,
      [0x2d5046, 0x365f4d, 0x426c51, 0x527857][i],
      0,
      0.8 + i * 0.38,
      0,
      0.65 - i * 0.115,
      1.05,
      7,
    );
    crown.rotation.y = i * 0.7;
  }
  g.scale.setScalar(scale);
  return g;
}
function beam(g, color, a, b, r = 0.04) {
  const av = new THREE.Vector3(...a),
    bv = new THREE.Vector3(...b);
  const m = cylinder(
    g,
    color,
    ...av.clone().add(bv).multiplyScalar(0.5).toArray(),
    r,
    av.distanceTo(bv),
    6,
  );
  m.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    bv.sub(av).normalize(),
  );
  return m;
}
export function torch(g, x, y, z, scale = 1) {
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  holder.scale.setScalar(scale);
  g.add(holder);
  cylinder(holder, 0x61533a, 0, 0, 0, 0.04, 0.36);
  cone(holder, 0x332d28, 0, 0.17, 0, 0.11, 0.14);
  const flame = orb(holder, 0xffcc68, 0, 0.32, 0, 0.095, {
    emissive: 0xff931f,
    emissiveIntensity: 4,
    roughness: 1,
  });
  flame.scale.y *= 1.8;
  orb(holder, 0xfff0c0, 0, 0.29, -0.03, 0.05, {
    emissive: 0xffdf92,
    emissiveIntensity: 5,
  });
  holder.userData.flame = true;
  return holder;
}

/** Clear grip meshes without disposing shared geometries/materials. */
export function clearWieldedWeapon(grip) {
  while (grip.children.length) grip.remove(grip.children[0]);
}

/**
 * Build the in-hand weapon so attack swings show larger unique silhouettes
 * per weapon type — not tiny floor icons stuck on a default dagger blade.
 */
export function fillWieldedWeapon(grip, weapon = null) {
  clearWieldedWeapon(grip);
  const id = weapon?.id ?? null;
  const type = weapon?.type || "unarmed";
  grip.userData.weaponId = id;
  grip.userData.weaponType = type;
  if (!id || type === "unarmed") return grip;
  const model = weaponModel(type, id);
  if (model) {
    model.scale.setScalar(0.9);
    grip.add(model);
  }
  return grip;
}

export function hero(character = "Adventurer") {
  const g = heroModel(character);
  // The gold ring at the hero's feet, as since the first build: the eye finds
  // the hero at once among creatures, loot and the cave's gloom.
  const halo = ring(g, 0xe6c176, 0.38, 0.012);
  halo.name = "hero-ring";
  halo.geometry = geometry("hero-ring", () => new THREE.TorusGeometry(1, 0.022, 4, 56));
  return g;
}
function windowDetail(g, x, y, z, w = 0.25, h = 0.33) {
  block(g, "wood", 0x544c39, x, y, z, w + 0.07, h + 0.07, 0.055);
  box(g, 0xffd899, x, y, z + 0.031, w, h, 0.025, {
    emissive: 0xffb74d,
    emissiveIntensity: 1.15,
    roughness: 0.25,
  });
  box(g, 0x665a40, x, y, z + 0.05, 0.025, h - 0.006, 0.028);
  box(g, 0x665a40, x, y, z + 0.052, w - 0.006, 0.025, 0.026);
  block(
    g,
    "block",
    0xc2bea0,
    x,
    y - h / 2 - 0.05,
    z + 0.03,
    w + 0.12,
    0.06,
    0.12,
  );
}
function roof(g, color, y, w, d, h) {
  for (const side of [-1, 1]) {
    // One slope runs 6 mm longer at each gable: equal, their end faces lay in
    // one plane where the slopes cross at the ridge and the shingles flickered.
    const slab = block(
      g,
      "roof",
      color,
      (side * w) / 4,
      y + h / 2,
      0,
      Math.hypot(w / 2, h),
      0.085,
      side < 0 ? d : d + 0.012,
    );
    slab.rotation.z = -side * Math.atan2(h, w / 2);
  }
  // Ridge and barge trims sit proud of the shingles. Centred in the slab's
  // mid-plane, a trim's top facet lay within a millimetre of the roof surface
  // and the two flickered against each other along every gable.
  const lift = 0.06;
  const len = Math.hypot(w / 2, h);
  const nx = h / len, ny = w / 2 / len; // outward normal of the right-hand slope
  beam(g, 0x827d68, [0, y + h + lift + 0.02, -d / 2 - 0.04], [0, y + h + lift + 0.02, d / 2 + 0.04], 0.055);
  for (const z of [-d / 2 + 0.03, d / 2 - 0.03]) {
    beam(g, 0x5c584a, [-w / 2 - nx * lift, y + ny * lift, z], [-nx * lift * 0.2, y + h + lift, z], 0.05);
    beam(g, 0x5c584a, [nx * lift * 0.2, y + h + lift, z], [w / 2 + nx * lift, y + ny * lift, z], 0.05);
  }
}
export const LANDMARK_NAMES = {
  69: "HOME",
  12: "DND STORE",
  77: "TRADING POST",
  80: "REVENUE SERVICE",
  16: "BANK OF ULARN",
  15: "BANK",
  10: "THE COLLEGE",
  54: "THE CAVES",
  55: "THE VOLCANO",
  93: "TOWN",
  100: "THE HIDEOUT",
};
export function building(id) {
  const g = new THREE.Group();
  if (id === 54) {
    block(g, "block", 0x879184, 0, 0.09, 0, 1.85, 0.18, 1.4);
    for (const side of [-1, 1]) {
      block(g, "block", 0x818d81, side * 0.65, 0.74, 0, 0.39, 1.4, 0.7);
      block(g, "block", 0xb3b79e, side * 0.65, 0.17, 0, 0.52, 0.24, 0.85);
      block(g, "block", 0xb3b79e, side * 0.65, 1.38, 0, 0.5, 0.16, 0.84); // top clears the pillar's
    }
    const arch = new THREE.Mesh(
      geometry(
        "arch",
        () => new THREE.TorusGeometry(0.56, 0.19, 6, 12, Math.PI),
      ),
      surface("block", 0x9caa97),
    );
    arch.position.set(0, 1.34, 0);
    g.add(arch);
    box(g, 0x061116, 0, 0.74, 0.18, 0.91, 1.46, 0.15);
    for (let i = 0; i < 4; i++)
      block(
        g,
        "block",
        0x9b9e86,
        0,
        0.025 + i * 0.065,
        0.88 - i * 0.19,
        1.02 - i * 0.014,
        0.12,
        0.22,
      );
    torch(g, -0.9, 0.85, 0.35);
    torch(g, 0.9, 0.85, 0.35);
    ring(g, 0xa4d3c0, 0.52, 0.02);
    for (const x of [-0.64, 0.64])
      for (let i = 0; i < 3; i++)
        box(g, 0xa8b594, x, 0.52 + i * 0.23, 0.358, 0.12, 0.026, 0.025, {
          emissive: 0x52767a,
          emissiveIntensity: 0.4,
        });
    return g;
  }
  if (id === 55) {
    // A crater lip of heaped basalt around a pool of fire.
    const heap = [[12, 0.66, 0.25, 0.46, 0.62], [8, 0.52, 0.1, 0.36, 0.3], [7, 0.84, 0.06, 0.4, 0.3]];
    heap.forEach(([count, reach, y, wide, tall], ringIndex) => {
      for (let i = 0; i < count; i++) {
        const a = ((i + ringIndex * 0.5) / count) * Math.PI * 2, k = 0.85 + ((i * 37 + ringIndex * 11) % 10) * 0.035;
        const rock = crag(g, 0x6e625c, Math.cos(a) * reach, y, Math.sin(a) * reach, wide * k, tall * k * k, wide * k);
        rock.rotation.set(0.2 * Math.sin(i * 2.1), i * 1.9, 0.24 * Math.cos(i * 1.3));
      }
    });
    cylinder(g, 0xf1b447, 0, 0.04, 0, 0.52, 0.08, 24).material = mat(0xee872d, {
      emissive: 0xff5a16,
      emissiveIntensity: 2.5,
    });
    return g;
  }
  const stone = id === 69 ? 0xddd0a3 : id === 10 ? 0xb0c1b2 : 0xbbbaa5;
  const roofColor =
    id === 12
      ? 0x8b5750
      : id === 77
        ? 0x8d7960
        : id === 10
          ? 0x4a7a80
          : 0x577976;
  block(g, "block", 0x8a9380, 0, 0.1, 0, 1.72, 0.22, 1.52);
  block(g, "masonry", stone, 0, 0.76, 0, 1.42, 1.2, 1.2);
  for (const x of [-0.72, 0.72])
    for (const z of [-0.6, 0.6])
      block(g, "wood", 0x685b46, x, 0.79, z, 0.085, 1.27, 0.085);
  block(g, "wood", 0x75634b, 0, 0.37, 0.615, 1.45, 0.07, 0.06);
  block(g, "wood", 0x75634b, 0, 1.34, 0.615, 1.48, 0.085, 0.07);
  roof(g, roofColor, 1.36, 1.82, 1.62, 0.65);
  // The triangular gable and its timber braces sit under the two shingle slopes.
  const gable = cone(g, stone, 0, 1.56, 0, 0.72, 0.48, 4);
  gable.rotation.y = Math.PI / 4;
  gable.scale.z = 0.82;
  gable.material = surface("masonry", stone, { flatShading: true });
  block(g, "wood", 0x6a5441, 0, 0.51, 0.635, 0.34, 0.88, 0.07);
  box(g, 0xbba765, 0.105, 0.49, 0.686, 0.04, 0.06, 0.03, { metalness: 0.8 });
  windowDetail(g, -0.46, 0.93, 0.625, 0.22, 0.34);
  windowDetail(g, 0.46, 0.93, 0.625, 0.22, 0.34);
  block(g, "block", 0xb1b09a, 0, 0.16, 0.8, 0.65, 0.14, 0.43);
  block(g, "block", 0x8f9689, 0.43, 1.98, -0.28, 0.22, 0.62, 0.26);
  block(g, "block", 0xb9b9a1, 0.43, 2.3, -0.28, 0.29, 0.075, 0.31);
  torch(g, -0.24, 0.82, 0.72, 0.52);
  if (id === 10 || id === 16) {
    block(g, "masonry", 0xc0bfae, -0.64, 1.1, -0.36, 0.65, 2.2, 0.67);
    const r = cone(g, roofColor, -0.64, 2.59, -0.36, 0.56, 0.9, 8);
    r.material = surface("roof", roofColor);
    windowDetail(g, -0.64, 1.78, -0.005, 0.19, 0.42);
    orb(g, 0xe5c57d, -0.64, 3.08, -0.36, 0.052, {
      emissive: 0xdbb05a,
      emissiveIntensity: 1.8,
    });
  }
  if (id === 12 || id === 77) {
    for (let i = 0; i < 6; i++) {
      const awning = box(
        g,
        i % 2 ? 0xddd2a3 : roofColor,
        -0.6 + i * 0.24,
        1.04,
        0.99,
        0.24,
        0.045,
        0.75,
      );
      awning.rotation.x = 0.2;
    }
    for (const x of [-0.65, 0.65])
      block(g, "wood", 0x756343, x, 0.48, 1.26, 0.045, 0.96, 0.045);
    block(g, "wood", 0x8c7046, 0.42, 0.27, 1.02, 0.45, 0.42, 0.36);
    for (const z of [0.86, 1.2])
      box(g, 0x4c4b3c, 0.42, 0.27, z, 0.46, 0.06, 0.025);
  }
  return g;
}
export function itemModel(tile) {
  const g = new THREE.Group(),
    id = tile.id,
    n = tile.name.toLowerCase();
  if (tile.store && id !== 56) return building(id);
  if (tile.wall) {
    box(g, 0x52605c, 0, 0.52, 0, 0.98, 1.04, 0.98);
    box(g, 0x67716a, 0, 1.08, 0, 1.015, 0.09, 1.015);
    for (let i = 0; i < 2; i++)
      box(g, 0x36423f, 0, 0.34 + i * 0.37, 0.493, 0.98, 0.025, 0.015);
    return g;
  }
  if ([5, 13, 56, 93].includes(id)) {
    const up = id !== 13;
    const blocked = !!tile.stair?.blocked;
    g.userData.stairDirection = up ? "up" : "down";
    g.userData.stairBlocked = blocked;
    box(g, up ? 0x4a4a44 : 0x060a0c, 0, 0.01, 0, 0.94, 0.04, 0.94);
    for (let i = 0; i < 5; i++) {
      // Treads stand on solid risers going up and drop into the dark going down.
      const top = up ? 0.135 + i * 0.115 : 0.335 - i * 0.057;
      const step = up
        ? hewn(g, "block", 0xd6d8c6, 0, top / 2 + 0.012, 0.35 - i * 0.15, 0.74 - i * 0.012, top - 0.024, 0.166, 0.016)
        : hewn(g, "block", new THREE.Color(0xb9ab90).multiplyScalar(1 - i * 0.17).getHex(), 0, top - 0.045, 0.35 - i * 0.15, 0.72 - i * 0.012, 0.09, 0.166, 0.016);
      step.name = `step-${i}`;
    }
    // Raised handrails lead to the upper landing; a dark well frames the descent.
    for (const x of [-0.43, 0.43]) {
      if (up) beam(g, 0x8a6a45, [x, 0.42, 0.42], [x, 0.99, -0.4], 0.03);
      else hewn(g, "block", 0x9a917e, x, 0.15, 0, 0.1, 0.27, 0.92, 0.02);
      if (up) for (const [y, z] of [[0.21, 0.4], [0.49, -0.38]]) cylinder(g, 0x7a5c3a, x, y, z, 0.03, y * 2, 8);
    }
    if (blocked) {
      const landing = new THREE.Group();
      landing.name = "stair-blockage";
      const y = up ? 0.66 : 0.25;
      box(landing, 0x756e60, 0, y, -0.3, 0.8, 0.42, 0.28);
      for (let i = 0; i < 4; i++) {
        const rubble = orb(landing, 0x89816d, (i - 1.5) * 0.18,
          y - 0.16, -0.05 + (i % 2) * 0.1, 0.14 + (i % 2) * 0.025);
        rubble.scale.y = 0.65;
      }
      // A cross over the blocked landing stays legible from the overhead view.
      beam(landing, 0xd39a71, [-0.28, y + 0.23, -0.45], [0.28, y + 0.23, -0.15], 0.055);
      beam(landing, 0xd39a71, [-0.28, y + 0.23, -0.15], [0.28, y + 0.23, -0.45], 0.055);
      g.add(landing);
    } else {
      const arrow = cone(g, up ? 0xb2e3b9 : 0xefbb7d, 0.0, up ? 0.86 : 0.56, -0.3, 0.16, 0.2, 3);
      arrow.rotation.z = up ? 0 : Math.PI;
      arrow.name = up ? "up-arrow" : "down-arrow";
    }
    ring(g, up ? 0x9ac8a1 : 0xb49d6b, 0.46);
    return g;
  }
  if (id === 19 || id === 20) {
    for (const x of [-0.41, 0.41]) hewn(g, "block", 0xb9b7ab, x, 0.58, 0, 0.18, 1.16, 0.3);
    hewn(g, "block", 0xc4c2b4, 0, 1.2, 0, 1.0, 0.17, 0.33);
    if (id === 20) {
      hewn(g, "wood", 0x9a7550, 0, 0.56, 0, 0.64, 1.11, 0.09, 0.012);
      for (const y of [0.24, 0.86]) {
        box(g, 0x3b3a38, 0, y, 0, 0.62, 0.07, 0.13, IRON);
        for (const x of [-0.22, 0, 0.22]) for (const z of [-0.07, 0.07]) orb(g, 0x55524e, x, y, z, 0.018, IRON);
      }
      for (const z of [-0.07, 0.07]) {
        const pull = mesh(g, geometry("pull", () => new THREE.TorusGeometry(0.055, 0.013, 6, 16)), mat(0x9a7a45, BRASS), 0.2, 0.53, z);
        pull.rotation.x = z * 2;
      }
    }
    return g;
  }
  if (id === 7 || id === 17) {
    const wet = id === 7;
    g.userData.fountain = wet ? "flowing" : "dry";
    const stone = wet ? 0xb9beb6 : 0xa19c90;
    turned(g, "block", stone, "basin",
      [[0.001, 0], [1, 0], [1.02, 0.12], [0.93, 0.24], [0.9, 0.62], [1.02, 0.8], [1.03, 0.97], [0.98, 1], [0.86, 0.98], [0.82, 0.62], [0.001, 0.58]],
      0, 0, 0, 0.45, 0.34);
    turned(g, "block", stone, "stem",
      [[0.6, 0], [0.62, 0.1], [0.34, 0.2], [0.27, 0.45], [0.4, 0.62], [0.95, 0.7], [1, 0.76], [0.88, 0.75], [0.3, 0.72], [0.16, 0.85], [0.26, 0.93], [0.001, 1]],
      0, 0.18, 0, 0.17, 0.78);
    if (wet || tile.draining) {
      const water = new THREE.Group();
      water.name = "fountain-water";
      water.position.y = 0.19;
      const pool = { metalness: 0.1, roughness: 0.06, transparent: true, opacity: 0.86, envMapIntensity: 1.6 };
      mesh(water, geometry("pool", () => new THREE.CylinderGeometry(1, 1, 1, 24)), mat(0x2c6a72, pool), 0, 0.08, 0, 0.375, 0.02, 0.375);
      const spill = { roughness: 0.08, transparent: true, opacity: 0.5, emissive: 0x6fa9b0, emissiveIntensity: 0.25 };
      for (let i = 0; i < 6; i++) {
        // Thin arcs falling from the upper bowl into the pool.
        const stream = mesh(water, geometry("spill", () => new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(0.16, 0.55, 0), new THREE.Vector3(0.24, 0.55, 0), new THREE.Vector3(0.26, 0.09, 0)), 7, 0.011, 5)), mat(0xbfe3e6, spill), 0, 0, 0);
        stream.rotation.y = (i / 6) * Math.PI * 2;
      }
      g.add(water);
      if (!wet) {
        g.userData.drainAge = 0;
        g.userData.drainStartedAt = performance.now();
      }
    }
    if (!wet) {
      // Exposed sediment and cracks remain after the water recedes.
      for (const x of [-0.19, 0.18]) {
        const crack = box(g, 0x363b31, x, 0.205, 0.05, 0.017, 0.008, 0.27);
        crack.rotation.y = x * 3;
      }
    }
    return g;
  }
  if (id === 1) {
    hewn(g, "block", 0xa9aba0, 0, 0.07, 0, 0.92, 0.14, 0.74);
    hewn(g, "block", 0xb5b6aa, 0, 0.4, 0, 0.62, 0.56, 0.44);
    for (const x of [-0.27, 0.27]) for (const z of [-0.18, 0.18])
      turned(g, "block", 0xc6c5b6, "baluster", [[1, 0], [1, 0.08], [0.7, 0.14], [0.8, 0.5], [0.7, 0.86], [1, 0.92], [1, 1]], x, 0.135, z, 0.065, 0.56, 0.065, 12);
    hewn(g, "block", 0xcfcdbd, 0, 0.75, 0, 0.88, 0.13, 0.68);
    // An embroidered cloth, two candles and the altar's violet flame.
    hewn(g, "wood", 0x6a2430, 0, 0.817, 0, 0.3, 0.02, 0.7, 0.008).material = mat(0x5a1a26, { roughness: 0.95 });
    turned(g, "block", 0xffffff, "bowl", [[0.3, 0], [0.35, 0.1], [0.15, 0.25], [0.2, 0.4], [0.95, 0.85], [1, 1], [0.85, 0.95], [0.001, 0.6]], 0, 0.825, 0, 0.12, 0.13, 0.12, 20).material = mat(0xb48a46, BRASS);
    orb(g, 0xc6aeed, 0, 0.98, 0, 0.07, { emissive: 0x9d5ae6, emissiveIntensity: 2.4 }).scale.y *= 1.5;
    for (const x of [-0.32, 0.32]) {
      cylinder(g, 0xd8cdb0, x, 0.89, 0.05, 0.03, 0.16, 10);
      orb(g, 0xffd9a0, x, 1.0, 0.05, 0.022, { emissive: 0xffa040, emissiveIntensity: 4 }).scale.y *= 2;
    }
    return g;
  }
  if (id === 44) {
    hewn(g, "wood", 0xa27449, 0, 0.17, 0, 0.62, 0.32, 0.42, 0.015);
    // A barrel lid of planks under iron hoops.
    const half = geometry("lid", () => new THREE.CylinderGeometry(1, 1, 1, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2));
    const lid = mesh(g, half, surface("wood", 0x94683f), 0, 0.335, 0, 0.62, 0.17, 0.21);
    lid.name = "chest-lid";
    for (const x of [-0.25, 0, 0.25]) {
      box(g, 0x45413c, x, 0.17, 0, 0.055, 0.335, 0.445, IRON);
      mesh(g, half, mat(0x45413c, IRON), x, 0.337, 0, 0.055, 0.185, 0.224);
    }
    box(g, 0x45413c, 0, 0.325, 0, 0.635, 0.035, 0.436, IRON);
    box(g, 0xb08a45, 0, 0.29, 0.228, 0.11, 0.13, 0.03, BRASS);
    box(g, 0x14100c, 0, 0.275, 0.245, 0.02, 0.045, 0.004);
    return g;
  }
  if (id === 42) {
    orb(g, 0x759d9a, 0, 0.22, 0, 0.2, {
      emissive: 0x4b808b,
      emissiveIntensity: 0.35,
    });
    cylinder(g, 0xabc3b0, 0, 0.43, 0, 0.065, 0.21);
    cylinder(g, 0xad8751, 0, 0.55, 0, 0.073, 0.045);
    ring(g, 0x759d9a, 0.3);
    return g;
  }
  if (id === 41 || id === 43) {
    const book = id === 43;
    if (book) {
      box(g, 0x7c5750, 0, 0.09, 0, 0.42, 0.16, 0.52);
      box(g, 0xf0e2bf, 0.03, 0.115, 0, 0.38, 0.095, 0.46);
      letterPlate(g, "B", "#3b2416", "#f3e6c4", 0.02, 0.185, 0, 0.22, 0.28);
    } else {
      box(g, 0xddc998, 0, 0.08, 0, 0.4, 0.05, 0.5);
      cylinder(g, 0xc4ae78, 0, 0.09, -0.26, 0.055, 0.4, 8);
      cylinder(g, 0xc4ae78, 0, 0.09, 0.26, 0.055, 0.4, 8);
      letterPlate(g, "S", "#4a2f14", "#f7edd2", 0, 0.12, 0, 0.2, 0.26);
    }
    return g;
  }
  if (id === 18) {
    for (let i = 0; i < 5; i++)
      cylinder(
        g,
        0xd7b260,
        Math.sin(i * 3) * 0.17,
        0.04 + i * 0.035,
        Math.cos(i * 3) * 0.12,
        0.1,
        0.06,
      );
    return g;
  }
  if (id === 2 || id === 79) {
    box(g, 0xa29367, 0, 0.4, 0, 0.55, 0.15, 0.45);
    box(g, 0x8a7954, 0, 0.74, 0.22, 0.58, 0.8, 0.1);
    for (const x of [-0.22, 0.22])
      box(g, 0x9c875b, x, 0.25, 0, 0.09, 0.5, 0.38);
    orb(g, 0x739990, 0, 1.08, 0.15, 0.09);
    return g;
  }
  // Pits, dart traps, and express elevators each keep a distinct silhouette.
  if (id === 4) {
    g.userData.trapKind = "pit";
    // Deep well with cracked stone lip — reads as a hole, not a plate.
    cylinder(g, 0x030608, 0, -0.12, 0, 0.3, 0.28, 28);
    cylinder(g, 0x0c1416, 0, 0.01, 0, 0.38, 0.05, 28);
    const lip = ring(g, 0x8f7656, 0.44, 0.05);
    lip.name = "pit-rim";
    for (const [x, z, w, d] of [
      [-0.3, 0.1, 0.05, 0.22],
      [0.24, -0.2, 0.04, 0.2],
      [0.05, 0.32, 0.06, 0.14],
      [-0.12, -0.28, 0.05, 0.16],
    ]) {
      const crack = box(g, 0x5c5344, x, 0.04, z, w, 0.02, d);
      crack.rotation.y = x + z;
    }
    return g;
  }
  if (id === 74) {
    g.userData.trapKind = "dart";
    // Pressure plate with a ring of vertical darts — no pit silhouette.
    box(g, 0x6a735f, 0, 0.02, 0, 0.72, 0.035, 0.72);
    box(g, 0x55604f, 0, 0.05, 0, 0.5, 0.02, 0.5);
    ring(g, 0x8fba7a, 0.38, 0.04);
    for (const [x, z] of [
      [-0.16, -0.12],
      [0.14, -0.08],
      [-0.02, 0.16],
      [0.18, 0.14],
      [-0.2, 0.06],
      [0.08, -0.2],
    ]) {
      const dart = cone(g, 0xc9d9b4, x, 0.16, z, 0.04, 0.22, 4);
      dart.name = "dart-spike";
      dart.rotation.x = 0.12;
    }
    return g;
  }
  if (id === 6 || id === 14) {
    const up = id === 6;
    g.userData.trapKind = up ? "elevator-up" : "elevator-down";
    g.userData.elevatorDirection = up ? "up" : "down";
    if (up) {
      // Open scaffold cab with rising green chevron.
      box(g, 0x243028, 0, 0.02, 0, 0.9, 0.04, 0.9);
      box(g, 0x7a9e5a, 0, 0.1, 0, 0.62, 0.1, 0.62);
      for (const x of [-0.42, 0.42]) {
        box(g, 0x566b48, x, 0.55, -0.4, 0.08, 0.95, 0.08);
        box(g, 0x566b48, x, 0.55, 0.4, 0.08, 0.95, 0.08);
      }
      box(g, 0x6a8658, 0, 0.95, 0, 0.86, 0.06, 0.86);
      // Twin rising rails unique to the up cab.
      box(g, 0xb2e3b9, -0.2, 0.35, 0, 0.04, 0.4, 0.04);
      box(g, 0xb2e3b9, 0.2, 0.35, 0, 0.04, 0.4, 0.04);
      const arrow = cone(g, 0xb2e3b9, 0, 0.48, 0, 0.16, 0.28, 3);
      arrow.rotation.z = 0;
      arrow.name = "elevator-up-arrow";
      ring(g, 0x7a9e5a, 0.5, 0.03);
    } else {
      // Recessed amber shaft with hanging cage and down chevron.
      box(g, 0x1a1612, 0, 0.02, 0, 0.9, 0.04, 0.9);
      cylinder(g, 0x3a2e22, 0, -0.044, 0, 0.35, 0.18, 28); // shaft mouth stands just proud of the plate
      box(g, 0x9a7a52, 0, 0.08, 0, 0.55, 0.06, 0.55);
      for (const a of [-0.38, 0.38]) {
        box(g, 0x6a5a42, a, 0.35, a, 0.07, 0.55, 0.07);
        box(g, 0x6a5a42, a, 0.35, -a, 0.07, 0.55, 0.07);
      }
      box(g, 0x7a6a48, 0, 0.62, 0, 0.7, 0.05, 0.7);
      const arrow = cone(g, 0xefbb7d, 0, 0.32, 0, 0.14, 0.24, 3);
      arrow.rotation.z = Math.PI;
      arrow.name = "elevator-down-arrow";
      ring(g, 0x9a7a52, 0.48, 0.03);
    }
    return g;
  }
  if (id === 102) {
    // Town portal — twin rings with a cyan core, distinct from teleport traps.
    g.userData.portal = true;
    ring(g, 0x4ecdc4, 0.42, 0.04);
    ring(g, 0x2a9d8f, 0.28, 0.12);
    orb(g, 0x9ef0e8, 0, 0.35, 0, 0.12, {
      emissive: 0x4ecdc4,
      emissiveIntensity: 2.2,
    });
    cylinder(g, 0x1a4a48, 0, 0.08, 0, 0.08, 0.5, 6);
    return g;
  }
  if (/pit|trap/.test(n)) {
    g.userData.trapKind = "trap";
    cylinder(g, 0x091213, 0, 0.015, 0, 0.4, 0.025);
    ring(g, 0x8f7656, 0.4);
    return g;
  }
  if (/sword|dagger|spear|lance|blade|slayer|axe|flail|hammer/.test(n)) {
    const blade = box(g, 0xc0cbc3, 0, 0.3, 0, 0.07, 0.61, 0.07);
    blade.rotation.z = -0.6;
    box(g, 0xba985d, -0.15, 0.1, 0, 0.25, 0.06, 0.09);
    return g;
  }
  if (/armor|mail|plate|shield/.test(n)) {
    cone(g, 0x8a9e97, 0, 0.26, 0, 0.27, 0.45, 6);
    box(g, 0xa5b4a6, 0, 0.48, 0, 0.47, 0.12, 0.26);
    return g;
  }
  if (id === 8) {
    cylinder(g, 0x8a988b, 0, 0.12, 0, 0.32, 0.24);
    const h = hero();
    h.scale.setScalar(0.75);
    h.position.y = 0.25;
    h.traverse((o) => {
      if (o.isMesh) o.material = mat(0x9ba897);
    });
    g.add(h);
    return g;
  }
  if (id === 11) {
    block(g, "wood", 0x8a764e, 0, 0.6, 0, 0.56, 1.1, 0.1);
    box(g, 0x9fc5c5, 0, 0.64, -0.06, 0.43, 0.84, 0.025, {
      metalness: 0.9,
      roughness: 0.08,
    });
    for (const x of [-0.22, 0.22]) box(g, 0x88704d, x, 0.12, 0, 0.1, 0.24, 0.3);
    return g;
  }
  if ((id >= 32 && id <= 39) || id === 40 || id === 45) {
    const hoop = ring(g, 0xdbbb72, 0.18, 0.18);
    hoop.rotation.x = 0.6;
    orb(g, 0x86b8ad, 0, 0.34, -0.03, 0.065, {
      emissive: 0x528e83,
      emissiveIntensity: 0.7,
    });
    return g;
  }
  if (id >= 50 && id <= 53) {
    const color = [0xc6dfdc, 0xc56570, 0x6bbb96, 0x699ac9][id - 50];
    const gem = mesh(
      g,
      geometry("gem", () => new THREE.OctahedronGeometry(1)),
      mat(color, {
        metalness: 0.4,
        roughness: 0.17,
        emissive: color,
        emissiveIntensity: 0.2,
      }),
      0,
      0.24,
      0,
      0.19,
      0.27,
      0.19,
    );
    gem.rotation.z = 0.2;
    ring(g, color, 0.28);
    return g;
  }
  if (id === 22) {
    orb(g, 0xd1dfce, 0, 0.35, 0, 0.24);
    orb(g, 0x83b5ca, 0, 0.35, -0.19, 0.135, {
      emissive: 0x61a6c8,
      emissiveIntensity: 0.6,
    });
    orb(g, 0x172c3b, 0, 0.35, -0.31, 0.062);
    ring(g, 0xb8a2d0, 0.34);
    return g;
  }
  if (id === 48) {
    box(g, 0x8d799f, 0, 0.23, 0, 0.35, 0.35, 0.35, {
      metalness: 0.5,
      emissive: 0x67537d,
      emissiveIntensity: 0.4,
    });
    return g;
  }
  const color = /ruby|annihilation/.test(n)
    ? 0xc76f76
    : /emerald/.test(n)
      ? 0x76bd9a
      : /sapphire|eye/.test(n)
        ? 0x7bb9cf
        : 0xc0a66d;
  orb(g, color, 0, 0.24, 0, 0.18, { emissive: color, emissiveIntensity: 0.4 });
  ring(g, color, 0.27);
  return g;
}
export function monsterModel(monster) {
  const g = new THREE.Group(),
    n = monster.name.toLowerCase();
  let c = 0x918876;
  try {
    if (monster.color) c = new THREE.Color(monster.color);
  } catch {
    /* Default */
  }
  if (/dragon|demon|hellfire/.test(n)) {
    cone(g, c, 0, 0.43, 0, 0.34, 0.78, 6);
    orb(g, c, 0, 0.96, -0.04, 0.25);
    for (const x of [-1, 1]) {
      const wing = cone(g, c, x * 0.42, 0.67, 0.15, 0.45, 0.16, 3);
      wing.rotation.set(0, 0, x * 0.6);
      cone(g, 0xe1c9a0, x * 0.15, 1.2, 0, 0.065, 0.29);
      box(g, c, x * 0.23, 0.17, 0, 0.18, 0.34, 0.3);
    }
    const tail = cone(g, c, 0, 0.2, 0.6, 0.15, 0.9);
    tail.rotation.x = 1.2;
  } else if (/snake|worm|naga|centipede/.test(n)) {
    for (let i = 0; i < 6; i++)
      orb(
        g,
        c,
        Math.sin(i) * 0.13,
        0.15,
        0.35 - i * 0.14,
        0.14 + (i === 5 ? 0.03 : 0),
      );
  } else if (/eye|vortex|sphere/.test(n)) {
    orb(g, c, 0, 0.58, 0, 0.33, { emissive: c, emissiveIntensity: 0.3 });
    orb(g, 0xe5dec5, 0, 0.57, -0.27, 0.14);
    orb(g, 0x191d1c, 0, 0.57, -0.39, 0.065);
  } else if (/mold|fung|mound|cube/.test(n)) {
    if (/cube/.test(n))
      box(g, c, 0, 0.35, 0, 0.68, 0.7, 0.68, {
        transparent: true,
        opacity: 0.7,
      });
    else {
      cylinder(g, 0xaeac88, 0, 0.18, 0, 0.09, 0.35);
      cone(g, c, 0, 0.44, 0, 0.4, 0.32, 7);
    }
  } else if (
    /bat|bug|ant|spider|le[mn]ming|rat|jackal|hound|lizard|rothe/.test(n)
  ) {
    const body = orb(g, c, 0, 0.25, 0, 0.25);
    body.scale.z *= 1.3;
    orb(g, c, 0, 0.35, -0.3, 0.17);
    for (const x of [-0.2, 0.2])
      for (const z of [-0.15, 0.2]) box(g, c, x, 0.1, z, 0.065, 0.23, 0.075);
    if (/bat/.test(n))
      for (const x of [-0.4, 0.4]) {
        const wing = cone(g, c, x, 0.4, 0, 0.33, 0.07, 3);
        wing.rotation.z = x;
      }
  } else {
    const cloth = new THREE.Color(c).multiplyScalar(0.48);
    box(g, cloth, 0, 0.5, 0, 0.37, 0.5, 0.27);
    box(g, 0x625243, 0, 0.31, 0, 0.39, 0.065, 0.29);
    box(g, 0xb9a26c, 0, 0.31, -0.155, 0.07, 0.07, 0.035, { metalness: 0.7 });
    for (const x of [-0.19, 0.19])
      orb(g, 0x7a867c, x, 0.68, 0, 0.115, { metalness: 0.45 });
    orb(g, c, 0, 0.85, -0.19, 0.068);
    for (const x of [-0.3, 0.3]) orb(g, c, x, 0.28, 0, 0.075);
    if (/wizard|lich|magician|gnome/.test(n)) {
      cone(g, cloth, 0, 1.11, 0, 0.24, 0.39, 7);
      cylinder(g, 0x736147, 0.36, 0.5, 0, 0.028, 0.9);
      orb(g, 0xb28ccf, 0.36, 0.97, 0, 0.072, {
        emissive: 0x9870ba,
        emissiveIntensity: 1.2,
      });
    } else if (!/ghost|wraith|poltergeist/.test(n)) {
      const weapon = box(g, 0x9cabaa, 0.32, 0.46, -0.08, 0.045, 0.48, 0.045, {
        metalness: 0.7,
      });
      weapon.rotation.x = -0.3;
      box(g, 0xb9a16c, 0.32, 0.24, -0.04, 0.16, 0.035, 0.05);
    }

    orb(g, c, 0, 0.88, 0, 0.2);
    for (const x of [-0.13, 0.13])
      box(g, 0x394642, x, 0.16, 0, 0.12, 0.32, 0.16);
    for (const x of [-0.3, 0.3]) box(g, c, x, 0.5, 0, 0.12, 0.45, 0.14);
    if (/wraith|ghost|poltergeist/.test(n)) cone(g, c, 0, 0.35, 0, 0.36, 0.6);
  }
  for (const x of [-0.075, 0.075])
    orb(
      g,
      0xe7a17c,
      x,
      /dragon|demon|hellfire/.test(n)
        ? 1.01
        : /bug|ant|lemming|rat|hound|jackal/.test(n)
          ? 0.4
          : 0.91,
      -0.185,
      0.024,
      { emissive: 0xed7742, emissiveIntensity: 2 },
    );
  ring(g, 0xbd705b, 0.37);
  return g;
}
