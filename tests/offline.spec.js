import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";

// The built app (served on port 5198, see playwright.config.js) saves its
// own files, so it opens with no internet after the first visit.
const BUILT = "http://localhost:5198/";

test("after one visit, the built app opens with no internet", async ({ page, context }) => {
  await page.goto(BUILT);
  // A first visit opens Calendar with the welcome box (this port has no test storage).
  const welcome = page.getByRole("dialog", { name: "Welcome to Bookended" });
  await expect(welcome).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(welcome).toHaveCount(0);
  // Wait until the service worker has saved the app and is in charge of this page.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  // The very first visit has nothing to update from, so no update notice.
  await expect(page.getByText("A new version of Bookended is ready")).toHaveCount(0);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("link", { name: "Calendar" })).toBeVisible();
  await page.goto(`${BUILT}#/classes`);
  await expect(page.getByRole("heading", { name: "Students" }).first()).toBeAttached();
  await context.setOffline(false);
});

// A new version: the notice offers Reload; other open tabs are told to reload.
// (Chromium only: the test changes the built sw.js, which both browsers share.
// Checked by hand in WebKit too, 2026-12-04.)
test("a new version shows a notice, and Reload switches to it", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "changes the shared built files");
  await page.goto(BUILT);
  // Close the welcome box (a first visit on this port) so it doesn't cover the notice.
  await expect(page.getByRole("dialog", { name: "Welcome to Bookended" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  const original = readFileSync("dist/sw.js", "utf8");
  // A different version string is enough for the browser to see an update.
  writeFileSync("dist/sw.js", original.replace(/const VERSION = "(\w+)"/, 'const VERSION = "$1-new"'));
  try {
    await page.reload(); // the browser checks sw.js when the page opens
    const ready = page.getByText("A new version of Bookended is ready");
    await expect(ready).toBeVisible({ timeout: 15000 });
    const other = await context.newPage();
    await other.goto(`${BUILT}#/classes`);
    await page.getByRole("button", { name: "Reload" }).click();
    await expect(other.getByText("Bookended was updated in another tab")).toBeVisible();
    await expect(ready).toHaveCount(0);
    // Only the new version's copy is kept.
    expect(await page.evaluate(() => caches.keys())).toEqual([expect.stringMatching(/-new$/)]);
  } finally {
    writeFileSync("dist/sw.js", original);
  }
});
