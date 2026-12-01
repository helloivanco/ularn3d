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

const where = (page) => page.evaluate(() => [player.x, player.y]);

async function mapClick(page, x, y) {
  const b = await page.locator("#minimap").boundingBox();
  const view = await page.locator("#minimap").evaluate((el) => ({
    x0: +el.dataset.x0,
    y0: +el.dataset.y0,
    cols: +el.dataset.cols,
    rows: +el.dataset.rows,
  }));
  await page.mouse.click(
    b.x + ((x - view.x0 + 0.5) / view.cols) * b.width,
    b.y + ((y - view.y0 + 0.5) / view.rows) * b.height,
  );
}

/*
 * A cleared, fully known floor 1 with the hero at (10, 8). `walls` lists wall
 * tiles; `monsters` lists [x, y] for gnomes. `still` holds every creature in
 * place so only the hero's own walking changes distances.
 */
async function arena(page, { walls = [], monsters = [], still = true }) {
  await page.evaluate(
    ({ walls, monsters, still }) => {
      newcavelevel(1);
      player.x = 10;
      player.y = 8;
      player.HP = player.HPMAX = 500;
      player.HOLDMONST = still ? 1000 : 0;
      for (let x = 2; x < 40; x++)
        for (let y = 2; y < 16; y++) {
          setItem(x, y, OEMPTY);
          setMonster(x, y, null);
          setKnow(x, y, KNOWALL);
        }
      for (const [x, y] of walls) setItem(x, y, createObject(OWALL));
      for (const [x, y] of monsters) setMonster(x, y, createMonster(GNOME));
      setMazeMode(true);
      paint();
    },
    { walls, monsters, still },
  );
}

test("a creature on the far side of a wall does not stop travel", async ({ page }) => {
  // A long wall along y = 10 between the hero's hall and the gnome below it:
  // three tiles away as the crow flies, a long walk around.
  const walls = [];
  for (let x = 2; x < 38; x++) walls.push([x, 10]);
  await arena(page, { walls, monsters: [[13, 12]] });
  await mapClick(page, 17, 8);
  await expect.poll(() => where(page)).toEqual([17, 8]);
  await expect(page.locator("#toast")).not.toContainText("Travel stopped");
});

test("a creature already near when travel begins never leaves the hero stuck", async ({
  page,
}) => {
  await arena(page, { monsters: [[12, 11]] });
  await mapClick(page, 18, 8);
  await expect.poll(() => where(page)).toEqual([18, 8]);
  await expect(page.locator("#toast")).not.toContainText("Travel stopped");
});

test("travel stops when a creature comes near", async ({ page }) => {
  // Nine steps away at the start; walking east brings it within six.
  await arena(page, { monsters: [[19, 8]] });
  await mapClick(page, 18, 5);
  await expect(page.locator("#toast")).toContainText("A gnome is near. Travel stopped.");
  const [x] = await where(page);
  expect(x).toBeLessThan(18);
  expect(x).toBeGreaterThan(10);
});

test("travel stops when a creature moves toward the hero", async ({ page }) => {
  await arena(page, { monsters: [[14, 8]], still: false });
  await mapClick(page, 4, 8);
  await expect(page.locator("#toast")).toContainText(
    /A gnome (is coming toward you|is following you|is right beside you)\. Travel stopped\./,
  );
  const [x] = await where(page);
  expect(x).toBeGreaterThan(4);
});
