import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.__zeroRushV3?.ready)).toBe(true);
  await page.getByRole("button", { name: /Play Rush/i }).click();
  await expect(page.locator('[data-screen="game"]')).toBeVisible();
  (page as typeof page & { __errors?: string[] }).__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as typeof page & { __errors?: string[] }).__errors ?? []).toEqual([]);
});

test("real card taps find Easy Dusk and expose the causal state", async ({ page }) => {
  const duskOrder = await page.evaluate(() => window.__zeroRushV3.analysis.duskOrder);
  for (const id of duskOrder) {
    await page.locator(`[data-card-select="${id}"]`).click({ force: true });
  }

  await expect.poll(() => page.evaluate(() => window.__zeroRushV3.state.phase), { timeout: 20_000 }).toBe("resolved");
  const state = await page.evaluate(() => window.__zeroRushV3.state);
  expect(state.result).toBe(0);
  expect(state.foundDusk).toBe(true);
  expect(state.orderedIds).toEqual(duskOrder);
  await expect(page.locator(".target--dusk .target__best")).toContainText("Horizon found");
});

test("tap removal, keyboard undo, and arrow reorder remain deterministic", async ({ page }) => {
  const ids = await page.evaluate(() => window.__zeroRushV3.cards.map((card) => card.id));
  await page.locator(`[data-card-select="${ids[0]}"]`).click({ force: true });
  await page.locator(`[data-card-select="${ids[1]}"]`).click({ force: true });
  await page.locator(`[data-card-select="${ids[2]}"]`).click({ force: true });
  await page.locator(`[data-card-select="${ids[1]}"]`).focus();
  await page.keyboard.press("ArrowLeft");
  expect(await page.evaluate(() => window.__zeroRushV3.state.orderedIds)).toEqual([ids[1], ids[0], ids[2]]);
  await page.keyboard.press("Backspace");
  expect(await page.evaluate(() => window.__zeroRushV3.state.orderedIds)).toEqual([ids[0], ids[1], ids[2]]);
  await page.locator(`[data-card-select="${ids[1]}"]`).click({ force: true });
  expect(await page.evaluate(() => window.__zeroRushV3.state.orderedIds)).toEqual([ids[0], ids[2]]);
});

test("Medium and Hard preserve exact target visibility and card counts", async ({ page }) => {
  await page.evaluate(() => window.__zeroRushV3.setDifficulty("medium"));
  await expect(page.locator(".mirror-card")).toHaveCount(6);
  await expect(page.locator(".target--dusk .target__value")).toHaveText("0");
  await expect(page.locator(".target--dawn .target__value")).toHaveText("?");

  await page.evaluate(() => window.__zeroRushV3.setDifficulty("hard"));
  await expect(page.locator(".mirror-card")).toHaveCount(8);
  await expect(page.locator(".target--dusk .target__value")).toHaveText("?");
  await expect(page.locator(".target--dawn .target__value")).toHaveText("?");
  expect(await page.evaluate(() => window.__zeroRushV3.analysis)).toMatchObject({ dusk: 5, dawn: 135 });
});

test("layout has no horizontal overflow at the active viewport", async ({ page }) => {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    cardTargets: [...document.querySelectorAll<HTMLElement>(".mirror-card")].map((card) => {
      const bounds = card.getBoundingClientRect();
      return { width: bounds.width, height: bounds.height };
    }),
  }));
  expect(metrics.page).toBeLessThanOrEqual(metrics.viewport + 1);
  for (const target of metrics.cardTargets) {
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
  }
});

test("Hard movement controls occupy a reserved lane beside route cards", async ({ page }) => {
  await page.evaluate(() => window.__zeroRushV3.setDifficulty("hard"));
  const ids = await page.evaluate(() => window.__zeroRushV3.cards.slice(0, 6).map((card) => card.id));
  for (const id of ids) await page.locator(`[data-card-select="${id}"]`).click({ force: true });

  const layout = await page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>(".move-dock")!.getBoundingClientRect();
    const cards = [...document.querySelectorAll<HTMLElement>(".mirror-card")].map((card) => card.getBoundingClientRect());
    const overlaps = cards.some((card) =>
      dock.left < card.right && dock.right > card.left && dock.top < card.bottom && dock.bottom > card.top,
    );
    return { overlaps, gap: Math.min(...cards.map((card) => Math.abs(card.left - dock.right))) };
  });

  expect(layout.overlaps).toBe(false);
  expect(layout.gap).toBeGreaterThanOrEqual(5);
});
