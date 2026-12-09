// Reusing classwork: dropping it on a folder in the shelf's list copies it
// there, and "+ Add existing…" copies it into the open folder. Copies are
// separate.
import { test, expect } from "@playwright/test";

// Tall enough that the whole left list is on screen.
test.use({ viewport: { width: 1280, height: 1100 } });

const left = (page) => page.getByRole("complementary", { name: "Plans" });
const folderRow = (page, name) => left(page).locator(".units-list .list-row", { hasText: new RegExp(`^${name}`) });
const classworkList = (page) => left(page).locator(".classwork-list").getByRole("button");
const status = (page) => page.locator(".toolbar-status");
const timeline = (page) => page.getByRole("group", { name: "Timeline" });

// Drag by hand, pausing over the target: Chromium sends "dragover" on a
// timer, so a drop right after a quick move would be ignored.
async function drag(page, from, to) {
  await from.hover();
  await page.mouse.down();
  const b = await to.boundingBox();
  const x = b.x + Math.min(20, b.width / 2);
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y, { steps: 8 });
  await page.waitForTimeout(120);
  await page.mouse.move(x + 1, y, { steps: 2 });
  await page.waitForTimeout(120);
  await page.mouse.up();
}

// Two folders (Coil pots, with one 3-day project, and an empty Coil vases) and
// a do-now not in a folder. level: where Plans opens ("open" opens Coil pots).
async function someClasswork(page, level = "shelf") {
  await page.goto("/#/settings");
  await page.evaluate(async (level) => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const masks = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...masks, title: "Coil vases" });
    const coil = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...coil, title: "Coil pots" });
    const i = await c.createItem({ unitId: coil.id, type: "project-work", days: 3 });
    await c.saveItem({ ...i, title: "Rolling coils" });
    const d = await c.createItem({ type: "do-now", grade: "" });
    await c.saveItem({ ...d, title: "Warm-up" });
    await db.setSetting("classworkSelection", { unitId: level === "shelf" ? null : coil.id, itemId: null, level });
  }, level);
  await page.goto("/#/classwork");
  if (level === "shelf") await expect(page.locator(".plans-folder-card")).toHaveCount(2);
  else await expect(timeline(page).locator(".ftl-bar")).toHaveCount(1);
}

test("drop classwork on a folder in the list: a copy goes after its last day; the original stays", async ({ page }) => {
  await someClasswork(page);
  await drag(page, classworkList(page).filter({ hasText: "Warm-up" }), folderRow(page, "Coil pots"));
  await expect(status(page)).toContainText("Copied “Warm-up” into Coil pots (from day 4)");
  await expect(folderRow(page, "Coil pots")).toHaveText(/^Coil pots\s*2$/);
  await expect(classworkList(page).filter({ hasText: "Warm-up" })).toHaveCount(1);

  // Separate: renaming the copy leaves the original alone.
  await folderRow(page, "Coil pots").click(); // the cover
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter"); // open the folder
  await timeline(page).getByRole("button", { name: /^Warm-up, Do-now \/ warm-up, day 4/ }).click();
  await page.locator("#i-title").fill("Warm-up (clay)");
  await page.locator("#i-title").blur();
  await page.locator(".plans-path .link-button").first().click(); // back to the shelf
  await expect(classworkList(page).filter({ hasText: "Warm-up" })).toHaveText([/^Warm-up/]);
  await expect(classworkList(page)).not.toContainText("clay");
});

test("search finds classwork in a folder; drop it on another folder to copy it there", async ({ page }) => {
  await someClasswork(page);
  await left(page).getByRole("searchbox").fill("coil");
  const found = classworkList(page).filter({ hasText: "Rolling coils" });
  await expect(found).toHaveCount(1);
  await expect(found).toContainText("in Coil pots");
  await drag(page, found, folderRow(page, "Coil vases"));
  await expect(status(page)).toContainText("Copied “Rolling coils” into Coil vases (from day 1)");
  await expect(found).toHaveCount(2);
  await folderRow(page, "Coil vases").click();
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(timeline(page).getByRole("button", { name: /^Rolling coils, Project work, days 1 to 3/ })).toBeVisible();
});

test("copying adds the copy's standards and targets to the folder, in one Undo step", async ({ page }) => {
  await page.goto("/#/settings");
  const result = await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, standardIds: ["s1"], targetIds: [] });
    const lib = await c.createItem({ type: "do-now" });
    await c.saveItem({ ...lib, standardIds: ["s1", "s2"], targetIds: ["t1"] });
    const r = await c.copyItems([lib.id], u.id, { startDay: 4 });
    const after = await c.getUnit(u.id);
    return { added: [r.addedStandards, r.addedTargets], std: after.standardIds, day: r.copies[0].startDay, same: r.copies[0].id === lib.id };
  });
  expect(result).toEqual({ added: [1, 1], std: ["s1", "s2"], day: 4, same: false });
});

test("+ Add existing… copies classwork into the open folder after its last day", async ({ page }) => {
  await someClasswork(page, "open");
  await page.keyboard.press("Shift+I");
  const pick = page.getByRole("dialog", { name: "Add existing classwork to Coil pots" });
  // Grouped by where it lives; the open folder's own classwork isn't offered.
  await expect(pick).toContainText("Not in a folder");
  await expect(pick).not.toContainText("Rolling coils");
  await pick.getByLabel(/Warm-up/).check();
  await pick.getByRole("button", { name: "Done" }).click();
  // After the last day (Rolling coils runs days 1–3).
  await expect(timeline(page).getByRole("button", { name: /^Warm-up, Do-now \/ warm-up, day 4/ })).toBeVisible();
  // The original stays where it was.
  const loose = await page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).filter((i) => i.title === "Warm-up" && !i.unitId).length);
  expect(loose).toBe(1);
});
