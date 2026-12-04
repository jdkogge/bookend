import { test, expect } from "@playwright/test";

// On a plain http address (no certificate yet) browsers leave out
// crypto.randomUUID. Saving must still work there.
test("saving works without crypto.randomUUID (a plain http address)", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true });
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#/settings");
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe("undefined");

  const section = page.getByRole("region", { name: "Bell schedule" });
  await section.getByRole("button", { name: "+ Add period" }).click();
  const dialog = page.getByRole("dialog", { name: "Add period" });
  await dialog.getByLabel("Starts").fill("07:55");
  await dialog.getByLabel("Ends").fill("08:55");
  await dialog.getByRole("button", { name: "Add period" }).click();
  await expect(section.locator("tbody tr")).toHaveText([/Period 1\s*7:55–8:55/]);

  const ids = await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    return [db.newId(), db.newId()];
  });
  expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(ids[0]).not.toBe(ids[1]);
  expect(errors).toEqual([]);
});
