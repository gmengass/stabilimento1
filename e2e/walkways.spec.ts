import { expect, test, type Page } from "@playwright/test";

import { ADMIN_STATE, ensureBeach } from "./helpers";

// ADR 0034. Works in a space of its own, removed at the end, so the umbrellas other specs book
// are never under a walkway. Selectors avoid translated text: another spec switches the language.

test.use({ storageState: ADMIN_STATE });

const ADD_AREA =
  'form:has(input[name="areaName"]):has(input[name="umbrellasPerLine"]):not(:has(input[name="venueName"]))';

async function addArea(page: Page): Promise<string> {
  await page.goto("/admin/beach");
  const form = page.locator(ADD_AREA);
  await form.locator('input[name="areaName"]').fill(`Passaggi ${Date.now() % 100_000}`);
  await form.locator('input[name="lines"]').fill("3");
  await form.locator('input[name="umbrellasPerLine"]').fill("6");
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/admin\/beach\?area=\d+/);
  return new URL(page.url()).searchParams.get("area")!;
}

async function removeArea(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/beach?area=${id}`);
  const form = page.locator('form:has(input[name="areaName"]):not(:has(input[name="lines"]))');
  await form.locator('button[type="button"]').click();
  await form.locator("button.bg-red-700").click();
  await page.waitForURL(/\/admin\/beach$/);
}

async function fillSpan(form: ReturnType<Page["locator"]>, span: [number, number, number]) {
  const [position, fromLine, toLine] = span.map(String);
  await form.locator('input[name="position"]').fill(position);
  await form.locator('input[name="fromLine"]').fill(fromLine);
  await form.locator('input[name="toLine"]').fill(toLine);
}

/** Submits a walkway form and waits for its result line. */
async function save(page: Page, form: ReturnType<Page["locator"]>, numbers: RegExp) {
  await form.locator('button[type="submit"]').click();
  await expect(page.getByTestId("walkways-form").getByRole("status")).toHaveText(numbers);
}

async function tiles(page: Page, id: string): Promise<string[]> {
  await page.goto(`/?area=${id}`);
  await expect(page.getByTestId("beach-map")).toBeVisible();
  return page
    .getByTestId("beach-map")
    .locator("ol button > span[aria-hidden]:first-child")
    .allTextContents();
}

test("an admin adds, moves and removes walkways, and the map shows them", async ({ page }) => {
  await ensureBeach(page);
  const id = await addArea(page);
  try {
    const walkways = page.getByTestId("walkways-form");
    await fillSpan(walkways.locator(":scope > form"), [3, 2, 3]);
    await save(page, walkways.locator(":scope > form"), /203, 303/);

    let numbers = await tiles(page, id);
    expect(numbers).toContain("103");
    expect(numbers).not.toContain("203");
    expect(numbers).not.toContain("303");
    expect(numbers).toContain("204");
    await expect(page.getByTestId("walkway")).toHaveCount(2);
    await expect(page.getByTestId("activity")).toContainText("203, 303");

    await page.goto(`/admin/beach?area=${id}`);
    const row = page.getByTestId("walkway-row").locator("form");
    await fillSpan(row, [5, 2, 3]);
    await save(page, row, /205, 305.*203, 303/);
    numbers = await tiles(page, id);
    expect(numbers).toContain("203");
    expect(numbers).not.toContain("205");

    await page.goto(`/admin/beach?area=${id}`);
    await fillSpan(walkways.locator(":scope > form"), [1, 3, 3]);
    await save(page, walkways.locator(":scope > form"), /301/);
    await expect(page.getByTestId("walkway-row")).toHaveCount(2);

    // Listed by position: the first row is the walkway at position 1.
    const first = page.getByTestId("walkway-row").first();
    await first.locator("button.border-red-700").click();
    await first.locator("button.bg-red-700").click();
    await expect(page.getByTestId("walkway-row")).toHaveCount(1);
    numbers = await tiles(page, id);
    expect(numbers).toContain("301");
    expect(numbers).not.toContain("305");
    await expect(page.getByTestId("walkway")).toHaveCount(2);
  } finally {
    await removeArea(page, id);
  }
});
