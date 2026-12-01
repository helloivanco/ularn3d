/*
 * What the playtester behind 1.3.19 asked of the caves: see what is there.
 * Walls lower in front of known creatures and objects, not only the hero, and
 * Balanced stands still when nothing moves.
 */
import { test, expect } from "@playwright/test";

const faults = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  faults.set(page, errors);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(() => localStorage.setItem("ularn3d.quality", "balanced"));
  await page.goto("/play/");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 30000 });
  await page.locator("#begin").click();
  await expect(page.locator("#hud")).toHaveJSProperty("hidden", false);
});
test.afterEach(async ({ page }) => expect(faults.get(page)).toEqual([]));

test("walls lower in front of known creatures and items, not only the hero", async ({ page }) => {
  await page.evaluate(() => {
    newcavelevel(1);
    player.x = 10;
    player.y = 13;
    player.HOLDMONST = 1000;
    for (let x = 1; x < MAXX - 1; x++)
      for (let y = 1; y < MAXY - 1; y++) {
        setMonster(x, y, null);
        setItem(x, y, x > 2 && x < 20 && y > 3 && y < 16 && y !== 9 ? OEMPTY : OWALL);
        setKnow(x, y, KNOWALL);
      }
    // A wall row across the room at y = 9; behind it (north, away from the
    // camera) a gnome at x 12 and a potion at x 6; nothing behind x 16.
    setMonster(12, 8, createMonster(GNOME));
    setItem(6, 8, createObject(OPOTION, 1));
    setMazeMode(true);
    paint();
  });
  const heightAt = (x, y) =>
    page.evaluate(([x, y]) => {
      const world = window.__ularnWorld;
      const i = world.wallCells.findIndex((t) => t.x === x && t.y === y);
      return world.wallHeightAt[i];
    }, [x, y]);
  await expect.poll(() => heightAt(12, 9)).toBeLessThan(0.5);
  expect(await heightAt(6, 9)).toBeLessThan(0.5);
  expect(await heightAt(16, 9)).toBeGreaterThan(1);
  // When the gnome leaves, its wall stands full again.
  await page.evaluate(() => {
    setMonster(12, 8, null);
    paint();
  });
  await expect.poll(() => heightAt(12, 9)).toBeGreaterThan(1);
});
