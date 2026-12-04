import { expect, test, type Page } from "@playwright/test";

import { ADMIN_STATE, BOOKING_SUBMIT } from "./helpers";

// A month no other spec uses. Nothing here saves a booking, so the tests share a day.
const DAY = "2094-09-01";
const NEXT_DAY = "2094-09-02";
// The one test that saves a booking has its own day.
const BOOKED_DAY = "2094-09-03";

// Selectors avoid translated text: another test switches the shared admin's language.

test.use({ storageState: ADMIN_STATE });

function freeTiles(page: Page) {
  return page
    .getByTestId("beach-map")
    .locator("ol button", { hasNot: page.locator("span.truncate") });
}

/** Opens a new booking on the first free umbrella and types a name. */
async function startBooking(page: Page) {
  await page.goto(`/?date=${DAY}`);
  await freeTiles(page).first().click();
  await page.locator("aside").locator('input[name="customerName"]').fill("Not saved");
}

// The Close button and Escape are on the phone sheet (and the Arturo/Sera band).
test.describe("on a phone", () => {
  test.use({ viewport: { width: 412, height: 915 } });

  test("closing a new booking with a name asks first; keep booking leaves it as it was", async ({
    page,
  }) => {
    await startBooking(page);
    const panel = page.locator("aside");
    await page.locator("[data-sheet-close]").click();

    const dialog = page.getByTestId("leave-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByTestId("leave-stay").click();
    await expect(dialog).toHaveCount(0);
    // Focus goes back where it was, not to the page.
    await expect(page.locator("[data-sheet-close]")).toBeFocused();
    await expect(panel.locator('input[name="customerName"]')).toHaveValue("Not saved");

    // Escape closes the sheet on phones, and asks the same way.
    await panel.locator('input[name="customerName"]').press("Escape");
    await page.getByTestId("leave-discard").click();
    await expect(panel).toHaveCount(0);
  });

  test("an empty new booking closes without asking", async ({ page }) => {
    await page.goto(`/?date=${DAY}`);
    await freeTiles(page).first().click();
    await page.locator("[data-sheet-close]").click();
    await expect(page.getByTestId("leave-dialog")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
  });
});

test("untapping the umbrella and opening quick book ask first", async ({ page }) => {
  await startBooking(page);
  await freeTiles(page).first().click();
  await expect(page.getByTestId("leave-dialog")).toBeVisible();
  await page.getByTestId("leave-stay").click();

  await page.getByTestId("quick-book-open").click();
  await expect(page.getByTestId("leave-dialog")).toBeVisible();
  await page.getByTestId("leave-stay").click();
  await expect(page.locator("aside").locator('input[name="customerName"]')).toHaveValue(
    "Not saved",
  );
});

test("the day links ask first, and leaving goes to the other day", async ({ page }) => {
  await startBooking(page);
  const next = page.getByTestId("date-nav").locator(`a[href*="${NEXT_DAY}"]`);
  await next.click();
  await expect(page.getByTestId("leave-dialog")).toBeVisible();
  await page.getByTestId("leave-stay").click();
  await expect(page).toHaveURL(new RegExp(DAY));

  await next.click();
  await page.getByTestId("leave-discard").click();
  await expect(page).toHaveURL(new RegExp(NEXT_DAY));
  await expect(page.locator("aside")).toHaveCount(0);
});

test("closing the page with an unsaved name gets the browser's own warning", async ({ page }) => {
  await startBooking(page);
  const asked = new Promise<string>((resolve) =>
    page.once("dialog", (dialog) => {
      resolve(dialog.type());
      void dialog.accept();
    }),
  );
  await page.close({ runBeforeUnload: true });
  expect(await asked).toBe("beforeunload");
});

test("tapping a booked umbrella asks first", async ({ page }) => {
  await page.goto(`/?date=${BOOKED_DAY}`);
  const panel = page.locator("aside");
  const booked = freeTiles(page).last();
  const number = (await booked.locator("span[aria-hidden]").first().innerText()).trim();
  await booked.click();
  await panel.locator('input[name="customerName"]').fill("Booked one");
  await panel.locator(BOOKING_SUBMIT).click();
  await expect(panel).toHaveCount(0);

  await freeTiles(page).first().click();
  await panel.locator('input[name="customerName"]').fill("Not saved");
  const label = page.locator("span[aria-hidden]", { hasText: new RegExp(`^${number}$`) });
  await page.getByTestId("beach-map").locator("ol button", { has: label }).click();
  await expect(page.getByTestId("leave-dialog")).toBeVisible();
  await page.getByTestId("leave-discard").click();
  await expect(panel.locator('input[name="customerName"]')).toHaveCount(0);
});

test("the calendar asks first; keep booking puts its day back", async ({ page }) => {
  await startBooking(page);
  const calendar = page.getByTestId("date-nav").locator('input[type="date"]');
  await calendar.fill(NEXT_DAY);
  await page.getByTestId("leave-stay").click();
  await expect(calendar).toHaveValue(DAY);
  await expect(page).toHaveURL(new RegExp(DAY));
});

test("searching from the date bar asks first", async ({ page }) => {
  await startBooking(page);
  await page.getByTestId("search-toggle").click();
  await page.getByRole("search").locator('input[name="q"]').fill("Someone");
  await page.getByRole("search").locator('button[type="submit"]').click();
  await page.getByTestId("leave-discard").click();
  await expect(page).toHaveURL(/\/search\?/);
});

test("Back asks first; keep booking stays, leaving goes back", async ({ page }) => {
  await page.goto(`/?date=${NEXT_DAY}`);
  await startBooking(page);
  const name = page.locator("aside").locator('input[name="customerName"]');

  await page.goBack();
  await page.getByTestId("leave-stay").click();
  await expect(name).toHaveValue("Not saved");
  await expect(page).toHaveURL(new RegExp(DAY));

  await page.goBack();
  await page.getByTestId("leave-discard").click();
  await expect(page).toHaveURL(new RegExp(NEXT_DAY));
});
