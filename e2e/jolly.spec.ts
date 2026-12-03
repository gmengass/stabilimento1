import { expect, test, type Page } from "@playwright/test";

import { ADMIN_STATE, BOOKING_SUBMIT } from "./helpers";

// ADR 0036, 0037. Runs last: a jolly is never free on its day, so it would change other specs'
// counts. It clears the mark again before it books. Selectors avoid translated text.

test.use({ storageState: ADMIN_STATE });

const DAY = "2094-05-10";
const NEXT_DAY = "2094-05-11";

const tiles = (page: Page) => page.getByTestId("beach-map").locator("ol button");

async function freeUmbrellas(page: Page): Promise<number> {
  const shown = page.getByTestId("count-umbrellas").locator("span[aria-hidden='true']");
  return Number((await shown.innerText()).trim());
}

test("any user makes an umbrella a jolly: the form greys out, it isn't free, then it's booked", async ({
  page,
}) => {
  await page.goto(`/?date=${DAY}`);
  // The last umbrella without a name: free on this day, even on a used database.
  const lastFree = tiles(page)
    .filter({ hasNot: page.locator("span.truncate") })
    .last();
  const tile = page.locator(`[data-spot-id="${await lastFree.getAttribute("data-spot-id")}"]`);
  const panel = page.locator("aside");
  await tile.click();
  const jolly = panel.getByTestId("jolly-switch");
  // A run stopped half way can leave the mark on: start from a plain umbrella.
  if (await jolly.isChecked()) {
    await jolly.uncheck();
    await expect(panel.locator('input[name="customerName"]')).toBeEnabled();
    await page.reload();
    await tile.click();
  }
  await expect(jolly).not.toBeChecked();
  const free = await freeUmbrellas(page);

  await jolly.check();
  await expect(panel.locator('input[name="customerName"]')).toBeDisabled();
  await expect(tile.getByTestId("tile-kind")).toHaveAttribute("data-kind", "jolly");
  await expect.poll(() => freeUmbrellas(page)).toBe(free - 1);

  // A jolly is for the day shown only (ADR 0037).
  await page.goto(`/?date=${NEXT_DAY}`);
  await expect(tile.locator('[data-kind="jolly"]')).toHaveCount(0);

  await page.goto(`/?date=${DAY}`);
  await tile.click();
  await expect(jolly).toBeChecked();
  await expect(panel.locator('input[name="customerName"]')).toBeDisabled();
  await expect(page.getByTestId("legend-jolly")).toBeVisible();

  await jolly.uncheck();
  await expect(panel.locator('input[name="customerName"]')).toBeEnabled();
  await expect.poll(() => freeUmbrellas(page)).toBe(free);
  await panel.locator('input[name="customerName"]').fill(`Jolly ${Date.now()}`);
  await panel.locator(BOOKING_SUBMIT).click();
  await expect(panel).toHaveCount(0);
  await expect(tile.getByTestId("tile-kind")).toHaveAttribute("data-kind", "day");
});
