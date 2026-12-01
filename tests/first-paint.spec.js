import { test, expect } from "@playwright/test";

// Every animation frame of the game page, from the moment it has a body: is the
// page shown, has style.css applied, and is the loading screen up?
const recordFrames = () => {
  const frames = (window.__frames = []);
  const tick = () => {
    const body = document.body;
    if (body) {
      const page = getComputedStyle(body);
      const loading = document.getElementById("loading");
      const veil = loading && getComputedStyle(loading);
      frames.push({
        shown: page.visibility === "visible",
        styled: page.overflow === "hidden",
        loading: veil ? veil.visibility === "visible" && veil.position === "fixed" : null,
      });
    }
    if (frames.length < 5000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const errors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  await page.addInitScript(() => localStorage.setItem("ularn3d.quality", "balanced"));
  await page.addInitScript(recordFrames);
});
test.afterEach(async ({ page }) => expect(errors.get(page)).toEqual([]));

async function expectNoBarePage(page) {
  await expect(page.locator("#loading")).toBeHidden({ timeout: 30000 });
  await expect(page.locator("#welcome")).toBeVisible();
  const frames = await page.evaluate(() => window.__frames);
  expect(frames.length).toBeGreaterThan(0);
  // Before style.css applies, only the loading screen may show, never the raw page.
  const bare = frames.filter((frame) => frame.shown && !frame.styled);
  expect(bare, `${bare.length} of ${frames.length} frames showed the unstyled page`).toEqual([]);
  const early = frames.filter((frame) => !frame.styled);
  expect(early.every((frame) => frame.loading !== false)).toBe(true);
}

test("entering from the home page never paints the unstyled game page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Play in your browser/ }).click();
  await expect(page).toHaveURL(/\/play\/$/);
  await expectNoBarePage(page);
});

test("a new expedition after death never paints the unstyled game page", async ({ page }) => {
  await page.goto("/play/");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 15000 });
  await page.locator("#hero-name").fill("Test Hero");
  await page.locator("#begin").click();
  await expect(page.locator("#hud")).toHaveJSProperty("hidden", false);
  await page.evaluate(() => died(GNOME, true));
  await expect.poll(() => page.evaluate(() => window.ularn.snapshot().over)).toBe(true);
  await Promise.all([page.waitForEvent("framenavigated"), page.keyboard.press("Escape")]);
  await expectNoBarePage(page);
});
