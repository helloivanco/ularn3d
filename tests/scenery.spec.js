import { test, expect } from "@playwright/test";
const errors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") list.push(message.text());
  });
});
test.afterEach(async ({ page }) => expect(errors.get(page)).toEqual([]));
async function start(page) {
  await page.addInitScript(() => localStorage.setItem("ularn3d.quality", "balanced"));
  await page.goto("/play/");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 15000 });
  await page.locator("#hero-name").fill("Test Hero");
  await page.locator("#begin").click();
  await expect(page.locator("#hud")).toHaveJSProperty("hidden", false);
}

/*
 * Two surfaces facing the same way in the same plane fight for each pixel and
 * flicker as the camera moves (z-fighting). Scan every visible mesh's world
 * triangles, bucket them by plane, and report overlapping pairs.
 */
async function coplanarPairs(page) {
  return page.evaluate(() => {
    const world = window.__ularnWorld;
    const scene = world.scene;
    scene.updateMatrixWorld(true);
    const Matrix = world.camera.matrixWorld.constructor, Vector = world.camera.position.constructor;
    const m = new Matrix(), im = new Matrix(), v = new Vector();
    const tris = [];
    scene.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      for (let p = o; p; p = p.parent) if (!p.visible) return;
      // Scattered trees, rocks and reeds interpenetrate like real ones; only
      // built surfaces and the meadow are held to "never share a plane".
      if (o.isInstancedMesh && (o.parent?.name === "outskirts" || o.parent?.name === "lawn-details")) return;
      // The hero (audited on its own below) may stand on any object's tile.
      for (let p = o; p; p = p.parent) if (p.name === "hero") return;
      const pos = o.geometry.attributes.position, index = o.geometry.index;
      const count = o.isInstancedMesh ? o.count : 1;
      const n = (index ? index.count : pos.count) / 3;
      if (n * count > 40000) return; // the forest and meadow are checked by construction
      for (let k = 0; k < count; k++) {
        m.copy(o.matrixWorld);
        if (o.isInstancedMesh) {
          o.getMatrixAt(k, im);
          m.multiply(im);
        }
        for (let t = 0; t < n; t++) {
          const pts = [0, 1, 2].map((c) => {
            v.fromBufferAttribute(pos, index ? index.getX(t * 3 + c) : t * 3 + c).applyMatrix4(m);
            return [v.x, v.y, v.z];
          });
          tris.push({ pts, id: `${o.uuid}#${k}`, double: o.material?.side === 2, name: `${o.name || o.type}:${o.material?.color?.getHexString?.() ?? ""}` });
        }
      }
    });
    const buckets = new Map();
    for (const t of tris) {
      const [a, b, c] = t.pts;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const len = Math.hypot(...nn);
      if (len < 1e-6) continue;
      nn = nn.map((x) => x / len);
      t.n = nn;
      const big = nn.reduce((best, x, i) => (Math.abs(x) > Math.abs(nn[best]) ? i : best), 0);
      const s = nn[big] < 0 ? -1 : 1;
      const cn = nn.map((x) => x * s);
      t.big = big;
      const key = `${cn.map((x) => Math.round(x * 200)).join(",")}|${Math.round((cn[0] * a[0] + cn[1] * a[1] + cn[2] * a[2]) * 400)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(t);
    }
    const pairs = new Set();
    for (const list of buckets.values())
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          if (a.id === b.id) continue;
          const facing = a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] > 0.99;
          if (!facing && !a.double && !b.double) continue;
          let overlap = 1;
          for (const k of [0, 1, 2].filter((k) => k !== a.big)) {
            const lo = Math.max(Math.min(...a.pts.map((p) => p[k])), Math.min(...b.pts.map((p) => p[k])));
            const hi = Math.min(Math.max(...a.pts.map((p) => p[k])), Math.max(...b.pts.map((p) => p[k])));
            overlap *= Math.max(0, hi - lo);
          }
          if (overlap > 0.0004) pairs.add([a.name, b.name].sort().join(" / "));
        }
    return { triangles: tris.length, pairs: [...pairs] };
  });
}

test("no surfaces in the town or the caves fight for the same pixels", async ({ page }) => {
  await start(page);
  await page.waitForTimeout(300);
  const town = await coplanarPairs(page);
  expect(town.triangles).toBeGreaterThan(5000);
  expect(town.pairs).toEqual([]);
  await page.evaluate(() => {
    newcavelevel(3);
    for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) setKnow(x, y, KNOWALL);
    paint();
  });
  await page.waitForTimeout(300);
  const cave = await coplanarPairs(page);
  expect(cave.triangles).toBeGreaterThan(2000);
  expect(cave.pairs).toEqual([]);
});

test("the walled town sits in open country, not on a stretched slab", async ({ page }) => {
  await start(page);
  const country = await page.evaluate(() => {
    const world = window.__ularnWorld;
    const named = (name) => {
      const found = [];
      world.scene.traverse((o) => o.name === name && found.push(o));
      return found;
    };
    let trees = 0, widest = 0;
    world.scene.traverse((o) => {
      if (o.isInstancedMesh && o.parent?.name === "outskirts" && o.geometry.attributes.color) trees += o.count;
      if (o.isMesh && !o.isInstancedMesh && !["outskirts-ground", "volcano"].includes(o.name) && o !== world.water) {
        o.geometry.computeBoundingBox();
        const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        widest = Math.max(widest, box.max.x - box.min.x);
      }
    });
    return {
      ground: named("outskirts-ground").length,
      wallworks: named("town-wallworks").length,
      volcano: named("volcano").length,
      lawn: named("lawn-details").length,
      trees,
      widest,
      lake: world.water.visible ? +world.water.position.y.toFixed(2) : null,
    };
  });
  expect(country.ground).toBeGreaterThanOrEqual(8); // the meadow in culled chunks
  expect(country.wallworks).toBe(1);
  expect(country.volcano).toBe(1);
  expect(country.lawn).toBe(1);
  expect(country.trees).toBeGreaterThan(200);
  expect(country.lake).toBe(-0.42);
  // Nothing (but the meadow and the lake) spans much more than the town.
  expect(country.widest).toBeLessThan(30);
});

test("the home page's 3D town ignores the mouse without errors", async ({ page }) => {
  await page.goto("/");
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible({ timeout: 15000 });
  const box = await canvas.boundingBox();
  for (let i = 0; i < 6; i++) await page.mouse.move(box.x + box.width * (0.3 + i * 0.08), box.y + box.height * 0.5);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.55);
  await page.waitForTimeout(300);
});

test("no hero, creature or floor item has surfaces that fight each other", async ({ page }) => {
  await page.goto("/play/");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 15000 });
  const result = await page.evaluate(async () => {
    const { heroModel } = await import("/src/hero.js");
    const { creatureModel } = await import("/src/creatures.js");
    const { lootModel } = await import("/src/loot.js");
    const V = window.__ularnWorld.camera.position.constructor;
    const overlap = (root) => {
      root.updateMatrixWorld(true);
      const tris = [];
      root.traverse((o) => {
        if (!o.isMesh) return;
        const p = o.geometry.attributes.position, idx = o.geometry.index, n = (idx ? idx.count : p.count) / 3;
        for (let t = 0; t < n; t++)
          tris.push({
            pts: [0, 1, 2].map((c) => new V().fromBufferAttribute(p, idx ? idx.getX(t * 3 + c) : t * 3 + c).applyMatrix4(o.matrixWorld).toArray()),
            id: o.uuid,
            double: o.material?.side === 2,
          });
      });
      const buckets = new Map();
      for (const t of tris) {
        const [a, b, c] = t.pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const len = Math.hypot(...nn);
        if (len < 1e-7) continue;
        nn = nn.map((x) => x / len);
        t.n = nn;
        const big = nn.reduce((best, x, i) => (Math.abs(x) > Math.abs(nn[best]) ? i : best), 0);
        const cn = nn.map((x) => x * (nn[big] < 0 ? -1 : 1));
        t.big = big;
        const key = `${cn.map((x) => Math.round(x * 200)).join(",")}|${Math.round((cn[0] * a[0] + cn[1] * a[1] + cn[2] * a[2]) * 400)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(t);
      }
      let area = 0;
      for (const list of buckets.values())
        for (let i = 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i], b = list[j];
            if (a.id === b.id) continue;
            if (a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] < 0.99 && !a.double && !b.double) continue;
            let o = 1;
            for (const k of [0, 1, 2].filter((k) => k !== a.big)) {
              const lo = Math.max(Math.min(...a.pts.map((p) => p[k])), Math.min(...b.pts.map((p) => p[k])));
              const hi = Math.min(Math.max(...a.pts.map((p) => p[k])), Math.max(...b.pts.map((p) => p[k])));
              o *= Math.max(0, hi - lo);
            }
            if (o > 0.0001) area += o;
          }
      return area;
    };
    // Plane buckets depend on where a model stands, so check a few placements.
    const placements = [[0, 0, 0], [13.37, 0.21, 7.71], [-5.13, 0.47, 21.9]];
    const fights = (model) =>
      placements.some(([x, y, z]) => {
        model.position.set(x, y, z);
        return overlap(model) > 0;
      });
    const bad = [];
    let models = 0;
    for (const c of ["Adventurer", "Wizard", "Rogue", "Elf", "Dwarf", "Ogre", "Klingon", "Rambo"]) {
      models++;
      if (fights(heroModel(c))) bad.push(`hero ${c}`);
    }
    for (let id = 1; id <= 66; id++) {
      models++;
      if (fights(creatureModel(id))) bad.push(`creature ${id}`);
    }
    for (let id = 1; id <= 100; id++) {
      const model = lootModel({ id, arg: 1 });
      if (!model) continue;
      models++;
      if (fights(model)) bad.push(`item ${id}`);
    }
    return { models, bad };
  });
  expect(result.models).toBeGreaterThan(120);
  expect(result.bad).toEqual([]);
});

test("no building or dungeon object has surfaces that fight each other", async ({ page }) => {
  await start(page);
  const result = await page.evaluate(async () => {
    const { itemModel } = await import("/src/models.js");
    const V = window.__ularnWorld.camera.position.constructor;
    newcavelevel(3);
    for (let x = 0; x < MAXX; x++)
      for (let y = 0; y < MAXY; y++) {
        setMonster(x, y, null);
        setItem(x, y, createObject(x === 0 || y === 0 || x === MAXX - 1 || y === MAXY - 1 ? OWALL : OEMPTY));
        setKnow(x, y, KNOWALL);
      }
    let x = 2, y = 2;
    for (let id = 1; id <= 110 && y < MAXY - 2; id++) {
      try {
        setItem(x, y, createObject(id, 1));
      } catch {}
      x += 2;
      if (x > MAXX - 3) {
        x = 2;
        y += 2;
      }
    }
    paint();
    const bad = [];
    let models = 0;
    for (const t of window.ularn.snapshot().tiles) {
      if (!t.id || t.wall) continue;
      const root = itemModel(t);
      if (!root) continue;
      models++;
      let fights = false;
      // Plane buckets depend on where a model stands, so check a few placements.
      for (const [px, py, pz] of [[0, 0, 0], [13.37, 0.21, 7.71], [-5.13, 0.47, 21.9]]) {
      if (fights) break;
      root.position.set(px, py, pz);
      root.updateMatrixWorld(true);
      const tris = [];
      root.traverse((o) => {
        if (!o.isMesh || !o.geometry?.attributes?.position) return;
        const p = o.geometry.attributes.position, idx = o.geometry.index, n = (idx ? idx.count : p.count) / 3;
        for (let k = 0; k < n; k++)
          tris.push({
            pts: [0, 1, 2].map((c) => new V().fromBufferAttribute(p, idx ? idx.getX(k * 3 + c) : k * 3 + c).applyMatrix4(o.matrixWorld).toArray()),
            id: o.uuid,
            material: o.material,
            double: o.material?.side === 2,
          });
      });
      const buckets = new Map();
      for (const q of tris) {
        const [a, b, c] = q.pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const len = Math.hypot(...nn);
        if (len < 1e-7) continue;
        nn = nn.map((v) => v / len);
        q.n = nn;
        const big = nn.reduce((best, v, i) => (Math.abs(v) > Math.abs(nn[best]) ? i : best), 0);
        const cn = nn.map((v) => v * (nn[big] < 0 ? -1 : 1));
        q.big = big;
        const key = `${cn.map((v) => Math.round(v * 200)).join(",")}|${Math.round((cn[0] * a[0] + cn[1] * a[1] + cn[2] * a[2]) * 400)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(q);
      }
      for (const list of buckets.values())
        for (let i = 0; i < list.length && !fights; i++)
          for (let j = i + 1; j < list.length && !fights; j++) {
            const a = list[i], b = list[j];
            if (a.id === b.id) continue;
            // One untextured material shades identically on both: no visible fight.
            if (a.material === b.material && !a.material?.map) continue;
            if (a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] < 0.99 && !a.double && !b.double) continue;
            let o = 1;
            for (const k of [0, 1, 2].filter((k) => k !== a.big)) {
              const lo = Math.max(Math.min(...a.pts.map((p) => p[k])), Math.min(...b.pts.map((p) => p[k])));
              const hi = Math.min(Math.max(...a.pts.map((p) => p[k])), Math.max(...b.pts.map((p) => p[k])));
              o *= Math.max(0, hi - lo);
            }
            if (o > 0.0001) fights = true;
          }
      }
      if (fights) bad.push(`${t.id} ${t.name}`);
    }
    return { models, bad };
  });
  expect(result.models).toBeGreaterThan(80);
  expect(result.bad).toEqual([]);
});
