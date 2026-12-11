import { test, expect } from "@playwright/test";

const undoButton = (page) => page.getByRole("button", { name: /^Undo/ });
const redoButton = (page) => page.getByRole("button", { name: /^Redo/ });
const status = (page) => page.locator(".toolbar-status");
const timelineRows = (page) => page.getByRole("group", { name: "Timeline" }).locator(".ftl-bar");
const itemCount = (page) => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).length);
// ⌫ takes classwork off the timeline; ⌫ again asks to delete it.
async function deleteSelected(page) {
  const before = await timelineRows(page).count();
  const selected = await timelineRows(page).and(page.locator('[aria-pressed="true"]')).count();
  await page.keyboard.press("Backspace");
  await expect(timelineRows(page)).toHaveCount(before - selected);
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: /^Delete/ }).getByRole("button", { name: "Delete" }).click();
}

async function folderWithItems(page) {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const u = await c.createUnit({ grade: "3" });
    await c.saveUnit({ ...u, title: "Folder" });
    for (const [i, title] of ["A", "B", "C"].entries()) {
      const item = await c.createItem({ unitId: u.id, startDay: i + 1 });
      await c.saveItem({ ...item, title });
    }
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null, level: "open" });
  });
  await page.reload();
  await expect(timelineRows(page)).toHaveCount(3);
}

test("undo and redo a delete, with the buttons and with the keyboard", async ({ page }) => {
  await folderWithItems(page);
  await timelineRows(page).nth(0).click();
  await timelineRows(page).nth(2).click({ modifiers: ["Shift"] });
  await deleteSelected(page);
  await expect.poll(() => itemCount(page)).toBe(0);
  await expect(undoButton(page)).toHaveAccessibleName("Undo: Delete 3 classwork items");

  await undoButton(page).click();
  await expect.poll(() => itemCount(page)).toBe(3);
  await expect(status(page)).toHaveText("Undid: Delete 3 classwork items");
  await expect(undoButton(page)).toHaveAccessibleName("Undo: Move classwork"); // taking them off the timeline

  await redoButton(page).click();
  await expect.poll(() => itemCount(page)).toBe(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => itemCount(page)).toBe(3);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+Z" : "Control+y");
  await expect.poll(() => itemCount(page)).toBe(0);
});

test("typing a title is one undo step, separate from making the folder", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(page.locator("[data-action=classwork-new-unit]")).toBeVisible();
  await expect(undoButton(page)).toBeDisabled();
  await page.keyboard.press("n");
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.press("Escape"); // leave the box
  await page.keyboard.press("Escape"); // open folder → cover
  const title = page.locator("#u-title");
  await title.click();
  await page.keyboard.type("Coil pots");
  await page.keyboard.press("Escape");
  await expect(undoButton(page)).toHaveAccessibleName("Undo: Edit");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(title).toHaveValue(""); // the folder is still there, untitled
  await expect(page.locator(".plans-path-line")).toHaveText("All folders ▸ Untitled folder");
  await expect(undoButton(page)).toHaveAccessibleName("Undo: New folder");
});

test("⌘Z inside a text box undoes typing there, not app changes", async ({ page }) => {
  await folderWithItems(page);
  await timelineRows(page).nth(0).click();
  await deleteSelected(page);
  await expect(timelineRows(page)).toHaveCount(2);
  await timelineRows(page).nth(0).click();
  const title = page.locator("#i-title");
  await title.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(timelineRows(page)).toHaveCount(2); // the delete is not undone
});

test("undo removing students, and scheduling", async ({ page }) => {
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.setCurrentClassId(k.id);
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
  });
  const roster = page.getByRole("list", { name: "Roster" }).getByRole("button");
  await roster.nth(0).click();
  await roster.nth(1).click({ modifiers: ["Shift"] });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(roster).toHaveText(["Cara"]);
  await undoButton(page).click();
  await expect(roster).toHaveText(["Ana", "Ben", "Cara"]);
});

test("while typing, the toolbar hints that Esc gets back to shortcuts", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(page.locator("[data-action=classwork-new-unit]")).toBeVisible();
  const hint = page.locator(".typing-hint");
  await expect(hint).toBeHidden();
  await page.keyboard.press("n");
  await expect(hint).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
});
