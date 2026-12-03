import { expect, test, type Page } from "@playwright/test";

import { ADMIN_STATE, BOOKING_SUBMIT } from "./helpers";

// Days in a year others use only in July (move.spec), one day per test.
const DAYS = { edit: "2093-08-01", undo: "2093-08-02", race: "2093-08-03" };

// Selectors avoid translated text: another test switches the shared admin's language.

test.use({ storageState: ADMIN_STATE });

function spotButton(page: Page, number: string) {
  const label = page.locator("span[aria-hidden]", { hasText: new RegExp(`^${number}$`) });
  return page.getByTestId("beach-map").locator("ol button", { has: label });
}

async function firstFree(page: Page): Promise<string> {
  const free = page
    .getByTestId("beach-map")
    .locator("ol button", { hasNot: page.locator("span.truncate") });
  return (await free.first().locator("span[aria-hidden]").first().innerText()).trim();
}

/** Books one free umbrella for the day, then gives it one deckchair from the booking panel. */
async function bookAndAddDeckchair(page: Page, date: string, customer: string) {
  await page.goto(`/?date=${date}`);
  const number = await firstFree(page);
  const panel = page.locator("aside");
  await spotButton(page, number).click();
  await panel.locator('input[name="customerName"]').fill(customer);
  await panel.locator(BOOKING_SUBMIT).click();
  await expect(panel).toHaveCount(0);
  await expect(spotButton(page, number).locator("span.truncate")).toHaveText(customer);
  await expect(spotButton(page, number).getByTestId("tile-extras")).toHaveCount(0);

  await spotButton(page, number).click();
  await panel.getByTestId("extras-open").click();
  await panel.getByTestId("extras-deckchairs").selectOption("1");
  await panel.getByTestId("extras-save").click();
  await expect(panel.getByTestId("extras-form")).toHaveCount(0);
  await expect(panel.getByTestId("extras-saved")).toBeVisible();
  await expect(panel.getByTestId("booking-deckchairs-line")).toBeVisible();
  return number;
}

test("a booking's deckchairs change from the panel and show on the tile", async ({ page }) => {
  const customer = `Extras ${Date.now()}`;
  const number = await bookAndAddDeckchair(page, DAYS.edit, customer);

  await page.goto(`/?date=${DAYS.edit}`);
  await expect(spotButton(page, number).getByTestId("tile-extras")).toHaveText("+S");
  await expect(page.getByTestId("activity").locator("li").first()).toContainText("0→1");
});

test("saving numbers that someone else changed meanwhile shows an error", async ({
  page,
  browser,
}) => {
  const customer = `Extras race ${Date.now()}`;
  const number = await bookAndAddDeckchair(page, DAYS.race, customer);
  const panel = page.locator("aside");
  await panel.getByTestId("extras-open").click();

  // Another tablet sets two deckchairs while this form is still open with one.
  const other = await browser.newPage({ storageState: ADMIN_STATE });
  await other.goto(`/?date=${DAYS.race}`);
  await spotButton(other, number).click();
  await other.locator("aside").getByTestId("extras-open").click();
  await other.locator("aside").getByTestId("extras-deckchairs").selectOption("2");
  await other.locator("aside").getByTestId("extras-save").click();
  await expect(other.locator("aside").getByTestId("extras-saved")).toBeVisible();
  await other.close();

  await panel.getByTestId("extras-deckchairs").selectOption("0");
  await panel.getByTestId("extras-save").click();
  await expect(panel.getByTestId("extras-form").getByRole("alert")).toBeVisible();
  await expect(panel.getByTestId("extras-deckchairs")).toHaveValue("2");
});

test("undo puts a booking's deckchairs back", async ({ page }) => {
  const customer = `Extras undo ${Date.now()}`;
  const number = await bookAndAddDeckchair(page, DAYS.undo, customer);

  await page.goto(`/?date=${DAYS.undo}`);
  const latest = page.getByTestId("activity").locator("li").first();
  await expect(latest).toContainText(customer);
  await latest.locator("button").click();
  await expect(spotButton(page, number).getByTestId("tile-extras")).toHaveCount(0);
});
