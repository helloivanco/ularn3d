import { test, expect } from "@playwright/test";

const faults = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  faults.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("ularn3d.quality", "balanced"));
  await page.goto("/play/");
  await expect(page.locator("#loading")).toBeHidden();
  await page.locator("#begin").click();
  await expect(page.locator("#hud")).toHaveJSProperty("hidden", false);
});
test.afterEach(async ({ page }) => expect(faults.get(page)).toEqual([]));

async function room(page) {
  await page.evaluate(() => {
    newcavelevel(1);
    player.x = 10;
    player.y = 8;
    player.HP = player.HPMAX = 200;
    for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) {
      setMonster(x, y, null);
      setItem(x, y, OWALL);
      setKnow(x, y, KNOWNOT);
    }
    for (let x = 5; x < 17; x++) for (let y = 4; y < 13; y++) {
      setItem(x, y, OEMPTY);
      setKnow(x, y, KNOWALL);
    }
    paint();
  });
}

test("overhead view, sculpted species and facing survive monster movement", async ({ page }) => {
  await room(page);
  await page.evaluate(() => {
    setMonster(12, 8, createMonster(GNOME));
    setMonster(14, 8, createMonster(JACKAL));
    setMonster(11, 9, createMonster(LEMMING));
    setItem(7, 6, OSTAIRSUP);
    setItem(8, 6, OSTAIRSDOWN);
    setItem(7, 10, OFOUNTAIN);
    setItem(8, 10, ODEADFOUNTAIN);
    paint();
  });
  await expect.poll(() => page.evaluate(() => ularnGraphics.creatures().length)).toBe(3);
  const before = await page.evaluate(() => ({ creatures: ularnGraphics.creatures(), metrics: ularnGraphics.metrics() }));
  expect(before.metrics.cameraElevation).toBeGreaterThan(55);
  // Every species is a sculpted 3D model, not a sprite card.
  for (const species of [1, 2, 4]) expect(before.creatures.find((m) => m.species === species).model).toBe("sculpted");
  const lemming = before.creatures.find((m) => m.species === 1);
  const facing = await page.evaluate(() => {
    mmove(11, 9, 10, 9); paint();
    const left = ularnGraphics.creatures().find((m) => m.species === 1);
    mmove(10, 9, 11, 9); paint();
    return { left, right: ularnGraphics.creatures().find((m) => m.species === 1) };
  });
  expect(facing.left.uid).toBe(lemming.uid);
  expect(facing.right.uid).toBe(lemming.uid);
  // The model turns to face its heading: west and east are opposite yaws.
  expect(facing.left.yaw).toBeCloseTo(-Math.PI / 2, 3);
  expect(facing.right.yaw).toBeCloseTo(Math.PI / 2, 3);
  const gnome = before.creatures.find((m) => m.species === 2);
  await page.evaluate(() => { mmove(12, 8, 11, 8); paint(); });
  await expect.poll(() => page.evaluate(() => ularnGraphics.creatures().find((m) => m.species === 2).facing.x)).toBe(-1);
  const after = await page.evaluate(() => ularnGraphics.creatures().find((m) => m.species === 2));
  expect(after.uid).toBe(gnome.uid);
  expect(after.tile).toEqual({ x: 11, y: 8 });
  await page.waitForTimeout(450);
  const landmarks = await page.evaluate(() => ularnGraphics.landmarks());
  expect(landmarks.find((t) => t.tile.x === 7 && t.tile.y === 6).stairDirection).toBe("up");
  expect(landmarks.find((t) => t.tile.x === 8 && t.tile.y === 6).stairDirection).toBe("down");
  expect(landmarks.find((t) => t.tile.x === 7 && t.tile.y === 10).waterVisible).toBe(true);
  expect(landmarks.find((t) => t.tile.x === 8 && t.tile.y === 10).waterVisible).toBe(false);
  await page.screenshot({ path: "test-results/world-feedback.png" });
  await page.evaluate(() => { setItem(7, 10, ODEADFOUNTAIN); paint(); });
  await expect.poll(() => page.evaluate(() => ularnGraphics.landmarks().find((t) => t.tile.x === 7 && t.tile.y === 10).waterVisible), { timeout: 6000 }).toBe(false);
  await page.screenshot({ path: "test-results/fountain-drained.png" });
});

test("notable artifacts each get their own sculpted model", async ({ page }) => {
  await room(page);
  const expected = await page.evaluate(() => {
    const placements = [
      [6, 6, OORB],
      [7, 6, OSWORDofSLASHING],
      [8, 6, OHAMMER],
      [9, 6, OAMULET],
      [10, 6, OORBOFDRAGON],
      [11, 6, OSPIRITSCARAB],
      [12, 6, OCUBEofUNDEAD],
      [13, 6, ONOTHEFT],
      [6, 8, OBRASSLAMP],
      [7, 8, OHANDofFEAR],
      [8, 8, OSPHTALISMAN],
      [9, 8, OWWAND],
      [10, 8, OPSTAFF],
      [11, 8, OSLAYER],
      [12, 8, OELVENCHAIN],
    ];
    for (const [x, y, item] of placements) setItem(x, y, item);
    paint();
    return placements.map(([x, y, item]) => ({ x, y, id: item.id }));
  });
  await expect.poll(() => page.evaluate(() => ularnGraphics.props().length)).toBe(15);
  const props = await page.evaluate(() => ularnGraphics.props());
  for (const prop of props) expect(prop.model).toBe("loot");
  // Fifteen artifacts, fifteen distinct looks.
  expect(new Set(props.map((p) => p.look)).size).toBe(15);
  for (const { id } of expected) expect(props.find((p) => p.id === id).look).toBe(String(id));
  const metrics = await page.evaluate(() => ularnGraphics.metrics());
  // Sculpted loot loads no item textures at all.
  expect(metrics.itemTextures).toBe(0);
  await page.locator("#rotate-left").click();
  await page.locator("#rotate-left").click();
  await expect.poll(() => page.evaluate(() => ularnGraphics.props().length)).toBe(15);
  await page.screenshot({ path: "test-results/item-art.png" });
});

test("weapons armor rings gems and consumables each get their own model", async ({ page }) => {
  await room(page);
  const result = await page.evaluate(() => {
    const placements = [
      [5, 5, OSWORD], [6, 5, O2SWORD], [7, 5, OSPEAR], [8, 5, ODAGGER],
      [9, 5, OBATTLEAXE], [10, 5, OLONGSWORD], [11, 5, OFLAIL], [12, 5, OLANCE],
      [13, 5, OVORPAL], [14, 5, OLEATHER], [15, 5, OCHAIN],
      [5, 6, OPLATE], [6, 6, OPLATEARMOR], [7, 6, OSSPLATE], [8, 6, OSTUDLEATHER],
      [9, 6, ORING], [10, 6, OSPLINT], [11, 6, OSHIELD],
      [5, 7, ORINGOFEXTRA], [6, 7, OREGENRING], [7, 7, OPROTRING], [8, 7, OENERGYRING],
      [9, 7, ODEXRING], [10, 7, OSTRRING], [11, 7, OCLEVERRING], [12, 7, ODAMRING],
      [13, 7, OBELT],
      [5, 8, ODIAMOND], [6, 8, ORUBY], [7, 8, OEMERALD], [8, 8, OSAPPHIRE],
      [9, 8, createObject(OGOLDPILE, 50)], [10, 8, OBOOK], [11, 8, OCOOKIE],
      [5, 9, createObject(OPOTION, 0)], [6, 9, createObject(OPOTION, 1)],
      [7, 9, createObject(OPOTION, 21)], [8, 9, createObject(OSCROLL, 0)],
      [9, 9, createObject(OSCROLL, 19)], [10, 9, createObject(OSCROLL, 21)],
    ];
    for (const [x, y, item] of placements) setItem(x, y, item);
    paint();
    return ularnGraphics.props().map((p) => ({ id: p.id, arg: p.arg, look: p.look, model: p.model }));
  });
  await expect.poll(() => page.evaluate(() => ularnGraphics.props().length)).toBe(40);
  for (const prop of result) expect(prop.model).toBe("loot");
  const byKey = Object.fromEntries(result.map((p) => [`${p.id}:${p.arg}`, p.look]));
  // Every non-consumable item type has its own look.
  const gear = result.filter((p) => p.id !== 41 && p.id !== 42);
  expect(new Set(gear.map((p) => p.look)).size).toBe(gear.length);
  // Undiscovered potions share one bottle; cure dianthroritis is known from the start.
  expect(byKey["42:0"]).toBe("42:unknown");
  expect(byKey["42:1"]).toBe("42:unknown");
  expect(byKey["42:21"]).toBe("42:21");
  // Undiscovered scrolls share one parchment until read or identified.
  expect(byKey["41:0"]).toBe("41:unknown");
  expect(byKey["41:19"]).toBe("41:unknown");
  expect(byKey["41:21"]).toBe("41:unknown");
  await page.screenshot({ path: "test-results/item-art-catalog.png" });
});

test("discovered potions switch from the shared bottle to their own color", async ({ page }) => {
  await room(page);
  const result = await page.evaluate(() => {
    const sleep = createObject(OPOTION, 0);
    const heal = createObject(OPOTION, 1);
    setItem(5, 9, sleep);
    setItem(6, 9, heal);
    paint();
    const before = ularnGraphics.props().map((p) => ({ id: p.id, arg: p.arg, look: p.look }));
    learnPotion(sleep);
    paint();
    const after = ularnGraphics.props().map((p) => ({ id: p.id, arg: p.arg, look: p.look }));
    return { before, after };
  });
  const before = Object.fromEntries(result.before.map((p) => [`${p.id}:${p.arg}`, p.look]));
  const after = Object.fromEntries(result.after.map((p) => [`${p.id}:${p.arg}`, p.look]));
  expect(before["42:0"]).toBe("42:unknown");
  expect(before["42:1"]).toBe("42:unknown");
  expect(after["42:0"]).toBe("42:0");
  expect(after["42:1"]).toBe("42:unknown");
});

test("discovered scrolls switch from the shared parchment to their own seal", async ({ page }) => {
  await room(page);
  const result = await page.evaluate(() => {
    const enchant = createObject(OSCROLL, 0);
    const identify = createObject(OSCROLL, 19);
    setItem(8, 9, enchant);
    setItem(9, 9, identify);
    paint();
    const before = ularnGraphics.props().map((p) => ({ id: p.id, arg: p.arg, look: p.look }));
    learnScroll(enchant);
    paint();
    const after = ularnGraphics.props().map((p) => ({ id: p.id, arg: p.arg, look: p.look }));
    return { before, after };
  });
  const before = Object.fromEntries(result.before.map((p) => [`${p.id}:${p.arg}`, p.look]));
  const after = Object.fromEntries(result.after.map((p) => [`${p.id}:${p.arg}`, p.look]));
  expect(before["41:0"]).toBe("41:unknown");
  expect(before["41:19"]).toBe("41:unknown");
  expect(after["41:0"]).toBe("41:0");
  expect(after["41:19"]).toBe("41:unknown");
});

test("sprite fallback still strips pale cards, and floor loot is sculpted with no card", async ({ page }) => {
  await room(page);
  const isolated = await page.evaluate(async () => {
    const { stripPaleSpriteBackground } = await import("/src/item-art.js");
    const data = { data: new Uint8ClampedArray(16), width: 2, height: 2 };
    for (let i = 0; i < 4; i++) {
      data.data[i * 4] = 224;
      data.data[i * 4 + 1] = 224;
      data.data[i * 4 + 2] = 224;
      data.data[i * 4 + 3] = i === 3 ? 255 : 180;
    }
    data.data[12] = 40;
    data.data[13] = 90;
    data.data[14] = 30;
    data.data[15] = 255;
    stripPaleSpriteBackground(data);
    return { pale: data.data[3], item: data.data[15], itemRed: data.data[12] };
  });
  expect(isolated.pale).toBe(0);
  expect(isolated.item).toBe(255);
  expect(isolated.itemRed).toBe(40);
  await page.evaluate(() => {
    setItem(8, 8, OCOOKIE);
    setItem(9, 8, createObject(OPOTION, 1));
    setItem(10, 8, OSWORD);
    paint();
  });
  await expect.poll(() => page.evaluate(() => ularnGraphics.props().length)).toBe(3);
  const props = await page.evaluate(() => ularnGraphics.props());
  for (const prop of props) {
    expect(prop.model).toBe("loot");
    expect(prop.triangles).toBeGreaterThan(40);
  }
  const cookie = props.find((p) => p.id === 83);
  expect(cookie.tile).toEqual({ x: 8, y: 8 });
});

test("zoom and walking request display-synced frames then return to idle", async ({ page }) => {
  await room(page);
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().idle), { timeout: 8000 }).toBe(true);
  const before = await page.evaluate(() => ularnGraphics.metrics().renderedFrames);
  await page.locator("#zoom-in").click();
  const zooming = await page.evaluate(() => ularnGraphics.metrics());
  expect(zooming.idle).toBe(false);
  expect(zooming.frameLimit).toBe(60);
  expect(zooming.triangles).toBeLessThan(18000);
  expect(zooming.lights).toBeLessThanOrEqual(6);
  // Image-based light shapes creatures and loot; cave floors stay unlit.
  expect(zooming.environment).toBe(true);
  expect(zooming.bloom).toBe(false);
  expect(zooming.composer).toBe(false);
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBeGreaterThan(before);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().frameLimit)).toBe(60);
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().idle), { timeout: 8000 }).toBe(true);
});

test("walking beside a long wall does not bite a missing chunk out of it", async ({ page }) => {
  await page.evaluate(() => {
    newcavelevel(1);
    player.x = 12;
    player.y = 8;
    player.HP = player.HPMAX = 200;
    for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) {
      setMonster(x, y, null);
      setItem(x, y, OEMPTY);
      setKnow(x, y, KNOWALL);
    }
    for (let x = 4; x <= 20; x++) setItem(x, 10, OWALL);
    paint();
  });
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const row = await page.evaluate(() => ularnGraphics.walls().filter((w) => w.y === 10));
  expect(row.length).toBe(17);
  expect(row.every((w) => w.height > 0.3)).toBe(true);
  expect(row.filter((w) => w.height < 0.5).length).toBeLessThanOrEqual(2);
});

test("town plaza walls stay full height while walking past them", async ({ page }) => {
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  const walls = await page.evaluate(() => ularnGraphics.walls());
  expect(walls.length).toBeGreaterThan(8);
  expect(walls.every((w) => w.height > 1)).toBe(true);
  const lit = await page.evaluate(() => ularnGraphics.metrics());
  expect(lit.bloom).toBe(false);
  expect(lit.composer).toBe(false);
  expect(lit.playerLight).toBe(false);
  expect(lit.ambient).toBeGreaterThanOrEqual(1.6);
});

test("balanced walking skips floor rebuilds and wall shadow casting", async ({ page }) => {
  const stats = await page.evaluate(() => {
    newcavelevel(1);
    player.x = 10;
    player.y = 8;
    player.HP = player.HPMAX = 200;
    for (let x = 0; x < MAXX; x++)
      for (let y = 0; y < MAXY; y++) {
        setMonster(x, y, null);
        setItem(x, y, x === 0 || y === 0 || x === MAXX - 1 || y === MAXY - 1 ? OWALL : OEMPTY);
        setKnow(x, y, KNOWALL);
      }
    paint();
    const before = ularnGraphics.metrics();
    ularn.key("l");
    ularn.key("l");
    ularn.key("h");
    const after = ularnGraphics.metrics();
    return {
      floorMaterial: after.floorMaterial,
      wallCastShadow: after.wallCastShadow,
      floorReceiveShadow: after.floorReceiveShadow,
      pixelRatio: after.pixelRatio,
      shadowBefore: before.shadowUpdates,
      shadowAfter: after.shadowUpdates,
      propGroups: after.propGroups,
      lights: after.lights,
      bloom: after.bloom,
      composer: after.composer,
      ambient: after.ambient,
      sun: after.sun,
      playerLight: after.playerLight,
      fogDensity: after.fogDensity,
      pointLights: after.pointLights,
      sunVisible: after.sunVisible,
    };
  });
  expect(stats.floorMaterial).toBe("MeshBasicMaterial");
  expect(stats.wallCastShadow).toBe(false);
  expect(stats.floorReceiveShadow).toBe(false);
  // Full resolution up to 1.5x; the governor may trim it on slow GPUs.
  expect(stats.pixelRatio).toBeLessThanOrEqual(1.5);
  expect(stats.shadowAfter).toBe(stats.shadowBefore);
  expect(stats.propGroups).toBe(0);
  expect(stats.lights).toBeLessThanOrEqual(2);
  expect(stats.bloom).toBe(false);
  expect(stats.composer).toBe(false);
  expect(stats.playerLight).toBe(false);
  expect(stats.ambient).toBeGreaterThanOrEqual(1.4);
  expect(stats.sun).toBe(0);
  expect(stats.fogDensity).toBe(0);
  expect(stats.pointLights).toBe(0);
  expect(stats.sunVisible).toBe(false);
});

test("a revealed dungeon floor does not keep a scene node per empty tile", async ({ page }) => {
  const stats = await page.evaluate(() => {
    newcavelevel(1);
    player.x = 10;
    player.y = 8;
    player.HP = player.HPMAX = 200;
    for (let x = 0; x < MAXX; x++)
      for (let y = 0; y < MAXY; y++) {
        setMonster(x, y, null);
        setItem(x, y, x === 0 || y === 0 || x === MAXX - 1 || y === MAXY - 1 ? OWALL : OEMPTY);
        setKnow(x, y, KNOWALL);
      }
    paint();
    const snap = ularn.snapshot();
    const metrics = ularnGraphics.metrics();
    ularn.key("l");
    ularn.key("l");
    const walked = ularnGraphics.metrics();
    return {
      tiles: snap.tiles.length,
      walls: ularnGraphics.walls().length,
      cut: ularnGraphics.walls().filter((w) => w.height < 0.5).length,
      propGroups: metrics.propGroups,
      floorInstances: metrics.floorInstances,
      wallInstances: metrics.wallInstances,
      lights: metrics.lights,
      walkedGroups: walked.propGroups,
      size: { width: MAXX, height: MAXY },
    };
  });
  expect(stats.tiles).toBe(stats.size.width * stats.size.height);
  expect(stats.propGroups).toBe(0);
  expect(stats.walkedGroups).toBe(0);
  expect(stats.floorInstances).toBeGreaterThan(100);
  expect(stats.wallInstances).toBe(stats.walls);
  expect(stats.cut).toBeLessThanOrEqual(2);
  expect(stats.lights).toBeLessThanOrEqual(5);
});

test("idle and hidden rendering stops and gameplay wakes it without accumulating resources", async ({ page }) => {
  await room(page);
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().idle), { timeout: 8000 }).toBe(true);
  const idle = await page.evaluate(() => ularnGraphics.metrics());
  await page.waitForTimeout(400);
  expect((await page.evaluate(() => ularnGraphics.metrics())).renderedFrames).toBe(idle.renderedFrames);
  await page.keyboard.press(".");
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBeGreaterThan(idle.renderedFrames);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hidden = await page.evaluate(() => ularnGraphics.metrics().renderedFrames);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBe(hidden);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBeGreaterThan(hidden);
  await page.evaluate(() => { setMonster(13, 8, createMonster(GNOME)); paint(); });
  await expect.poll(() => page.evaluate(() => ularnGraphics.creatures().length)).toBe(1);
  // On Balanced the scene stands still once the creature has arrived, as in
  // 1.3.19: no frames are drawn while nothing moves, even with a creature in view.
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().frameLimit), { timeout: 8000 }).toBe(0);
  const settled = await page.evaluate(() => ularnGraphics.metrics().renderedFrames);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBe(settled);
  // Cinematic lets creatures breathe between turns at a gentle 30 fps.
  await page.locator("#pause").click();
  await page.locator("#graphics-quality").selectOption("cinematic");
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().frameLimit), { timeout: 8000 }).toBe(30);
  const breathing = await page.evaluate(() => ularnGraphics.metrics().renderedFrames);
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBeGreaterThan(breathing);
  const before = await page.evaluate(() => ularnGraphics.metrics());
  await page.evaluate(() => {
    for (let i = 0; i < 80; i++) {
      const left = i % 2 === 0;
      mmove(left ? 13 : 12, 8, left ? 12 : 13, 8);
      paint();
    }
  });
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => ularnGraphics.metrics());
  expect(after.monsterActors).toBe(1);
  expect(after.monsterTextures).toBe(0);
  expect(after.geometries).toBeLessThanOrEqual(before.geometries + 1);
  expect(after.textures).toBeLessThanOrEqual(before.textures);
});

test("accepted casts display bounded effects; cancelled and unknown spells do not", async ({ page }) => {
  await room(page);
  await page.evaluate(() => {
    player.SPELLS = player.SPELLMAX = 100;
    player.INTELLIGENCE = 100;
    player.LEVEL = 30;
    learnSpell("pro");
    paint();
  });
  await page.keyboard.press("c");
  await page.keyboard.press("Escape");
  expect((await page.evaluate(() => ularnGraphics.metrics())).activeEffects).toBe(0);
  await page.keyboard.press("c");
  await page.keyboard.type("pro");
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().lastSpell)).toBe("pro");
  await page.evaluate(() => {
    for (const code of ["pro", "dex", "str", "chm", "inb", "can", "has", "pro", "dex"]) {
      learnSpell(code);
      cast(code);
    }
    paint();
  });
  const active = await page.evaluate(() => ularnGraphics.metrics());
  expect(active.activeEffects).toBeLessThanOrEqual(active.effectCapacity);
  expect(active.effectPoints).toBeLessThanOrEqual(active.effectCapacity * 96);
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().activeEffects), { timeout: 8000 }).toBe(0);
  await page.evaluate(() => { learnSpell("mle"); cast("mle"); });
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().lastSpell)).toBe("mle");
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().effectPoints)).toBeGreaterThan(0);

  // Fast reflections can deliver multiple segments between rendered frames.
  // The orb must start on the current edge, not cut diagonally across the corner.
  const THREE = await import("three");
  const { CombatEffects } = await import("../src/combat-effects.js");
  const effects = new CombatEffects(new THREE.Scene());
  const event = { kind: "spell", castId: 1, level: 1, from: { x: 0, y: 0 },
    spell: { id: 3, code: "lit", name: "lightning" } };
  effects.event({ ...event, phase: "cast", path: [{ x: 0, y: 0 }] }, false);
  effects.event({ ...event, phase: "projectile", path: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }, false);
  effects.event({ ...event, phase: "projectile", path: [{ x: 1, y: 0 }, { x: 1, y: 1 }] }, false);
  const slot = effects.slots.find((effect) => effect.active);
  expect(slot.segmentStart.toArray()).toEqual([1, 0.48, 0]);
  expect(slot.segmentEnd.toArray()).toEqual([1, 0.48, 1]);
  effects.dispose();
});

test("context recovery reuses cached creature models and full disposal clears the canvas", async ({ page }) => {
  test.setTimeout(90000);
  await room(page);
  const state = await page.evaluate(() => {
    setMonster(12, 8, createMonster(GNOME));
    paint();
    return ularn.snapshot();
  });
  // An isolated renderer lets the test exercise full World.dispose without
  // leaving the application's normal keyboard/update listeners using it.
  await page.route("**/graphics-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><html><body style="margin:0"><div id="fixture"></div></body></html>',
  }));
  await page.goto("/graphics-fixture");
  await page.evaluate(async (snapshot) => {
    const { World } = await import("/src/world.js");
    window.fixtureState = snapshot;
    window.fixtureWorld = new World(document.querySelector("#fixture"), () => {}, () => {});
    fixtureWorld.update(snapshot);
    const firstMesh = (group) => { let found = null; group.traverse((o) => { if (!found && o.isMesh && o.name !== "contact-shadow") found = o; }); return found; };
    window.firstMesh = firstMesh;
    window.cachedGeometry = firstMesh(fixtureWorld.monsters.values().next().value.mesh).geometry;
  }, state);
  await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBeGreaterThan(1);
  for (let cycle = 0; cycle < 2; cycle++) {
    await page.evaluate(() => {
      fixtureWorld.update({ ...fixtureState,
        tiles: fixtureState.tiles.map((tile) => ({ ...tile, monster: null })),
      });
      window.contextExtension = document.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context");
      contextExtension.loseContext();
    });
    await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().contextLost)).toBe(true);
    await page.evaluate(() => contextExtension.restoreContext());
    await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().contextLost), { timeout: 15000 }).toBe(false);
    const before = await page.evaluate(() => {
      fixtureWorld.update(fixtureState);
      return ularnGraphics.metrics().renderedFrames;
    });
    await expect.poll(() => page.evaluate(() => ularnGraphics.metrics().renderedFrames)).toBeGreaterThan(before);
    // The gnome returns on the very same cached geometry: nothing rebuilt or leaked.
    expect(await page.evaluate(() =>
      firstMesh(fixtureWorld.monsters.values().next().value.mesh).geometry === cachedGeometry)).toBe(true);
  }
  expect(await page.evaluate(() => {
    fixtureWorld.dispose();
    return { actors: fixtureWorld.monsters.size, canvases: document.querySelectorAll("canvas").length };
  })).toEqual({ actors: 0, canvases: 0 });
});

