import { test, expect } from "@playwright/test";
import path from "node:path";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "sample-standards.json");

test("no page shows the word null", async ({ page }) => {
  await page.goto("/#/settings/standards");
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText("Test Pack · 4 standards")).toBeVisible();
  // Some data everywhere, then look at each page.
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const k = await import("/src/data/classes.js");
    const s = await import("/src/data/standards.js");
    const [std] = await s.listStandards();
    const u = await c.createUnit({ grade: "3" });
    await c.saveUnit({ ...u, title: "U", standardIds: [std.id] });
    await c.createItem({ unitId: u.id });
    await c.createItem({ type: "do-now" });
    const cl = await k.saveClass({ name: "3A", grade: "3" });
    await k.addStudents(cl.id, ["Ana"]);
  });
  for (const where of ["#/settings", "#/classwork", "#/classes", "#/calendar", "#/welcome"]) {
    await page.goto("/" + where);
    await page.waitForTimeout(300);
    const text = await page.locator("body").innerText();
    expect(text, `on ${where}`).not.toMatch(/\bnull\b/);
  }
});

async function rosterOfThree(page) {
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.setCurrentClassId(k.id);
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
  });
  const roster = page.getByRole("list", { name: "Roster" }).getByRole("button");
  await expect(roster).toHaveCount(3);
  return roster;
}

test("confirm box: → then Enter deletes; Enter alone cancels", async ({ page }) => {
  const roster = await rosterOfThree(page);
  await roster.nth(0).click();
  await page.keyboard.press("Backspace");
  const dialog = page.getByRole("dialog", { name: "Remove Ana?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter"); // Cancel has focus: nothing removed
  await expect(dialog).toBeHidden();
  await expect(roster).toHaveCount(3);

  await roster.nth(0).click();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("button", { name: "Remove student" })).toBeFocused();
  await page.keyboard.press("ArrowRight"); // wraps back around
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(roster).toHaveText(["Ben", "Cara"]);
});

test("confirm box: ⌫ then ⌫ is a quick delete", async ({ page }) => {
  const roster = await rosterOfThree(page);
  await roster.nth(1).click();
  await page.keyboard.press("Backspace");
  await expect(page.getByRole("dialog", { name: "Remove Ben?" })).toBeVisible();
  await page.keyboard.press("Backspace");
  await expect(roster).toHaveText(["Ana", "Cara"]);
  await expect(page.locator("dialog[open]")).toHaveCount(0); // no second confirmation
});
