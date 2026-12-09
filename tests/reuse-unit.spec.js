// Reusing a folder for another grade: the copy (with its classwork)
// remembers its master, and lists show masters with copies under them.
import { test, expect } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 1100 } });

const left = (page) => page.getByRole("complementary", { name: "Plans" });
const unitsList = (page) => left(page).locator(".units-list").getByRole("button");
const path = (page) => page.locator(".plans-path-line");
const timelineRows = (page) => page.getByRole("group", { name: "Timeline" }).locator(".ftl-bar");
const undoButton = (page) => page.getByRole("button", { name: /^Undo/ });

// "Fiber art" (5th grade, at its cover) with two classwork items.
async function fiberArt(page) {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Fiber art" });
    for (const [i, title] of ["Weaving", "Sewing"].entries()) {
      const item = await c.createItem({ unitId: u.id, startDay: i + 1 });
      await c.saveItem({ ...item, title });
    }
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null, level: "cover" });
  });
  await page.reload();
  await expect(path(page)).toHaveText("All folders ▸ Fiber art");
}

test("reuse a folder for another grade: the copy opens, remembers its master, and is listed under it", async ({ page }) => {
  await fiberArt(page);
  await page.keyboard.press("Shift+R");
  const dialog = page.getByRole("dialog", { name: "Reuse Fiber art for another grade" });
  await expect(dialog.getByLabel("Grade level").locator("option", { hasText: /^5th grade$/ })).toHaveCount(0);
  await dialog.getByLabel("Grade level").selectOption("3");
  await dialog.getByRole("button", { name: "Make the copy" }).click();

  // The copy opens, with the master's classwork.
  await expect(path(page)).toHaveText("All folders ▸ Fiber art · 3rd grade");
  await expect(timelineRows(page)).toHaveCount(2);
  await page.keyboard.press("Escape"); // open → cover
  await expect(page.locator("#u-grade")).toHaveValue("3");
  await expect(page.locator(".unit-copy-note")).toHaveText("Copy of Fiber art (5th grade). Changing it won’t change the original.");

  // Back on the shelf, one folder: the master, with its copy under it,
  // and one drawing (the master's) that counts its copy.
  await page.keyboard.press("Escape"); // cover → shelf
  await expect(left(page).locator(".shelf-row", { hasText: "All folders" })).toHaveText(/^All folders\s*1$/);
  await expect(page.locator(".plans-folder-card")).toHaveCount(1);
  await expect(page.locator(".plans-folder-card")).toContainText("1 copy for other grades");
  await expect(unitsList(page)).toHaveCount(2);
  await expect(unitsList(page).nth(0)).toContainText("Fiber art");
  await expect(unitsList(page).nth(1)).toHaveClass(/unit-copy/);
  await expect(unitsList(page).nth(1)).toContainText("3rd grade copy");

  // The data: the copy and its classwork point at what they came from.
  const links = await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const units = await c.listUnits();
    const master = units.find((u) => !u.basedOn);
    const copy = units.find((u) => u.basedOn);
    const masterItems = await c.listItems(master.id);
    const copyItems = await c.listItems(copy.id);
    // A copy of the copy points at the master too.
    const again = await c.reuseUnit(copy, { grade: "1" });
    return {
      copyOf: copy.basedOn === master.id,
      items: copyItems.map((i) => masterItems.find((m) => m.id === i.basedOn)?.title),
      againOf: again.basedOn === master.id,
      copies: c.copiesOf(master, await c.listUnits()).map((u) => u.grade),
    };
  });
  expect(links).toEqual({ copyOf: true, items: ["Weaving", "Sewing"], againOf: true, copies: ["3", "1"] });
});

test("reusing is one Undo step; editing the copy leaves the master alone; a deleted master leaves its copies", async ({ page }) => {
  await fiberArt(page);
  await page.keyboard.press("Shift+R");
  const dialog = page.getByRole("dialog", { name: /^Reuse/ });
  await dialog.getByLabel("Grade level").selectOption("3");
  await dialog.getByRole("button", { name: "Make the copy" }).click();
  await expect(path(page)).toHaveText("All folders ▸ Fiber art · 3rd grade");
  await expect(undoButton(page)).toHaveAccessibleName("Undo: Reuse folder for another grade");

  await page.keyboard.press("Escape"); // open → cover
  await page.locator("#u-title").fill("Weaving and sewing");
  await page.keyboard.press("Tab"); // done typing (the toolbar's typing hint goes away)

  // The copy's note opens the master's cover, which lists its copy.
  // Deleting the master keeps the copy, which is then listed as a master itself.
  await page.locator(".unit-copy-note").getByRole("button", { name: "Fiber art (5th grade)" }).click();
  await expect(path(page)).toHaveText("All folders ▸ Fiber art");
  await expect(page.locator(".unit-copy-note")).toHaveText("Reused for other grades: Weaving and sewing (3rd grade).");
  await page.getByRole("button", { name: "Delete folder…" }).click();
  await page.getByRole("dialog", { name: "Delete Fiber art?" }).getByRole("button", { name: "Delete folder" }).click();
  // Deleting the open folder goes back to the shelf.
  await expect(unitsList(page)).toHaveCount(1);
  await expect(unitsList(page).nth(0)).not.toHaveClass(/unit-copy/);
  await expect(unitsList(page).nth(0)).toContainText("Weaving and sewing");
});

test("Reuse for another grade on the shelf says why", async ({ page }) => {
  await page.goto("/#/classwork");
  await expect(path(page)).toHaveText("All folders");
  await page.keyboard.press("Shift+R");
  await expect(page.locator(".toolbar-status")).toContainText("Go to a folder’s cover first");
});
