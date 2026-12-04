import { test, expect } from "@playwright/test";
import fs from "node:fs";

// Save a record straight to the database, the way later features will.
async function addClass(page, name) {
  await page.evaluate(async (name) => {
    const { put } = await import("/src/data/db.js");
    await put("classes", { name });
  }, name);
}

async function exportBackup(page) {
  const downloadPromise = page.waitForEvent("download");
  await page.keyboard.press("Shift+B");
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^bookended-backup-\d{4}-\d{2}-\d{2}\.json$/);
  return download.path();
}

test("export downloads everything and clears the 'not backed up' note", async ({ page }) => {
  await page.goto("/#/settings");
  await expect(page.getByText("Nothing. Everything is in your last backup.")).toBeVisible();
  await addClass(page, "Test 3A");
  await expect(page.getByText(/^Changes since/)).toBeVisible();
  await expect(page.getByText("1 class")).toBeVisible();

  const backup = JSON.parse(fs.readFileSync(await exportBackup(page), "utf8"));
  expect(backup.app).toBe("grading-studio");
  expect(backup.stores.classes.map((c) => c.name)).toEqual(["Test 3A"]);
  await expect(page.getByText("Nothing. Everything is in your last backup.")).toBeVisible();
});

test("import replaces everything, after confirming", async ({ page }) => {
  await page.goto("/#/settings");
  await addClass(page, "Test 3A");
  const file = await exportBackup(page);
  await addClass(page, "Test 3B");
  const storage = page.getByRole("region", { name: "Storage" });
  await expect(storage).toContainText("2 classes");

  // Cancel changes nothing.
  await page.locator('input[type="file"]').setInputFiles(file);
  const dialog = page.getByRole("dialog", { name: "Replace everything with this backup?" });
  await expect(dialog).toContainText("1 class");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(storage).toContainText("2 classes");

  // Confirm replaces.
  await page.locator('input[type="file"]').setInputFiles(file);
  await dialog.getByRole("button", { name: "Replace everything" }).click();
  await expect(page.getByText("Backup imported.")).toBeVisible();
  await expect(storage).toContainText("1 class");
});

test("a file that isn't a backup is refused", async ({ page }) => {
  await page.goto("/#/settings");
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"hello": "world"}'),
  });
  await expect(page.getByRole("alert").filter({ hasText: "isn't a Bookended backup" })).toBeVisible();
});

test("reminder appears after 7 days of unsaved changes and can be snoozed", async ({ page }) => {
  const start = new Date("2026-12-01T09:00:00");
  await page.clock.install({ time: start });
  await page.goto("/");
  await addClass(page, "Test 3A");
  const reminder = page.getByText(/aren’t in a backup yet/);
  await expect(reminder).toBeHidden();

  const recheck = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.clock.setSystemTime(new Date("2026-12-08T10:00:00"));
  await recheck();
  await expect(reminder).toBeVisible();

  await page.getByRole("button", { name: "Remind me tomorrow" }).click();
  await expect(reminder).toBeHidden();

  await page.clock.setSystemTime(new Date("2026-12-09T11:00:00"));
  await recheck();
  await expect(reminder).toBeVisible();
});
