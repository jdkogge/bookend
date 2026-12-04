import { test, expect } from "@playwright/test";

// If another tab still has the database open at an older version, the
// upgrade (and saving) has to wait. The app must say so instead of
// silently doing nothing, and carry on once the other tab lets go.
test("an old tab blocking the database upgrade is explained, then resolves", async ({ context }) => {
  // "Old tab": a page on the same site holding the database at version 1.
  const oldTab = await context.newPage();
  await oldTab.goto("/src/ui/dom.js"); // any same-site page that isn't the app
  await oldTab.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("grading-studio", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("classes", { keyPath: "id" });
        request.onsuccess = () => {
          window.heldOpen = request.result; // keep it open, ignore upgrade requests
          resolve();
        };
      }),
  );

  const page = await context.newPage();
  await page.goto("/#/classes");
  const notice = page.getByRole("alert").filter({ hasText: "open in another tab" });
  await expect(notice).toBeVisible();

  // The old tab closes (or reloads): the upgrade finishes and saving works.
  await oldTab.close();
  await expect(notice).toBeHidden();
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await dialog.getByLabel("Name").fill("3A");
  await dialog.getByLabel("Grade level").selectOption({ label: "3rd grade" });
  await dialog.getByLabel("Name").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3A");
});

test("an unexpected error is shown, not swallowed", async ({ page }) => {
  await page.goto("/");
  // Fail later, outside the test's own call, like a real background error.
  await page.evaluate(() => setTimeout(() => Promise.reject(new Error("Test failure"))));
  await expect(page.getByRole("alert").filter({ hasText: "Test failure" })).toBeVisible();
});

test("a database that won't open gets a notice even without a 'blocked' signal", async ({ context }) => {
  // An old tab holds the database at version 1...
  const oldTab = await context.newPage();
  await oldTab.goto("/src/ui/dom.js");
  await oldTab.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("grading-studio", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("classes", { keyPath: "id" });
        request.onsuccess = () => {
          window.heldOpen = request.result;
          resolve();
        };
      }),
  );
  // ...and this browser never reports "blocked" (as some versions fail to).
  const page = await context.newPage();
  await page.addInitScript(() => {
    const original = IDBOpenDBRequest.prototype.addEventListener;
    IDBOpenDBRequest.prototype.addEventListener = function (type, ...rest) {
      if (type === "blocked") return;
      return original.call(this, type, ...rest);
    };
  });
  await page.goto("/#/classes");
  await expect(page.getByRole("alert").filter({ hasText: "taking a long time to open" })).toBeVisible({ timeout: 6000 });
  await oldTab.close();
  await expect(page.getByRole("alert").filter({ hasText: "taking a long time" })).toBeHidden();
});
