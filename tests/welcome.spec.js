import { test, expect } from "@playwright/test";

// These tests start without "welcomeSeen", like a brand-new computer.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("started")) {
      localStorage.removeItem("welcomeSeen");
      sessionStorage.setItem("started", "1");
    }
  });
});

test("an empty app greets you once; Start setup opens the checklist", async ({ page }) => {
  await page.goto("/#/classes");
  const dialog = page.getByRole("dialog", { name: "Welcome to Bookended" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Start setup" })).toBeFocused();
  await dialog.getByRole("button", { name: "Start setup" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Getting started" })).toBeVisible();
  await page.reload();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("Start over erases everything (after typing ERASE) and greets you again", async ({ page }) => {
  await page.goto("/#/classes");
  await page.getByRole("dialog", { name: "Welcome to Bookended" }).getByRole("button", { name: "Look around first" }).click();
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana"]);
  });
  await page.goto("/#/settings/backup");
  await page.getByRole("button", { name: "Start over…" }).click();
  const dialog = page.getByRole("dialog", { name: "Start over?" });
  await expect(dialog).toContainText("1 class");
  const erase = dialog.getByRole("button", { name: "Erase everything" });
  await expect(erase).toBeDisabled();
  await dialog.getByLabel("Type ERASE to confirm").fill("erase");
  await erase.click();
  await expect(page.getByRole("dialog", { name: "Welcome to Bookended" })).toBeVisible();
  expect(await page.evaluate(async () => (await import("/src/data/db.js")).getAll("classes"))).toEqual([]);
  // The starter flags come back.
  expect((await page.evaluate(async () => (await import("/src/data/db.js")).getAll("flags"))).length).toBe(4);
});
