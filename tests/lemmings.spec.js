import { test, expect } from "@playwright/test";

// Lemmings keep their classic role (harmless, breeding pests) but are as easy
// to hit as a kobold and never number more than three on a floor.

const faults = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  faults.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("ularn3d.quality", "balanced"));
  await page.goto("/play/");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 15000 });
  await page.locator("#begin").click();
  await expect(page.locator("#hud")).toHaveJSProperty("hidden", false);
});
test.afterEach(async ({ page }) => expect(faults.get(page)).toEqual([]));

const lemmings = () =>
  "(() => { let n = 0; for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) if (monsterAt(x, y)?.arg === LEMMING) n++; return n; })()";

test("a level-1 adventurer hits a lemming about as often as a kobold, saved lemmings included", async ({ page }) => {
  const rates = await page.evaluate(() => {
    newcavelevel(2);
    const clear = () => {
      for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) setMonster(x, y, null);
    };
    const tx = player.x + 1, ty = player.y;
    const rate = (kind, savedArmor) => {
      clear();
      let hits = 0;
      const realHitm = window.hitm;
      window.hitm = () => { hits++; return 0; };
      try {
        for (let i = 0; i < 600; i++) {
          const monster = createMonster(kind);
          if (savedArmor !== undefined) monster.armorclass = savedArmor;
          setMonster(tx, ty, monster);
          hitmonster(tx, ty);
        }
      } finally {
        window.hitm = realHitm;
      }
      return hits / 600;
    };
    return {
      level: player.LEVEL,
      lemming: rate(LEMMING),
      savedLemming: rate(LEMMING, 0), // a lemming restored from a 1.3.19 save
      kobold: rate(KOBOLD),
    };
  });
  expect(rates.level).toBe(1);
  expect(rates.lemming).toBeGreaterThan(0.65);
  expect(rates.savedLemming).toBeGreaterThan(0.65);
  expect(Math.abs(rates.lemming - rates.kobold)).toBeLessThan(0.1);
});

test("a floor never holds more than three lemmings, however they breed", async ({ page }) => {
  const result = await page.evaluate((countSource) => {
    const count = () => (0, eval)(countSource);
    newcavelevel(2);
    for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) setMonster(x, y, null);
    // Stand the hero on a tile with open floor all around.
    const open = (x, y) => itemAt(x, y).matches(OEMPTY);
    outer: for (let y = 2; y < MAXY - 2; y++)
      for (let x = 2; x < MAXX - 2; x++) {
        let clear = true;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) clear = clear && open(x + dx, y + dy);
        if (clear) { positionplayer(x, y, true); break outer; }
      }
    // Three lemmings around the hero, all awake.
    const ring = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]
      .map(([dx, dy]) => [player.x + dx, player.y + dy])
      .filter(([x, y]) => !itemAt(x, y).matches(OWALL));
    for (const [x, y] of ring.slice(0, 3)) {
      setMonster(x, y, LEMMING);
      monsterAt(x, y).awake = true;
    }
    const start = count();
    let most = start;
    // New-monster draws at the cap never pick a lemming.
    let drawnAtCap = 0;
    for (let i = 0; i < 500; i++) if (makemonst(1) === LEMMING) drawnAtCap++;
    // Swing at them and wait among them; breeding must stop at the cap.
    for (let turn = 0; turn < 300; turn++) {
      player.HP = player.HPMAX = 999;
      const target = ring.find(([x, y]) => monsterAt(x, y)?.arg === LEMMING);
      if (target && turn % 2 === 0) hitmonster(target[0], target[1]);
      else ularn.key(".");
      most = Math.max(most, count());
    }
    // Below the cap, lemmings still turn up among new monsters.
    for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) setMonster(x, y, null);
    let drawnBelowCap = 0;
    for (let i = 0; i < 500; i++) if (makemonst(1) === LEMMING) drawnBelowCap++;
    return { start, most, drawnAtCap, drawnBelowCap };
  }, lemmings());
  expect(result.start).toBe(3);
  expect(result.most).toBeLessThanOrEqual(3);
  expect(result.drawnAtCap).toBe(0);
  expect(result.drawnBelowCap).toBeGreaterThan(0);
});

test("freshly made floors start with at most three lemmings", async ({ page }) => {
  const most = await page.evaluate((countSource) => {
    const count = () => (0, eval)(countSource);
    let most = 0;
    for (let round = 0; round < 6; round++)
      for (let depth = 1; depth <= 4; depth++) {
        LEVELS[depth] = null;
        newcavelevel(depth);
        most = Math.max(most, count());
      }
    return most;
  }, lemmings());
  expect(most).toBeLessThanOrEqual(3);
});
