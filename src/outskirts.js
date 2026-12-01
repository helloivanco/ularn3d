import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mat, surface, surfaceLambert, worldMapped } from "./materials.js";

/*
 * The country around the walled town: a rolling meadow that rises into
 * wooded hills and a mountain ridge, a lake in a hollow to the north-west,
 * a dirt road from the north gate toward a distant smoking volcano, a forest
 * ring, boulders, battlements and corner towers on the town wall.
 *
 * Everything is a handful of draw calls: one terrain mesh with vertex
 * colours over the lawn's world-mapped grass, instanced trees and rocks, and
 * merged stonework. The far land fades into the scene fog.
 */

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => valueNoise(x, y) * 0.55 + valueNoise(x * 2.1, y * 2.1) * 0.3 + valueNoise(x * 4.3, y * 4.3) * 0.15;

/* Grid lines: a tile apart near the town, widening with distance. */
function gridLine(lo, hi, reach) {
  const lines = [];
  for (let v = lo; v <= hi + 1e-6; v += 1) lines.push(v);
  for (const side of [-1, 1]) {
    let v = side < 0 ? lo : hi, step = 1, travelled = 0;
    while (travelled < reach) {
      step = travelled < 10 ? 1 : travelled < 20 ? 1.6 : travelled < 34 ? 2.5 : 4;
      v += side * step;
      travelled += step;
      lines.push(v);
    }
  }
  return lines.sort((a, b) => a - b);
}

export class Outskirts {
  /* `bounds` is the outer ring of the town (its wall tiles, x0..x1, y0..y1).
   * The title backdrop asks for a lighter country (fewer trees, less reach). */
  constructor(bounds, { trees = 620, reach = 78, rocks = 90, reeds = 140, volcano = true, sectors = 8, clearing = 2.6 } = {}) {
    this.b = bounds;
    this.budget = { trees, reach, rocks, reeds, volcano, sectors, clearing };
    this.left = bounds.x0 - 0.5;
    this.right = bounds.x1 + 0.5;
    this.top = bounds.y0 - 0.5;
    this.bottom = bounds.y1 + 0.5;
    this.cx = (this.left + this.right) / 2;
    this.gateX = Math.round(this.cx) - 0.5;
    this.lake = { x: this.left - 13, z: this.top - 5, r: 8.5 };
    // A smaller second basin joins the first, so the lake isn't one oval.
    this.cove = { x: this.left - 8, z: this.top - 10.5, r: 5 };
    this.volcano = { x: this.cx + 17, z: this.top - 46 };
    // The road leaves the north gate and bends east toward the volcano.
    this.road = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      this.road.push([this.gateX + Math.sin(t * 2.4) * 6 + t * t * 9, this.top - 0.6 - t * 40]);
    }
    this.group = new THREE.Group();
    this.group.name = "outskirts";
  }
  /*
   * How far a point lies from the lake's middle, measured so that `lake.r`
   * is the shoreline: two joined basins with a wandering, noisy edge.
   */
  lakeDistance(x, z) {
    const dx = x - this.lake.x, dz = (z - this.lake.z) * 1.25;
    const a = Math.atan2(dz, dx);
    const wobble =
      Math.sin(a * 3 + 0.7) * 1.3 + Math.sin(a * 5 + 2.1) * 0.6 + (fbm(x * 0.16 + 9, z * 0.16 - 4) - 0.5) * 4.5;
    const main = Math.hypot(dx, dz) - wobble;
    const cove = Math.hypot(x - this.cove.x, (z - this.cove.z) * 1.1) + (this.lake.r - this.cove.r) -
      (fbm(x * 0.2 - 3, z * 0.2 + 7) - 0.5) * 3;
    return Math.min(main, cove);
  }
  /* Distance outside the town wall (0 within it). */
  outside(x, z) {
    const dx = Math.max(this.left - x, 0, x - this.right);
    const dz = Math.max(this.top - z, 0, z - this.bottom);
    return Math.hypot(dx, dz);
  }
  roadDistance(x, z) {
    let best = Infinity;
    for (let i = 1; i < this.road.length; i++) {
      const [ax, az] = this.road[i - 1], [bx, bz] = this.road[i];
      const vx = bx - ax, vz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
      best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
    }
    return best;
  }
  /* Ground height: flat at the wall, a gentle meadow, then hills and a ridge. */
  height(x, z) {
    const d = this.outside(x, z);
    if (d === 0) {
      const inside = x > this.left + 0.01 && x < this.right - 0.01 && z > this.top + 0.01 && z < this.bottom - 0.01;
      // Under the town's own floor tiles, or just below the wall's foot.
      return inside ? -0.26 : -0.04;
    }
    const n = fbm(x * 0.07, z * 0.07);
    let h = -0.05 + (n - 0.5) * 0.5 * smooth(1.5, 10, d);
    h += smooth(9, 38, d) * (1.5 + 5.5 * fbm(x * 0.045 + 7, z * 0.045 - 3));
    h += smooth(40, 62, d) * (7 + 11 * fbm(x * 0.03 - 11, z * 0.03 + 5));
    // The road is cut level into the slope.
    const road = this.roadDistance(x, z);
    h = h + (Math.min(h, 0.6) - h) * smooth(3.5, 1.2, road) * 0.85;
    // A hollow for the lake.
    const lake = this.lakeDistance(x, z);
    h -= smooth(this.lake.r + 3.5, this.lake.r - 1.5, lake) * (1.1 + Math.max(0, h));
    h -= smooth(this.lake.r - 1.5, this.lake.r - 7, lake) * 0.9; // deeper toward the middle
    return h;
  }
  terrainColor(x, z, h, slope, color) {
    const d = this.outside(x, z);
    const n = fbm(x * 0.21 + 3, z * 0.21 - 9);
    // Meadow, with sunnier and shadier patches.
    color.setRGB(0.6 + n * 0.12, 0.69 + n * 0.08, 0.47 + n * 0.05);
    const wood = smooth(6, 14, d) * (1 - smooth(46, 58, d));
    color.lerp(new THREE.Color(0.38, 0.5, 0.36), wood * 0.55);
    const rock = Math.max(smooth(0.45, 0.9, slope), smooth(44, 60, d) * 0.8);
    color.lerp(new THREE.Color(0.55, 0.56, 0.5), rock);
    const v = Math.hypot(x - this.volcano.x, z - this.volcano.z);
    color.lerp(new THREE.Color(0.32, 0.27, 0.25), smooth(22, 8, v));
    const road = this.roadDistance(x, z);
    color.lerp(new THREE.Color(0.6, 0.49, 0.34), smooth(1.9, 0.8, road) * smooth(0.2, 0.9, d));
    // The lake: sand at the waterline, weed-green shallows, a dark bed.
    if (h < -0.15) color.lerp(new THREE.Color(0.74, 0.69, 0.52), smooth(-0.15, -0.4, h));
    if (h < -0.45) color.lerp(new THREE.Color(0.42, 0.5, 0.36), smooth(-0.45, -0.8, h));
    if (h < -0.8) color.lerp(new THREE.Color(0.2, 0.26, 0.24), smooth(-0.8, -1.8, h));
    return color;
  }
  build() {
    this.buildTerrain();
    this.buildForest();
    this.buildRocks();
    if (this.budget.reeds) this.buildReeds();
    if (this.budget.volcano) this.buildVolcano();
    return this.group;
  }
  /* Reed beds along the lake shore. */
  buildReeds() {
    const reeds = this.scatter(this.budget.reeds, 53, (x, z, roll) => {
      const lake = this.lakeDistance(x, z);
      if (lake < this.lake.r - 2.2 || lake > this.lake.r + 1.2 || roll > 0.85) return null;
      const h = this.height(x, z);
      if (h < -0.75 || h > 0.1) return null;
      return { h };
    });
    const blades = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const g = new THREE.ConeGeometry(0.025, 0.7 + (i % 3) * 0.18, 4, 1);
      g.translate(0, 0.35 + (i % 3) * 0.09, 0);
      g.rotateZ(Math.cos(a) * 0.18);
      g.rotateX(Math.sin(a) * 0.18);
      g.translate(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09);
      blades.push(g.toNonIndexed());
    }
    const mesh = new THREE.InstancedMesh(mergeGeometries(blades), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), reeds.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    reeds.forEach((r, i) => {
      q.setFromAxisAngle(up, r.r * 6.28);
      const k = 0.8 + r.r * 0.7;
      m.compose(new THREE.Vector3(r.x, Math.max(r.h, -0.5) - 0.05, r.z), q, new THREE.Vector3(k, k, k));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.setHSL(0.14 + r.r * 0.07, 0.45, 0.22 + r.r * 0.08));
    });
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    // Lily pads float in the shallows.
    const pads = this.scatter(Math.round(this.budget.reeds / 6), 71, (x, z, roll) => {
      const h = this.height(x, z);
      return h < -0.7 && h > -1.5 && roll < 0.5 ? {} : null;
    });
    if (pads.length) {
      const pad = new THREE.CylinderGeometry(0.22, 0.22, 0.012, 9, 1, false, 0.5, Math.PI * 1.8);
      const lilies = new THREE.InstancedMesh(pad, new THREE.MeshLambertMaterial({ color: 0xffffff }), pads.length);
      pads.forEach((p, i) => {
        const k = 0.7 + p.r * 0.8;
        m.compose(new THREE.Vector3(p.x, -0.405, p.z), q.setFromAxisAngle(up, p.r * 6.28), new THREE.Vector3(k, 1, k));
        lilies.setMatrixAt(i, m);
        lilies.setColorAt(i, c.setHSL(0.26 + p.r * 0.05, 0.45, 0.24 + p.r * 0.06));
      });
      lilies.computeBoundingSphere();
      this.group.add(lilies);
    }
  }
  buildTerrain() {
    const reach = this.budget.reach;
    const xs = gridLine(this.left, this.right, reach);
    const zs = gridLine(this.top, this.bottom, reach);
    const nx = xs.length, nz = zs.length;
    const heights = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) heights[j * nx + i] = this.height(xs[i], zs[j]);
    // Normals and colours from the whole field, so chunk borders don't seam.
    const normals = new Float32Array(nx * nz * 3), colors = new Float32Array(nx * nz * 3);
    const color = new THREE.Color(), n = new THREE.Vector3();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, h = heights[k];
        const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
        const sx = (heights[j * nx + i1] - heights[j * nx + i0]) / (xs[i1] - xs[i0]);
        const sz = (heights[j1 * nx + i] - heights[j0 * nx + i]) / (zs[j1] - zs[j0]);
        n.set(-sx, 1, -sz).normalize();
        normals.set([n.x, n.y, n.z], k * 3);
        this.terrainColor(xs[i], zs[j], h, Math.hypot(sx, sz), color);
        colors.set([color.r, color.g, color.b], k * 3);
      }
    const material = worldMapped(surfaceLambert("grass", 0xffffff, { vertexColors: true }), 0.42);
    // Nine chunks (the town's own in the middle), each culled on its own.
    const cut = (lines, lo, hi) => [0, lines.findIndex((v) => v >= lo), lines.findIndex((v) => v >= hi), lines.length - 1];
    const ci = cut(xs, this.left, this.right), cj = cut(zs, this.top, this.bottom);
    for (let a = 0; a < 3; a++)
      for (let c = 0; c < 3; c++) {
        const i0 = ci[a], i1 = ci[a + 1], j0 = cj[c], j1 = cj[c + 1];
        const w = i1 - i0 + 1, d = j1 - j0 + 1;
        const position = new Float32Array(w * d * 3), normal = new Float32Array(w * d * 3), tint = new Float32Array(w * d * 3);
        for (let j = 0; j < d; j++)
          for (let i = 0; i < w; i++) {
            const src = (j0 + j) * nx + (i0 + i), dst = j * w + i;
            position.set([xs[i0 + i], heights[src], zs[j0 + j]], dst * 3);
            normal.set(normals.subarray(src * 3, src * 3 + 3), dst * 3);
            tint.set(colors.subarray(src * 3, src * 3 + 3), dst * 3);
          }
        const index = [];
        for (let j = 0; j < d - 1; j++)
          for (let i = 0; i < w - 1; i++) {
            const x0 = xs[i0 + i], x1 = xs[i0 + i + 1], z0 = zs[j0 + j], z1 = zs[j0 + j + 1];
            // Skip cells wholly inside the walls: the town's own tiles cover them.
            if (this.outside((x0 + x1) / 2, (z0 + z1) / 2) === 0 && this.outside(x0, z0) === 0 && this.outside(x1, z1) === 0) continue;
            const p = j * w + i;
            index.push(p, p + w, p + 1, p + 1, p + w, p + w + 1);
          }
        if (!index.length) continue;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
        geometry.setAttribute("color", new THREE.BufferAttribute(tint, 3));
        geometry.setIndex(index);
        geometry.computeBoundingSphere();
        const ground = new THREE.Mesh(geometry, material);
        ground.name = "outskirts-ground";
        ground.receiveShadow = true;
        this.group.add(ground);
      }
  }
  /* Scatter with a fixed seed so the country is the same every visit. */
  scatter(count, seed, accept) {
    const points = [];
    for (let i = 0; i < count * 6 && points.length < count; i++) {
      const x = this.cx + (hash(i, seed) - 0.5) * 150;
      const z = (this.top + this.bottom) / 2 + (hash(seed, i) - 0.5) * 150;
      // Never two in one spot: identical trees overlap face for face.
      if (points.some((q) => Math.abs(q.x - x) < 0.6 && Math.abs(q.z - z) < 0.6)) continue;
      const p = accept(x, z, hash(i * 3.1, seed + 0.7));
      if (p) points.push({ x, z, r: hash(i + 0.5, seed * 1.7), ...p });
    }
    return points;
  }
  buildForest() {
    const trees = this.scatter(this.budget.trees, 17, (x, z, roll) => {
      const d = this.outside(x, z);
      const clear = this.budget.clearing;
      if (d < clear || d > Math.min(64, this.budget.reach - 6)) return null;
      if (this.roadDistance(x, z) < 2.4) return null;
      const h = this.height(x, z);
      if (h < -0.12) return null;
      if (Math.hypot(x - this.volcano.x, z - this.volcano.z) < 25) return null;
      const density = smooth(clear, clear + 4.4, d) * (0.6 + 0.9 * fbm(x * 0.09 + 31, z * 0.09 - 17)) * (1 - smooth(46, 62, d) * 0.6);
      if (roll > density) return null;
      const pine = d > 22 || fbm(x * 0.12 - 5, z * 0.12 + 2) > 0.48;
      return { h, pine, d };
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const place = (geometry, material, list, scaleOf, colorOf) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((t, i) => {
        const k = scaleOf(t);
        q.setFromAxisAngle(up, t.r * Math.PI * 2);
        sc.set(k * (0.9 + t.r * 0.2), k, k * (0.9 + (1 - t.r) * 0.2));
        p.set(t.x, t.h - 0.05, t.z);
        m.compose(p, q, sc);
        mesh.setMatrixAt(i, m);
        if (colorOf) mesh.setColorAt(i, colorOf(t, c));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    };
    const pineScale = (t) => 0.8 + t.r * 0.75 + Math.min(0.6, t.d * 0.012);
    const broadScale = (t) => 0.75 + t.r * 0.6;
    // Trunk and crown share one mesh per kind: colour lives in the shape,
    // and each tree only varies its brightness and warmth a little.
    const wood = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const pine = pineGeometry(), broad = broadleafGeometry();
    const tint = (t, out, warm) => out.setRGB(0.82 + t.r * 0.3 + warm, 0.86 + t.r * 0.26, 0.82 + (1 - t.r) * 0.22 - warm);
    // Sectors around the town, so the camera skips the forest behind it.
    const cz = (this.top + this.bottom) / 2, sectors = this.budget.sectors;
    for (let sector = 0; sector < sectors; sector++) {
      const mine = trees.filter((t) => Math.floor(((Math.atan2(t.z - cz, t.x - this.cx) + Math.PI) / (Math.PI * 2)) * sectors) % sectors === sector);
      place(pine, wood, mine.filter((t) => t.pine), pineScale, (t, out) => tint(t, out, 0));
      place(broad, wood, mine.filter((t) => !t.pine), broadScale, (t, out) => tint(t, out, 0.08));
    }
    this.treeCount = trees.length;
  }
  buildRocks() {
    const rocks = this.scatter(this.budget.rocks, 41, (x, z, roll) => {
      const d = this.outside(x, z);
      if (d < 1.8 || this.roadDistance(x, z) < 1.6) return null;
      const lake = this.lakeDistance(x, z);
      const shore = lake > this.lake.r - 1.5 && lake < this.lake.r + 3;
      if (!shore && roll > 0.18 + smooth(30, 55, d) * 0.4) return null;
      return { h: this.height(x, z), d };
    });
    const geometry = new THREE.DodecahedronGeometry(0.5, 0);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), rocks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    rocks.forEach((r, i) => {
      const k = 0.4 + r.r * 1.1 + smooth(25, 55, r.d) * 1.5;
      e.set(r.r * 3, r.r * 7, r.r * 5);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(r.x, r.h - 0.1 * k, r.z), q, new THREE.Vector3(k * 1.2, k * 0.75, k));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.setRGB(0.5 + r.r * 0.12, 0.53 + r.r * 0.1, 0.48 + r.r * 0.08));
    });
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }
  buildVolcano() {
    // A basalt cone on the horizon; the crater glows through the haze and a
    // slow column of smoke rises from it.
    const { x, z } = this.volcano;
    const base = this.height(x, z) - 0.6;
    const profile = [[0, 10.9], [2.3, 10.8], [2.9, 12.9], [3.5, 13.2], [5.6, 10.6], [9.5, 6.6], [14, 3.3], [19, 1.1], [24.5, -0.2]];
    const cone = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 26);
    const tint = new Float32Array(cone.attributes.position.count * 3);
    for (let v = 0; v < cone.attributes.position.count; v++) {
      const h = cone.attributes.position.getY(v), px = cone.attributes.position.getX(v);
      const ash = smooth(2, 12, h), streak = 0.08 * Math.sin(px * 1.7 + h * 0.6);
      tint.set([0.42 - ash * 0.16 + streak, 0.38 - ash * 0.17 + streak * 0.6, 0.33 - ash * 0.15], v * 3);
    }
    cone.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    const mountain = new THREE.Mesh(cone, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mountain.position.set(x, base, z);
    mountain.name = "volcano";
    this.group.add(mountain);
    const top = base + 11.3;
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 18),
      // Fogged like the land, so from far off it is a warm smudge in the haze.
      new THREE.MeshBasicMaterial({ color: 0xff6a24, toneMapped: false, transparent: true, opacity: 0.85 }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(x, top - 0.35, z);
    this.group.add(glow);
    const smoke = new THREE.Group();
    smoke.name = "volcano-smoke";
    const puff = smokeTexture();
    for (let i = 0; i < 7; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: puff, color: 0x3a3836, transparent: true, opacity: 0.42 - i * 0.04, depthWrite: false }),
      );
      sprite.userData.rise = i;
      smoke.add(sprite);
    }
    smoke.position.set(x, top, z);
    this.smoke = smoke;
    this.group.add(smoke);
    this.animate(0);
  }
  /* Drift the smoke; called with the world clock while frames are drawn. */
  animate(time) {
    if (!this.smoke) return;
    for (const sprite of this.smoke.children) {
      const k = sprite.userData.rise;
      const life = (time * 0.04 + k / 7) % 1;
      sprite.position.set(Math.sin(time * 0.05 + k) * 0.8 + life * 5, 1 + life * 16, -life * 2);
      const size = 4 + life * 11;
      sprite.scale.set(size, size, 1);
      sprite.material.opacity = 0.38 * Math.sin(life * Math.PI);
    }
  }
  dispose() {
    this.smoke?.children[0]?.material.map?.dispose();
    this.group.traverse((o) => {
      if (o.isSprite) o.material.dispose();
    });
  }
}

/* Paint a geometry one colour (vertex colours), non-indexed for merging. */
function painted(g, r, gr, b) {
  const flat = g.index ? g.toNonIndexed() : g;
  const colors = new Float32Array(flat.attributes.position.count * 3);
  for (let v = 0; v < flat.attributes.position.count; v++) colors.set([r, gr, b], v * 3);
  flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return flat;
}
/* Three tiers of needles, darker below, on a short trunk, as one geometry. */
function pineGeometry() {
  const parts = [painted(trunkGeometry(0.11, 0.55), 0.3, 0.23, 0.17)];
  const tiers = [[0.78, 1.15, 0.95, 0.72], [0.6, 1.0, 1.55, 0.86], [0.4, 0.85, 2.1, 1]];
  tiers.forEach(([r, h, y, shade], i) => {
    const g = new THREE.ConeGeometry(r, h, 7, 1);
    g.rotateY(i * 0.6);
    g.translate(0, y, 0);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let v = 0; v < g.attributes.position.count; v++) {
      const top = (g.attributes.position.getY(v) - (y - h / 2)) / h;
      const k = shade * (0.72 + top * 0.35);
      colors.set([k * 0.17, k * 0.36, k * 0.24], v * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(g.toNonIndexed());
  });
  return mergeGeometries(parts);
}
/* A rounded crown of leaves in three lumps, on a trunk. */
function broadleafGeometry() {
  const parts = [painted(trunkGeometry(0.12, 1.05), 0.33, 0.25, 0.18)];
  for (const [x, y, z, r, detail] of [[0, 1.45, 0, 0.82, 1], [0.34, 1.85, -0.18, 0.56, 0], [-0.3, 1.78, 0.24, 0.5, 0]]) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const pos = g.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const k = 0.88 + hash(pos.getX(v) * 9.1, pos.getZ(v) * 7.3 + pos.getY(v)) * 0.22;
      pos.setXYZ(v, pos.getX(v) * k, pos.getY(v) * k * 0.86, pos.getZ(v) * k);
    }
    g.translate(x, y, z);
    const colors = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const k = 0.7 + ((pos.getY(v) - (y - r)) / (2 * r)) * 0.4;
      colors.set([k * 0.27, k * 0.42, k * 0.15], v * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  return mergeGeometries(parts);
}
function trunkGeometry(r, h) {
  const g = new THREE.CylinderGeometry(r * 0.7, r, h, 6, 1, true);
  g.translate(0, h / 2, 0);
  return g;
}
function smokeTexture() {
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = d >= 1 ? 0 : Math.pow(1 - d, 1.6) * (0.75 + 0.25 * valueNoise(x * 0.2, y * 0.2));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/* Battlements, corner towers and the north gate on the town wall.
 * `bounds` are the wall tiles' extent: merlons stand on their outer half. */
/* Box with UVs in metres, so a texture keeps one brick size on every face. */
function stoneBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face++)
    for (let v = face * 4; v < face * 4 + 4; v++) uv.setXY(v, uv.getX(v) * size[face][0], uv.getY(v) * size[face][1]);
  return g;
}
/* Round shapes: wrap the texture by circumference and height. */
function metricUV(g, around, tall) {
  const uv = g.attributes.uv;
  for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * around, uv.getY(v) * tall);
  return g;
}
export function townWallworks(bounds, wallTop) {
  const { x0, x1, y0, y1 } = bounds;
  const stone = surface("stone", 0x9eaa9e);
  const pieces = new Map();
  const add = (material, geometry) => {
    if (!pieces.has(material)) pieces.set(material, []);
    pieces.get(material).push(geometry);
  };
  const boxAt = (material, x, y, z, w, h, d) => add(material, stoneBox(w, h, d).translate(x, y, z));
  // Merlons along the outer edge of the wall walk, two per tile, leaving gaps.
  const merlonH = 0.26, my = wallTop + merlonH / 2 - 0.02;
  const gateX = Math.round((x0 + x1) / 2) - 0.5;
  for (let x = x0; x <= x1; x++)
    for (const [z, out] of [[y0, -1], [y1, 1]]) {
      if (z === y0 && Math.abs(x - gateX) < 1.6) continue;
      for (const o of [-0.25, 0.25]) boxAt(stone, x + o, my, z + out * 0.3, 0.24, merlonH, 0.22);
    }
  for (let z = y0 + 1; z < y1; z++)
    for (const [x, out] of [[x0, -1], [x1, 1]])
      for (const o of [-0.25, 0.25]) boxAt(stone, x + out * 0.3, my, z + o, 0.22, merlonH, 0.24);
  // Round towers at the four corners with slate cones.
  const slate = surface("roof", 0x8fb1b7);
  const gold = mat(0xd9b25c, { metalness: 0.6, roughness: 0.35 });
  for (const [x, z] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    add(stone, metricUV(new THREE.CylinderGeometry(0.72, 0.8, wallTop + 0.85, 14), 4.8, wallTop + 0.85).translate(x, (wallTop + 0.85) / 2 - 0.02, z));
    add(stone, metricUV(new THREE.CylinderGeometry(0.86, 0.86, 0.16, 14), 5.4, 0.16).translate(x, wallTop + 0.9, z));
    add(slate, metricUV(new THREE.ConeGeometry(0.95, 1.25, 14), 3, 1.6).translate(x, wallTop + 1.6, z));
    add(gold, new THREE.SphereGeometry(0.07, 8, 6).translate(x, wallTop + 2.28, z));
  }
  // The north gate: two square towers and an arch over a closed oak door.
  const wood = mat(0x5d4632, { roughness: 0.85 });
  const iron = mat(0x2e3133, { metalness: 0.5, roughness: 0.5 });
  for (const side of [-1, 1]) {
    const gx = gateX + side * 1.15;
    boxAt(stone, gx, (wallTop + 0.7) / 2 - 0.02, y0, 0.86, wallTop + 0.7, 1.12);
    boxAt(stone, gx, wallTop + 0.75, y0, 0.98, 0.12, 1.24);
    add(slate, metricUV(new THREE.ConeGeometry(0.72, 0.95, 4), 2.4, 1.2).rotateY(Math.PI / 4).translate(gx, wallTop + 1.28, y0));
  }
  add(stone, new THREE.TorusGeometry(0.72, 0.16, 6, 14, Math.PI).translate(gateX, wallTop - 0.42, y0 - 0.52));
  boxAt(wood, gateX, (wallTop - 0.42) / 2, y0 - 0.56, 1.3, wallTop - 0.42, 0.06);
  add(wood, new THREE.CylinderGeometry(0.65, 0.65, 0.06, 14, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(gateX, wallTop - 0.42, y0 - 0.56));
  for (const y of [0.3, 0.75]) boxAt(iron, gateX, y, y0 - 0.6, 1.32, 0.05, 0.03);
  const group = new THREE.Group();
  group.name = "town-wallworks";
  for (const [material, geometries] of pieces) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries.map((g) => (g.index ? g.toNonIndexed() : g))), material);
    geometries.forEach((g) => g.dispose());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { group, gateX };
}

/*
 * Tufts of longer grass and small clusters of wildflowers on the town lawn.
 * `tiles` are open grass tiles away from paths and buildings. Low enough
 * never to hide an item or the hero's feet.
 */
export function lawnDetails(tiles, seed = 5) {
  const tufts = [], flowers = [];
  tiles.forEach((t, i) => {
    const r = hash(t.x + seed, t.y - seed);
    if (r < 0.42) {
      const n = 1 + Math.floor(hash(t.y, t.x) * 3);
      for (let k = 0; k < n; k++)
        tufts.push({ x: t.x + (hash(t.x + k, t.y * 1.3) - 0.5) * 0.8, z: t.y + (hash(t.y + k, t.x * 0.7) - 0.5) * 0.8, r: hash(i, k) });
    }
    if (r > 0.9) {
      const hue = [0.13, 0.75, 0.0, 0.58][Math.floor(hash(t.x * 2, t.y) * 4)];
      for (let k = 0; k < 5; k++)
        flowers.push({ x: t.x + (hash(k, t.x + 0.3) - 0.5) * 0.55, z: t.y + (hash(t.y + 0.7, k) - 0.5) * 0.55, r: hash(k + i, 3), hue });
    }
  });
  const group = new THREE.Group();
  group.name = "lawn-details";
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  if (tufts.length) {
    const blades = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const g = new THREE.ConeGeometry(0.016, 0.13 + (i % 3) * 0.04, 3, 1);
      g.translate(0, 0.065, 0);
      g.rotateZ(Math.cos(a) * 0.26);
      g.rotateX(Math.sin(a) * 0.26);
      g.translate(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03);
      blades.push(g.toNonIndexed());
    }
    const mesh = new THREE.InstancedMesh(mergeGeometries(blades), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), tufts.length);
    tufts.forEach((t, i) => {
      q.setFromAxisAngle(up, t.r * 6.28);
      const k = 0.8 + t.r * 0.6;
      m.compose(new THREE.Vector3(t.x, -0.01, t.z), q, new THREE.Vector3(k, k, k));
      mesh.setMatrixAt(i, m);
      // Darker than they look in isolation: the town sun is strong.
      mesh.setColorAt(i, c.setHSL(0.22 + t.r * 0.05, 0.5, 0.15 + t.r * 0.05));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  if (flowers.length) {
    const blossom = new THREE.IcosahedronGeometry(0.035, 0).translate(0, 0.11, 0);
    const mesh = new THREE.InstancedMesh(blossom, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), flowers.length);
    flowers.forEach((f, i) => {
      m.compose(new THREE.Vector3(f.x, -0.01 + f.r * 0.04, f.z), q.identity(), new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, f.hue === 0.13 && f.r > 0.6 ? c.setRGB(0.95, 0.94, 0.86) : c.setHSL(f.hue, 0.65, 0.62));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
