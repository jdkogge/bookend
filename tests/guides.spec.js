import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
const wizard = (page) => page.locator("dialog.wizard");
const nextKey = (page) => page.keyboard.press("ControlOrMeta+Enter");
const stepTitle = (page) => wizard(page).locator(".wizard-step-title");

// Guides are on for these tests (they're off for the rest).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("guidesOff"));
});

async function importFile(page, file) {
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(file);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/^Added/)).toBeVisible();
}

test("guides can be turned off from a guide and back on in Settings", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("Shift+N");
  await wizard(page).getByRole("button", { name: "Don’t show guides" }).click();
  await expect(wizard(page)).toBeHidden();
  await page.keyboard.press("Escape"); // back to the shelf
  await expect(page.locator(".plans-path-line")).toHaveText("All folders");
  await page.keyboard.press("Shift+N");
  await expect(page.locator("#i-title")).toBeFocused(); // straight to its page
  await expect(wizard(page)).toHaveCount(0);

  await page.goto("/#/settings/guides");
  await page.getByLabel(/Show a step-by-step guide/).check();
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("Shift+N");
  await expect(wizard(page)).toBeVisible();
});

test("the standalone classwork guide: question, scoring, schedule", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await importFile(page, SETUP);
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("Shift+N");
  await expect(wizard(page).getByRole("heading", { name: "New classwork" })).toBeVisible();
  await wizard(page).getByLabel("Title").fill("Friday warm-up");
  await nextKey(page);
  await wizard(page).getByRole("textbox", { name: /^Question/ }).fill("What did you make this week?");
  await nextKey(page);
  await nextKey(page); // standards (optional)
  await expect(wizard(page)).toContainText("Simple range"); // a do-now's default
  await nextKey(page);
  await wizard(page).getByRole("button", { name: "Choose classes…" }).click();
  await page.getByRole("dialog", { name: "Schedule Friday warm-up" }).getByRole("button", { name: "Test Class 06" }).click();
  await page.getByRole("dialog", { name: "Schedule Friday warm-up" }).getByRole("button", { name: "Schedule" }).click();
  await wizard(page).getByRole("button", { name: /^Finish/ }).click();
  await expect(page.getByRole("textbox", { name: /^Question/ })).toHaveValue("What did you make this week?");
  await expect(page.locator(".scheduled-row")).toContainText("Test Class 06");
});

test("new classwork in a folder is typed on its blank sheet: no guide opens", async ({ page }) => {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Coil pots" });
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null, level: "cover" });
  });
  await page.reload();
  await expect(page.locator(".plans-path-line")).toHaveText("All folders ▸ Coil pots");
  await page.keyboard.press("i"); // from the cover, the folder opens first
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.type("Build the pot");
  await page.keyboard.press("Enter");
  await expect(wizard(page)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Timeline" }).getByRole("button", { name: /^Build the pot, Lesson \/ work day, day 1/ })).toBeVisible();
  await page.keyboard.press("Escape"); // leave the box

  // ⌫ then acts on the new (selected) classwork, not the folder: off the
  // timeline first, then (with no day) it asks to delete it.
  await page.keyboard.press("Backspace");
  await expect(page.getByRole("group", { name: "Timeline" }).locator(".ftl-bar")).toHaveCount(0);
  await page.keyboard.press("Backspace");
  await expect(page.getByRole("dialog", { name: "Delete Build the pot?" })).toBeVisible();
});

test("classwork in a folder: the big editor lists the folder's targets as checkboxes", async ({ page }) => {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const t = await db.put("targets", { text: "I can pinch an even wall.", standardIds: [] });
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Pinch pots", targetIds: [t.id] });
    const i = await c.createItem({ unitId: u.id, startDay: 1 });
    await c.saveItem({ ...i, title: "Wall check" });
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: i.id, level: "open" });
  });
  await page.reload();
  await expect(page.locator(".plans-path-line")).toHaveText("All folders ▸ Pinch pots ▸ Wall check");
  await page.getByRole("button", { name: "Open full page" }).click();
  await page.getByRole("button", { name: "Edit all at once…" }).click();
  const editor = page.locator("dialog.all-steps");
  await expect(editor.getByRole("heading", { name: "Edit: Wall check" })).toBeVisible();
  await expect(editor).not.toContainText("[object");
  await expect(editor).toContainText("None in the folder yet."); // no standards
  await editor.getByRole("checkbox", { name: "I can pinch an even wall." }).check();
});

test("going to the standards library from a guide closes the guide, keeping what was typed", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("Shift+N");
  await wizard(page).getByLabel("Title").fill("Coil pots");
  await nextKey(page);
  await nextKey(page); // question and notes
  await expect(stepTitle(page)).toContainText("Standards and targets");
  // No standards yet: the button offers the library.
  await wizard(page).getByRole("button", { name: "Choose standards…" }).click();
  await page.getByRole("dialog", { name: "No standards yet" }).getByRole("button", { name: "Go to the standards library" }).click();
  await expect(page).toHaveURL(/#\/settings\/standards/);
  await expect(wizard(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The classwork was kept.
  const titles = await page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("assignments")).map((i) => i.title));
  expect(titles).toContain("Coil pots");
});
