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
 * A black frame flashed on the killing blow in some browsers: a CSS filter
 * animated on the 3D canvas while the death panel opened over it with a
 * backdrop blur. Neither effect may touch the canvas any more.
 */
test("the killing blow never filters or blurs the 3D canvas", async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    // Sample the moment the hurt flash starts, whatever the frame rate.
    window.__pulses = [];
    const look = () => {
      const filters = [];
      for (let el = document.getElementById("world"); el; el = el.parentElement) {
        const f = getComputedStyle(el).filter;
        if (f && f !== "none") filters.push(`${el.tagName}#${el.id}: ${f}`);
      }
      const panel = getComputedStyle(document.getElementById("engine-modal"));
      return {
        over: GAMEOVER,
        flash: getComputedStyle(document.getElementById("hurt-flash")).animationName,
        filters,
        blur: panel.backdropFilter || panel.webkitBackdropFilter || "none",
      };
    };
    new MutationObserver(() => {
      if (document.body.classList.contains("damage")) window.__pulses.push(look());
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    window.__look = look;
    player.HP = 1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const x = player.x + dx, y = player.y + dy;
      if (!monsterAt(x, y) && !itemAt(x, y).matches(OWALL)) {
        setMonster(x, y, 50);
        monsterAt(x, y).awake = true;
        setKnow(x, y, KNOWALL);
        break;
      }
    }
    paint();
    for (let i = 0; i < 10 && !GAMEOVER; i++) {
      window.ularn.key(".");
      await new Promise((r) => setTimeout(r, 150));
    }
  });
  await expect.poll(() => page.evaluate(() => GAMEOVER)).toBe(true);
  await expect(page.locator("#engine-modal")).toBeVisible();
  // The blow still reads (the warm vignette pulses on the killing blow)...
  await expect.poll(() => page.evaluate(() => window.__pulses.some((p) => p.over))).toBe(true);
  const pulses = await page.evaluate(() => window.__pulses);
  for (const p of pulses) expect(p.flash).toBe("hurt");
  // ...while nothing ever filters the 3D canvas, and the death panel doesn't blur it.
  expect(pulses.flatMap((p) => p.filters)).toEqual([]);
  const after = await page.evaluate(() => window.__look());
  expect({ filters: after.filters, blur: after.blur }).toEqual({ filters: [], blur: "none" });
});

test("after death the action tray sits inside the panel, clear of its text", async ({ page }) => {
  await start(page);
  await page.evaluate(() => died(GNOME, true));
  await expect(page.locator("#engine-modal")).toBeVisible();
  const layout = await page.evaluate(() => {
    const tray = document.getElementById("interaction");
    const text = document.getElementById("LARN").getBoundingClientRect();
    const box = tray.getBoundingClientRect();
    const overlaps = !tray.hidden && box.left < text.right && box.right > text.left && box.top < text.bottom && box.bottom > text.top;
    return { inPanel: !!tray.closest(".terminal-card"), inModal: tray.classList.contains("in-modal"), overlaps };
  });
  expect(layout).toEqual({ inPanel: true, inModal: true, overlaps: false });
});

test("before its stylesheet arrives the page paints the game's colours", async ({ page }) => {
  // Hold the stylesheet back and look at what the page paints meanwhile.
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route(/\/src\/style\.css/, async (route) => {
    await held;
    await route.continue();
  });
  // The game's module waits on the held stylesheet, so don't wait for load.
  await page.goto("/play/", { waitUntil: "commit" });
  await page.waitForSelector("a", { state: "attached" });
  const early = await page.evaluate(() => ({
    background: getComputedStyle(document.documentElement).backgroundColor,
    link: getComputedStyle(document.querySelector("a")).color,
  }));
  release();
  expect(early.background).toBe("rgb(11, 22, 27)");
  expect(early.link).toBe("rgb(217, 192, 138)");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 15000 });
});

test("a death shows how the expedition ended, not the classic text screen", async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    newcavelevel(3);
    paint();
    player.HP = 1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const x = player.x + dx, y = player.y + dy;
      if (!monsterAt(x, y) && !itemAt(x, y).matches(OWALL)) {
        setMonster(x, y, HOBGOBLIN);
        monsterAt(x, y).awake = true;
        setKnow(x, y, KNOWALL);
        break;
      }
    }
    paint();
    for (let i = 0; i < 30 && !GAMEOVER; i++) {
      window.ularn.key(".");
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await expect.poll(() => page.evaluate(() => GAMEOVER)).toBe(true);
  const summary = page.locator("#death-summary");
  await expect(summary).toBeVisible();
  await expect(page.locator("#death-heading")).toHaveText("You have fallen.");
  await expect(page.locator("#death-cause")).toHaveText("Test Hero was killed by a hobgoblin on floor 3 of the caves.");
  await expect(page.locator("#death-stats")).toContainText("Adventurer");
  await expect(page.locator("#death-log")).toContainText("You have been slain");
  // The classic 80×24 text view and its do-nothing buttons stay out of sight.
  await expect(page.locator(".terminal-scroll")).toBeHidden();
  await expect(page.locator("#enter-key")).toBeHidden();
  await expect(page.locator("#next-page")).toBeHidden();
  await expect(page.locator("#interaction")).toBeHidden();
  await expect(page.locator("#new-after-death")).toBeVisible();
  // Enter (or the button) moves on to the scoreboard.
  await page.locator("#view-scores").click();
  await expect(page.locator("#LARN")).toContainText("Ularn Scoreboard");
  await expect(summary).toBeHidden();
  await expect(page.locator("#view-scores")).toBeHidden();
});

test("leaving for a new expedition fades out instead of blinking", async ({ page }) => {
  await start(page);
  await page.evaluate(() => died(GNOME, true));
  await expect(page.locator("#engine-modal")).toBeVisible();
  await page.keyboard.press("Escape");
  // The loading screen comes up over the game before the page reloads...
  const veil = await page.evaluate(() => {
    const el = document.getElementById("loading");
    return { shown: !el.hidden, veil: el.classList.contains("veil"), text: el.textContent };
  });
  expect(veil).toEqual({ shown: true, veil: true, text: "Preparing the caves…" });
  // ...and the title fades in once the new page is ready.
  await expect(page.locator("#loading")).toBeHidden({ timeout: 30000 });
  await expect(page.locator("#welcome")).toBeVisible();
});
