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
const music = (page) => page.evaluate(() => window.ularnMusic.status());

test("every area renders its own clean, audible music", async ({ page }) => {
  const stats = await page.evaluate(async () => {
    const { renderMusic } = await import("/src/music.js");
    const scenes = {
      town: { level: 0 },
      cave: { level: 2 },
      deep: { level: 13 },
      volcano: { level: 18 },
      lament: { over: true },
    };
    const out = {};
    const first = {};
    for (const [name, scene] of Object.entries(scenes)) {
      const buffer = await renderMusic({ ...scene, seconds: 8, sampleRate: 22050, seed: 3 });
      const data = buffer.getChannelData(0);
      let peak = 0, sum = 0, bad = 0;
      for (const v of data) {
        if (!Number.isFinite(v)) bad++;
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
      }
      out[name] = { rms: 20 * Math.log10(Math.sqrt(sum / data.length)), peak, bad };
      first[name] = data.slice(22050 * 4, 22050 * 8);
    }
    const again = await renderMusic({ level: 0, seconds: 8, sampleRate: 22050, seed: 3 });
    let same = true;
    const repeat = again.getChannelData(0).slice(22050 * 4, 22050 * 8);
    for (let i = 0; i < repeat.length; i += 97) if (Math.abs(repeat[i] - first.town[i]) > 1e-4) same = false;
    let townVsCave = 0;
    for (let i = 0; i < repeat.length; i += 7) townVsCave += Math.abs(first.town[i] - first.cave[i]);
    return { out, same, differs: townVsCave > 1 };
  });
  for (const [name, s] of Object.entries(stats.out)) {
    expect(s.bad, `${name} has non-finite samples`).toBe(0);
    expect(s.peak, `${name} clips`).toBeLessThan(0.9);
    expect(s.rms, `${name} is silent`).toBeGreaterThan(-45);
  }
  expect(stats.same).toBe(true);
  expect(stats.differs).toBe(true);
});

test("music on starts the soundtrack and it follows the expedition", async ({ page }) => {
  await start(page);
  expect((await music(page)).enabled).toBe(false);
  await page.locator("#music").click();
  await expect(page.locator("#music")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await music(page)).context).toBe("running");
  expect(await music(page)).toMatchObject({ enabled: true, area: "town", interior: false });
  await expect.poll(async () => (await music(page)).voices).toBeGreaterThan(0);

  // A shop ducks the music; leaving restores it.
  await page.evaluate(() => {
    moveNear(OBANK, true);
    paint();
  });
  await page.keyboard.press("e");
  await expect(page.locator("#engine-modal")).toBeVisible();
  expect(await music(page)).toMatchObject({ area: "town", interior: true });
  await page.getByRole("button", { name: "Close game panel" }).click();
  expect((await music(page)).interior).toBe(false);

  // Caves: the piece changes and knows the depth; a creature close by raises the tension.
  await page.evaluate(() => {
    newcavelevel(6);
    for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) setMonster(x, y, null);
    paint();
  });
  expect(await music(page)).toMatchObject({ area: "cave", depth: 6, danger: 0 });
  await page.evaluate(() => {
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1]]) {
      const x = player.x + dx, y = player.y + dy;
      if (x > 0 && y > 0 && x < MAXX - 1 && y < MAXY - 1 && !itemAt(x, y).matches(OWALL)) {
        setItem(x, y, createObject(OEMPTY));
        setMonster(x, y, ORC);
        setKnow(x, y, KNOWALL);
        break;
      }
    }
    paint();
  });
  expect((await music(page)).danger).toBeGreaterThan(0.5);

  await page.evaluate(() => {
    newcavelevel(17);
    for (let x = 0; x < MAXX; x++) for (let y = 0; y < MAXY; y++) setMonster(x, y, null);
    paint();
  });
  expect(await music(page)).toMatchObject({ area: "volcano", depth: 2, danger: 0 });

  await page.evaluate(() => died(GNOME, true));
  await expect.poll(async () => (await music(page)).area).toBe("lament");

  // Music off stops the music.
  await page.locator("#music").click();
  expect((await music(page)).enabled).toBe(false);
});

test("sound effects and music switch independently", async ({ page }) => {
  await start(page);
  await page.locator("#sound").click();
  expect((await music(page)).enabled).toBe(false);
  await page.locator("#music").click();
  await expect.poll(async () => (await music(page)).context).toBe("running");
  // Effects off: the music keeps playing.
  await page.locator("#sound").click();
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(600);
  expect(await music(page)).toMatchObject({ enabled: true, context: "running" });
  // Both off: the audio clock stops.
  await page.locator("#music").click();
  await expect.poll(async () => (await music(page)).context).toBe("suspended");
});

test("the music choice and volume are remembered", async ({ page }) => {
  await start(page);
  await page.locator("#music").click();
  await page.locator("#pause").click();
  await page.locator("#music-volume").fill("35");
  expect((await music(page)).volume).toBeCloseTo(0.35, 2);
  await page.locator("#resume-game").click();
  await page.reload();
  await expect(page.locator("#loading")).toBeHidden({ timeout: 15000 });
  await expect(page.locator("#music")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false");
  // Browsers only allow audio after a gesture: music waits for the first click.
  expect((await music(page)).enabled).toBe(false);
  expect((await music(page)).volume).toBeCloseTo(0.35, 2);
  await page.locator("#continue").click();
  await expect.poll(async () => (await music(page)).enabled).toBe(true);
  await expect.poll(async () => (await music(page)).area).toBe("town");
});
