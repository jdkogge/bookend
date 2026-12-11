import { test, expect } from "@playwright/test";
import path from "node:path";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "sample-standards.json");
const details = (page) => page.getByRole("complementary", { name: "Details" });
const timelineRows = (page) => page.getByRole("group", { name: "Timeline" }).locator(".ftl-bar");

// A folder with classwork A–D on days 1–4, made directly in the database,
// shown open (or at its cover).
async function folderWithItems(page, level = "open") {
  await page.goto("/#/classwork");
  await page.evaluate(async (level) => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const u = await c.createUnit({ grade: "3" });
    await c.saveUnit({ ...u, title: "Folder" });
    for (const [i, title] of ["A", "B", "C", "D"].entries()) {
      const item = await c.createItem({ unitId: u.id, startDay: i + 1 });
      await c.saveItem({ ...item, title });
    }
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null, level });
  }, level);
  await page.reload();
  if (level === "open") await expect(timelineRows(page)).toHaveCount(4);
}

const row = (page, name) => page.getByRole("group", { name: "Timeline" }).getByRole("button", { name: new RegExp(`^${name},`) });

test("timeline: Shift-click a range, move it, then delete it", async ({ page }) => {
  await folderWithItems(page);
  await row(page, "A").click();
  await row(page, "C").click({ modifiers: ["Shift"] });
  await expect(details(page)).toContainText("3 items selected");
  for (const name of ["A", "B", "C"]) await expect(row(page, name)).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "D")).toHaveAttribute("aria-pressed", "false");

  await page.keyboard.press("ArrowRight"); // the whole group moves a day later
  await expect(row(page, "A")).toHaveAccessibleName("A, Lesson / work day, day 2");
  await expect(row(page, "C")).toHaveAccessibleName("C, Lesson / work day, day 4");
  await page.keyboard.press("Shift+ArrowRight"); // and gets a day longer
  await expect(row(page, "B")).toHaveAccessibleName("B, Lesson / work day, days 3 to 4");

  // ⌫ takes them off the timeline (they stay in the folder); again, it asks to delete them.
  await page.keyboard.press("Backspace");
  await expect(timelineRows(page)).toHaveCount(1);
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: /^Delete 3/ }).getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).length)).toBe(1);
  await page.reload();
  await expect(timelineRows(page)).toHaveCount(1);
});

test("timeline: ⌘-click adds and removes, Shift+↓ extends, Esc clears", async ({ page }) => {
  await folderWithItems(page);
  await row(page, "A").click();
  await row(page, "C").click({ modifiers: ["ControlOrMeta"] });
  await expect(details(page)).toContainText("2 items selected");
  await row(page, "A").click({ modifiers: ["ControlOrMeta"] });
  await expect(details(page).getByLabel("Title")).toHaveValue("C"); // just C left: its editor opens

  await row(page, "B").click();
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(details(page)).toContainText("3 items selected");
  await page.keyboard.press("Escape");
  await expect(details(page)).toContainText("This folder");
});

// Classwork not in a folder keeps its standards as chips (a folder's are in
// its Learning goals tree, with a × each).
test("chosen standards: select several and remove them together", async ({ page }) => {
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 1 standards pack/)).toBeVisible();
  await page.goto("/#/classwork");
  await expect(page.locator(".plans-path-line")).toHaveText("All folders");
  await page.keyboard.press("Shift+N");
  await expect(page.locator("#i-title")).toBeFocused();
  await page.keyboard.type("Warm-up");
  const box = page.locator("main");
  await box.getByRole("button", { name: "Choose standards…" }).click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await picker.getByLabel("Grade").selectOption({ label: "All grades" });
  for (const code of ["T:1.K", "T:1.3", "T:2.3"]) await picker.getByLabel(new RegExp(code.replace(".", "\\."))).check();
  await picker.getByRole("button", { name: "Done" }).click();

  const chips = box.locator(".chip-main");
  await expect(chips).toHaveCount(3);
  await chips.nth(0).click();
  await chips.nth(1).click({ modifiers: ["Shift"] });
  await expect(box).toContainText("2 selected");
  await page.keyboard.press("Backspace");
  await expect(chips).toHaveCount(1);
});

test("roster: select a range, ⌘A, and remove several students at once", async ({ page }) => {
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.setCurrentClassId(k.id);
    await c.addStudents(k.id, ["Ana", "Ben", "Cara", "Dev", "Eli"]);
  });
  const roster = page.getByRole("list", { name: "Roster" }).getByRole("button");
  await expect(roster).toHaveCount(5);
  const panel = page.getByRole("complementary", { name: "Student" });

  await roster.nth(1).click();
  await roster.nth(3).click({ modifiers: ["Shift"] });
  await expect(panel).toContainText("3 students selected");
  await panel.getByRole("button", { name: /Remove 3/ }).click();
  await page.getByRole("dialog", { name: "Remove 3 students?" }).getByRole("button", { name: "Remove 3 students" }).click();
  await expect(roster).toHaveText(["Ana", "Eli"]);
  await expect(panel).toContainText("Eli"); // the next student is selected

  await page.keyboard.press("ControlOrMeta+a");
  await expect(panel).toContainText("2 students selected");
});

test("standards library: tiles select a range, retire it, then delete it", async ({ page }) => {
  await page.goto("/#/settings/standards");
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  const lib = page.getByRole("region", { name: "Standards", exact: true });
  const tiles = lib.getByRole("list", { name: "Standards" }).locator(".std-tile");
  await expect(tiles).toHaveCount(4);
  await expect(lib.locator("input[type=checkbox]")).toHaveCount(0); // no checkboxes
  await tiles.nth(0).click();
  await tiles.nth(2).click({ modifiers: ["Shift"] });
  await expect(lib.locator(".selection-bar")).toContainText("3 selected");
  await lib.getByRole("button", { name: "Retire" }).click();
  await expect(lib.locator(".std-tile-row.retired")).toHaveCount(3);

  await lib.getByRole("button", { name: "Delete…" }).click();
  await page.getByRole("dialog", { name: "Delete 3 standards?" }).getByRole("button", { name: "Delete" }).click();
  await expect(tiles).toHaveCount(1);

  // ⌘A, Enter to edit, and double-click to edit.
  await tiles.nth(0).click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(lib.locator(".selection-bar")).toContainText("1 selected");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Edit standard" })).toBeVisible();
  await page.keyboard.press("Escape");
  await tiles.nth(0).dblclick();
  await expect(page.getByRole("dialog", { name: "Edit standard" })).toBeVisible();
});

test("Plans list: select several folders and delete them", async ({ page }) => {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    for (const title of ["One", "Two", "Three"]) {
      const u = await c.createUnit();
      await c.saveUnit({ ...u, title });
    }
  });
  const left = page.getByRole("complementary", { name: "Plans" });
  const units = left.locator(".units-list").getByRole("button");
  await expect(units).toHaveCount(3);
  await units.nth(0).click({ modifiers: ["ControlOrMeta"] }); // a plain click opens the cover
  await units.nth(2).click({ modifiers: ["Shift"] });
  await expect(details(page)).toContainText("3 selected");
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: "Delete 3 folders?" }).getByRole("button", { name: "Delete" }).click();
  await expect(units).toHaveCount(0);
  await expect(left).toContainText("Nothing here yet.");
});
