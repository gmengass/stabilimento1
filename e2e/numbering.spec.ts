import { expect, test, type Page } from "@playwright/test";

import itMessages from "../messages/it.json";
import { ADMIN_STATE, ensureBeach } from "./helpers";

test.use({ storageState: ADMIN_STATE });

const t = itMessages.beachSetup;

function tileBox(page: Page, number: string) {
  const label = page.locator("span[aria-hidden]", { hasText: new RegExp(`^${number}$`) });
  return page
    .getByTestId("beach-map")
    .locator("ol button", { has: label })
    .first()
    .evaluate((el) => {
      const { x, y } = el.getBoundingClientRect();
      return { x, y };
    });
}

async function tileX(page: Page, number: string) {
  return (await tileBox(page, number)).x;
}

/** The line's tiles stay on one row (#138 drew them as a staircase). */
async function expectOneRow(page: Page) {
  const ys = await Promise.all(["101", "102", "103"].map(async (n) => (await tileBox(page, n)).y));
  expect(new Set(ys).size).toBe(1);
}

async function pick(page: Page, label: string) {
  const form = page.getByTestId("numbering-form");
  await form.getByLabel(label).check();
  await expect(form.getByRole("status")).toHaveText(t.saved);
}

// ADR 0033. Its own project, after every other spec: a mirrored map would move their tiles.
test("an admin numbers a space from the right, and the map draws 101 on the right", async ({
  page,
}) => {
  await ensureBeach(page);
  await page.goto("/admin/beach");
  const areaUrl = await page
    .getByRole("link", { name: itMessages.beachSetup.openMap })
    .getAttribute("href");
  try {
    await pick(page, t.numberingRight);
    await expect(page.getByRole("button", { name: t.addUmbrellasLeft }).first()).toBeVisible();
    await page.goto(areaUrl ?? "/");
    expect(await tileX(page, "101")).toBeGreaterThan(await tileX(page, "102"));
    await expectOneRow(page);
    await page.reload();
    expect(await tileX(page, "101")).toBeGreaterThan(await tileX(page, "102"));
  } finally {
    await page.goto("/admin/beach");
    await pick(page, t.numberingLeft);
  }
  await page.goto(areaUrl ?? "/");
  expect(await tileX(page, "101")).toBeLessThan(await tileX(page, "102"));
});
