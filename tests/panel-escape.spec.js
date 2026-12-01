import { test, expect } from "@playwright/test";
const errors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const list = [];
  errors.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") list.push(message.text());
  });
  await page.addInitScript(() =>
    localStorage.setItem("ularn3d.quality", "balanced"),
  );
  await page.goto("/play/");
  await expect(page.locator("#loading")).toBeHidden({ timeout: 15000 });
});
test.afterEach(async ({ page }) => expect(errors.get(page)).toEqual([]));
async function start(page) {
  await page.locator("#hero-name").fill("Test Hero");
  await page.locator("#begin").click();
  await expect(page.locator("#hud")).toHaveJSProperty("hidden", false);
}
const engineState = (page) =>
  page.evaluate(() => ({
    maze: mazeMode,
    prompt: blocking_callback ? blocking_callback.name : null,
  }));

test("the panel's Esc ✕ leaves a building from an amount prompt in one click", async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() => {
    player.GOLD = 500;
    moveNear(OBANK, true);
    paint();
  });
  await page.keyboard.press("e");
  await expect(page.locator("#engine-modal")).toBeVisible();
  await page.keyboard.press("d");
  await expect.poll(() => engineState(page)).toMatchObject({ prompt: "getNumberOrAsterisk" });
  // The tray's Esc backs out one step, to the bank counter.
  await page.getByRole("button", { name: "Cancel action" }).click();
  await expect.poll(() => engineState(page)).toEqual({ maze: false, prompt: "bank_parse" });
  await page.keyboard.press("d");
  await expect.poll(() => engineState(page)).toMatchObject({ prompt: "getNumberOrAsterisk" });
  // The panel's Esc ✕ closes the whole panel.
  await page.getByRole("button", { name: "Close game panel" }).click();
  await expect(page.locator("#engine-modal")).toBeHidden();
  expect(await engineState(page)).toEqual({ maze: true, prompt: null });
  expect(await page.evaluate(() => player.GOLD)).toBe(500);
});

test("Return to game closes the scoreboard and shops", async ({ page }) => {
  await start(page);
  for (const open of [
    () => page.keyboard.press("z"),
    async () => {
      await page.evaluate(() => {
        moveNear(ODNDSTORE, true);
        paint();
      });
      await page.keyboard.press("e");
    },
  ]) {
    await open();
    await expect(page.locator("#engine-modal")).toBeVisible();
    await expect(page.locator("#LARN")).not.toContainText("Global scoreboard");
    await page.getByRole("button", { name: "Return to game" }).click();
    await expect(page.locator("#engine-modal")).toBeHidden();
    expect(await engineState(page)).toEqual({ maze: true, prompt: null });
  }
});

test("Esc cancels a tax payment without the office reopening later", async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() => {
    player.GOLD = 500;
    moveNear(OLRS, true);
    paint();
  });
  await page.keyboard.press("e");
  await page.keyboard.press("p");
  await expect.poll(() => engineState(page)).toMatchObject({ prompt: "getNumberOrAsterisk" });
  await page.getByRole("button", { name: "Cancel action" }).click();
  await expect.poll(() => engineState(page)).toEqual({ maze: false, prompt: "parse_lrs" });
  expect(await page.evaluate(() => player.GOLD)).toBe(500);
  await expect(page.locator("#LARN")).not.toContainText("NaN");
  await page.getByRole("button", { name: "Close game panel" }).click();
  await expect(page.locator("#engine-modal")).toBeHidden();
  // Old builds reopened the office 0.7 s later; it must stay closed.
  await page.waitForTimeout(1000);
  await expect(page.locator("#engine-modal")).toBeHidden();
  expect(await engineState(page)).toEqual({ maze: true, prompt: null });
});

test("after death the Esc ✕ starts a new expedition", async ({ page }) => {
  await start(page);
  await page.evaluate(() => died(GNOME, true));
  await expect.poll(() => page.evaluate(() => window.ularn.snapshot().over)).toBe(true);
  await expect(page.locator("#return-to-game")).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(page.locator("#LARN")).toContainText("Ularn Scoreboard");
  await expect(page.locator("#LARN")).not.toContainText("Global scoreboard");
  await expect(page.locator("#LARN")).toContainText("escape to start a new expedition");
  await page.getByRole("button", { name: "Close game panel" }).click();
  await expect(page.locator("#loading")).toBeHidden({ timeout: 30000 });
  await expect(page.locator("#welcome")).toBeVisible();
});

test("after death the Escape key also starts a new expedition", async ({ page }) => {
  await start(page);
  await page.evaluate(() => died(GNOME, true));
  await expect.poll(() => page.evaluate(() => window.ularn.snapshot().over)).toBe(true);
  await page.keyboard.press("Escape");
  // The new page stays behind the loading screen until it is styled and ready.
  await expect(page.locator("#loading")).toBeHidden({ timeout: 30000 });
  await expect(page.locator("#welcome")).toBeVisible();
});
