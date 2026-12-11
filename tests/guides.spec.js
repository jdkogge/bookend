import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
const STANDARDS = path.join(import.meta.dirname, "fixtures", "sample-standards.json");
const wizard = (page) => page.locator("dialog.wizard");
const nextKey = (page) => page.keyboard.press("ControlOrMeta+Enter");
// What's typed in each of these boxes, in order.
const values = (boxes) => boxes.evaluateAll((els) => els.map((el) => el.value));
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

test("the new-folder guide walks through every step and saves it all", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await importFile(page, SETUP);
  await importFile(page, STANDARDS);
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("n");
  await expect(wizard(page)).toBeVisible();
  await expect(stepTitle(page)).toHaveText("Step 1 of 6 · Name and grade");

  // 1 · Name and grade
  await wizard(page).getByLabel("Title").fill("Fractions");
  await wizard(page).getByLabel(/Grade level/).selectOption({ label: "3rd grade" });
  await wizard(page).getByLabel(/^Objective/).fill("Compare fractions.");
  await nextKey(page);

  // 2 · Standards and targets
  await expect(stepTitle(page)).toContainText("Standards and targets");
  await wizard(page).getByRole("button", { name: "Choose standards…" }).click();
  await page.getByRole("dialog", { name: "Choose standards" }).getByLabel(/T:1\.3/).check();
  await page.getByRole("dialog", { name: "Choose standards" }).getByRole("button", { name: "Done" }).click();
  await wizard(page).getByLabel(/Write a new target/).fill("I can compare two fractions.");
  await page.keyboard.press("Enter");
  await expect(wizard(page).locator(".chip")).toHaveCount(2);
  await wizard(page).getByRole("button", { name: /^Next/ }).click();

  // 3 · Timeline
  await wizard(page).getByRole("button", { name: "+ Lesson" }).click();
  await page.keyboard.type("Intro");
  await wizard(page).getByRole("button", { name: "+ Do-now" }).click();
  await page.keyboard.type("Warm-up");
  await wizard(page).getByRole("button", { name: "+ Project work" }).click();
  await page.keyboard.type("Fraction poster");
  await expect(wizard(page)).toContainText("5 class days"); // lesson day 1, do-now day 1, project days 2–5
  await nextKey(page);

  // 4 · Rubrics: the project's rubric starts from the folder's target.
  await expect(stepTitle(page)).toContainText("Rubrics");
  await expect(wizard(page)).toContainText("Rubric · 1 criterion");
  await expect(wizard(page)).toContainText("Simple range"); // the do-now
  await nextKey(page);

  // 5 · Schedule
  await wizard(page).getByRole("button", { name: "Choose classes…" }).click();
  const sched = page.getByRole("dialog", { name: "Schedule Fractions" });
  await sched.getByRole("button", { name: "Test Class 06" }).click();
  await sched.getByRole("button", { name: "Schedule" }).click();
  await expect(wizard(page)).toContainText("Test Class 06 · Dec 1 – Dec 7");
  // A class scheduled by mistake can come off again, right in the guide.
  await wizard(page).getByRole("button", { name: "Unschedule for Test Class 06" }).click();
  await page.getByRole("dialog", { name: "Unschedule for Test Class 06?" }).getByRole("button", { name: "Remove from calendar" }).click();
  await expect(wizard(page)).toContainText("Not scheduled yet.");
  await wizard(page).getByRole("button", { name: "Choose classes…" }).click();
  await sched.getByRole("button", { name: "Test Class 06" }).click();
  await sched.getByRole("button", { name: "Schedule" }).click();
  await expect(wizard(page)).toContainText("Test Class 06 · Dec 1 – Dec 7");
  await nextKey(page);

  // 6 · Done
  await expect(wizard(page)).toContainText("1 standards · 1 learning target · 3 pieces of classwork over 5 class days");
  await wizard(page).getByRole("button", { name: /^Finish/ }).click();
  await expect(wizard(page)).toBeHidden();

  // The open folder shows it all: two bars and the do-now's square on the
  // timeline, the classes in the right panel, the objective on the cover.
  await expect(page.locator(".plans-path-line")).toHaveText("All folders ▸ Fractions");
  const timeline = page.getByRole("group", { name: "Timeline" });
  await expect(timeline.locator(".ftl-bar")).toHaveCount(2);
  await expect(timeline.locator(".ftl-check")).toHaveCount(1);
  await expect(page.getByRole("complementary", { name: "Details" })).toContainText("Test Class 06");
  await page.keyboard.press("Escape"); // open folder → cover
  // The guide's objective has no standard yet, so it waits under "Not placed yet".
  await expect.poll(() => values(page.locator("#u-goals .goals-unplaced textarea[data-objective]"))).toEqual(["Compare fractions."]);
});

test("Skip the guide keeps what was entered; a title is required to go on", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("n");
  await expect(wizard(page).getByLabel("Title")).toBeFocused();
  await nextKey(page);
  await expect(wizard(page).getByRole("alert")).toHaveText("Give the folder a title.");
  await wizard(page).getByLabel("Title").fill("Masks");
  await wizard(page).getByRole("button", { name: "Skip the guide" }).click();
  await expect(wizard(page)).toBeHidden();
  await expect(page.locator(".plans-path-line")).toHaveText("All folders ▸ Masks");
});

test("guides can be turned off from a guide and back on in Settings", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("n");
  await wizard(page).getByRole("button", { name: "Don’t show guides" }).click();
  await expect(wizard(page)).toBeHidden();
  await page.locator("body").click({ position: { x: 1, y: 400 } });
  await page.keyboard.press("n");
  await expect(page.locator("#new-classwork")).toBeFocused(); // straight to the open folder
  await expect(wizard(page)).toHaveCount(0);

  await page.goto("/#/settings/guides");
  await page.getByLabel(/Show a step-by-step guide/).check();
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("n");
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
  await page.keyboard.press("Shift+E");
  const editor = page.locator("dialog.all-steps");
  await expect(editor.getByRole("heading", { name: "Edit: Wall check" })).toBeVisible();
  await expect(editor).not.toContainText("[object");
  await expect(editor).toContainText("None in the folder yet."); // no standards
  await editor.getByRole("checkbox", { name: "I can pinch an even wall." }).check();
});

test("going to the standards library from a guide closes the guide, keeping what was typed", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Where you are in Plans" })).toBeVisible();
  await page.keyboard.press("n");
  await wizard(page).getByLabel("Title").fill("Coil pots");
  await nextKey(page);
  await expect(stepTitle(page)).toContainText("Standards and targets");
  // No standards yet: the button offers the library.
  await wizard(page).getByRole("button", { name: "Choose standards…" }).click();
  await page.getByRole("dialog", { name: "No standards yet" }).getByRole("button", { name: "Go to the standards library" }).click();
  await expect(page).toHaveURL(/#\/settings\/standards/);
  await expect(wizard(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The folder was kept.
  const titles = await page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("units")).map((u) => u.title));
  expect(titles).toContain("Coil pots");
});
