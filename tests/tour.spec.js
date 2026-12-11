import { test, expect } from "@playwright/test";

// Tours are off for the other tests; these turn them back on.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("started")) {
      localStorage.removeItem("toursOff");
      sessionStorage.setItem("started", "1");
    }
  });
});

const tour = (page) => page.locator("dialog.tour-box");

test("tour.md has the app tour and one tour per page, each named like its tab", async ({ page }) => {
  await page.goto("/#/about");
  const names = await page.evaluate(async () => (await import("/src/ui/tour.js")).tourNames());
  expect(names).toEqual(["App", "Calendar", "Teach", "Plans", "Grades", "Data", "Students", "Setup"]);
});

test("a page's tour shows the first time it opens, once", async ({ page }) => {
  await page.goto("/#/about"); // About has no tour
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana"]);
    await c.setCurrentClassId(k.id);
  });
  await page.goto("/#/classes");
  await expect(tour(page)).toBeVisible();
  await expect(tour(page).getByRole("heading")).toHaveText("Your classes");
  await expect(page.locator(".side-panel-left")).toHaveClass(/tour-target/);
  await expect(tour(page).getByRole("button", { name: "Next ›" })).toBeFocused();
  // → and ← move; Esc stops.
  await page.keyboard.press("ArrowRight");
  await expect(tour(page).getByRole("heading")).toHaveText("Add students");
  await expect(page.locator(".add-students")).toHaveClass(/tour-target/);
  await page.keyboard.press("ArrowLeft");
  await expect(tour(page).getByRole("heading")).toHaveText("Your classes");
  await page.keyboard.press("Escape");
  await expect(tour(page)).toHaveCount(0);
  await expect(page.locator(".tour-target")).toHaveCount(0);

  // Not again on this computer.
  await page.reload();
  await page.waitForTimeout(800);
  await expect(tour(page)).toHaveCount(0);

  // Setup → Guides can show them again, or turn them off.
  await page.goto("/#/settings/guides");
  await expect(tour(page)).toBeVisible(); // Setup's own tour, the first time
  await tour(page).getByRole("button", { name: "Skip tour" }).click();
  await page.getByRole("button", { name: "Show page tours again" }).click();
  await page.goto("/#/classes");
  await expect(tour(page)).toBeVisible();
  await tour(page).getByRole("button", { name: "Skip tour" }).click();
  await page.goto("/#/settings/guides");
  await page.getByLabel("Show a short tour the first time each page opens").uncheck();
  await page.getByRole("button", { name: "Show page tours again" }).click(); // turns them back on
  await expect(page.getByLabel("Show a short tour the first time each page opens")).toBeChecked();
});

test("Look around first on the welcome box starts the app tour, then the page's", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("welcomed")) {
      localStorage.removeItem("welcomeSeen");
      sessionStorage.setItem("welcomed", "1");
    }
  });
  await page.goto("/#/classes");
  await page.getByRole("dialog", { name: "Welcome to Bookended" }).getByRole("button", { name: "Look around first" }).click();
  await expect(tour(page).getByRole("heading")).toHaveText("A quick look around");
  await expect(tour(page).getByRole("button", { name: "‹ Back" })).toBeDisabled();
  await page.keyboard.press("ArrowRight");
  await expect(tour(page).getByRole("heading")).toHaveText("Your pages");
  await expect(page.locator(".app-tabs")).toHaveClass(/tour-target/);
  // Through to the end: Done, then the Students page tour.
  const count = await tour(page).locator(".tour-count").textContent();
  const total = Number(count.split("/")[1]);
  for (let i = 2; i < total; i++) await page.keyboard.press("ArrowRight");
  await tour(page).getByRole("button", { name: "Done" }).click();
  await expect(tour(page).getByRole("heading")).toHaveText("Your classes");
});

test("every {key:...} in tour.md is a real shortcut or key, and shows as keys", async ({ page }) => {
  await page.goto("/#/about");
  const bad = await page.evaluate(async () => {
    const text = (await import("/tour.md?raw")).default.replace(/<!--[\s\S]*?-->/g, "");
    const { keyFor } = await import("/src/ui/keyboard.js");
    const keyNames = ["Enter", "Escape", "Backspace", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"];
    return [...text.matchAll(/\{key:([^}]+)\}/g)].map((m) => m[1]).filter((id) => !keyFor(id) && !keyNames.includes(id));
  });
  expect(bad).toEqual([]);
  const keys = await page.evaluate(async () => {
    const { renderMarkdown } = await import("/src/ui/markdown.js");
    const p = renderMarkdown("Back up with {key:backup}.")[0];
    return [...p.querySelectorAll("kbd")].map((k) => k.textContent).join(" ");
  });
  expect(keys).toContain("B");
});

test("popups skipped because their target wasn't there show as soon as it is", async ({ page }) => {
  // No classes yet: only "Your classes" can show, and it suggests making one.
  await page.goto("/#/classes");
  await expect(tour(page).getByRole("heading")).toHaveText("Your classes");
  await expect(tour(page).locator(".tour-count")).toHaveText("1 / 1");
  await expect(tour(page).locator("strong")).toContainText("to make a new class now");
  await expect(tour(page).locator("strong kbd")).toHaveText("N");

  // Making a class (with the tour still open) brings the rest, on this page.
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await dialog.getByLabel("Name").fill("3A");
  await dialog.getByLabel("Grade level").selectOption({ label: "3rd grade" });
  await dialog.getByLabel("Name").press("Enter");
  await expect(tour(page).getByRole("heading")).toHaveText("Add students");
  await expect(tour(page).locator(".tour-count")).toHaveText("2 / 4");
  await expect(page.locator("#add-students")).toBeFocused(); // still ready to type names
  await tour(page).getByRole("button", { name: "Skip tour" }).click();

  // Then nothing (skipping counts as seen).
  await page.reload();
  await page.waitForTimeout(800);
  await expect(tour(page)).toHaveCount(0);
});
