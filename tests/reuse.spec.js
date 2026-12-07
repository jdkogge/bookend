// Reusing classwork: dragging copies it into a unit's timeline, into
// another unit, or into the library. Copies are separate.
import { test, expect } from "@playwright/test";

// Tall enough that the left list and the timeline are both on screen.
test.use({ viewport: { width: 1280, height: 1100 } });

const left = (page) => page.getByRole("complementary", { name: "Classwork" });
const tree = (page) => page.getByRole("navigation", { name: "Views and folders" });
const unitsList = (page) => left(page).locator(".units-list").getByRole("button");
const classworkList = (page) => left(page).locator(".classwork-list").getByRole("button");
const noUnitList = (page) => classworkList(page).filter({ hasText: "no unit" });
const source = (page, name) => tree(page).getByRole("button", { name: new RegExp(`^(Smart folder: )?${name}`) });
const labels = (page) => page.locator(".timeline-label");
const status = (page) => page.locator(".toolbar-status");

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

// Two units (Coil pots open, with one 3-day item) and a library do-now.
async function someClasswork(page) {
  await page.goto("/#/settings");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const masks = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...masks, title: "Masks" });
    const coil = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...coil, title: "Coil pots", createdAt: new Date(Date.now() + 1000).toISOString() });
    const i = await c.createItem({ unitId: coil.id, type: "project-work", days: 3 });
    await c.saveItem({ ...i, title: "Rolling coils" });
    const d = await c.createItem({ type: "do-now", grade: "" });
    await c.saveItem({ ...d, title: "Warm-up" });
  });
  await page.goto("/#/classwork");
  await expect(page.getByRole("heading", { name: "Coil pots", level: 1 })).toBeVisible();
  await expect(labels(page)).toHaveCount(1);
}

test("drag library classwork onto a day of the timeline: a copy lands there; the library keeps its own", async ({ page }) => {
  await someClasswork(page);
  await drag(page, noUnitList(page).filter({ hasText: "Warm-up" }), page.locator(".timeline-day").nth(1)); // D2
  await expect(labels(page)).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Warm-up, Do-now \/ warm-up, day 2/ })).toBeVisible();
  await expect(status(page)).toContainText("Copied “Warm-up” onto day 2");
  await expect(noUnitList(page)).toHaveCount(1);
  // Separate: renaming the copy leaves the library's alone.
  await page.locator("#i-title").fill("Warm-up (clay)");
  await expect(noUnitList(page).filter({ hasText: "Warm-up" })).toHaveText(/^Warm-up/);
  await expect(noUnitList(page)).not.toContainText("clay");
});

test("drag timeline classwork onto another unit in the list to copy it there", async ({ page }) => {
  await someClasswork(page);
  await drag(page, labels(page).first(), unitsList(page).filter({ hasText: "Masks" }));
  await expect(status(page)).toContainText("Copied “Rolling coils” into Masks (from day 1)");
  await unitsList(page).filter({ hasText: "Masks" }).click();
  await expect(page.getByRole("button", { name: /^Rolling coils, Project work, days 1 to 3/ })).toBeVisible();
  // A drop onto its own unit does nothing.
  await drag(page, labels(page).first(), unitsList(page).filter({ hasText: "Masks" }));
  await expect(labels(page)).toHaveCount(1);
});

test("the Classwork list holds every piece of classwork; drop one anywhere in a new unit's Timeline section", async ({ page, browserName }) => {
  // Since Plans got the Print slips… toolbar button (2026-12-07), WebKit's
  // test driver never starts this drag (only mousedown arrives). The drop
  // works by hand in Safari, so it's skipped there and still runs in Chromium.
  test.fixme(browserName === "webkit", "WebKit's driver doesn't start this drag; works by hand in Safari");
  await someClasswork(page);
  // In a unit or not, it's all listed (and says where it lives).
  await expect(classworkList(page)).toHaveText([/Warm-up.*no unit/, /Rolling coils.*in Coil pots/]);
  // A new, empty unit: the drop lands even off the "No classwork yet" line.
  await page.keyboard.press("n");
  await page.locator("#u-title").fill("Slab boxes");
  await expect(page.locator(".timeline-empty")).toBeVisible();
  await page.locator("#u-timeline").scrollIntoViewIfNeeded(); // the mouse only reaches what's on screen
  await drag(page, classworkList(page).filter({ hasText: "Rolling coils" }), page.locator("#u-timeline"));
  await expect(page.getByRole("button", { name: /^Rolling coils, Project work, days 1 to 3/ })).toBeVisible();
  await expect(status(page)).toContainText("Copied “Rolling coils” onto day 1");
  await expect(classworkList(page).filter({ hasText: "Rolling coils" })).toHaveCount(2);
});

test("copying adds the copy's standards and targets to the unit, in one Undo step", async ({ page }) => {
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

test("dragging folder classwork with a unit open: a strip at the bottom takes it out; the timeline takes a copy", async ({ page }) => {
  await someClasswork(page);
  await page.getByRole("button", { name: "+ Folder" }).click();
  await page.getByRole("dialog", { name: "New folder" }).getByLabel("Name").fill("Warm-ups");
  await page.getByRole("dialog", { name: "New folder" }).getByRole("button", { name: "Create folder" }).click();
  await drag(page, noUnitList(page).filter({ hasText: "Warm-up" }), source(page, "Warm-ups"));
  await expect(source(page, "Warm-ups")).toContainText("1");
  await source(page, "Warm-ups").click();
  await unitsList(page).first().waitFor({ state: "detached" }).catch(() => {});
  const inFolder = left(page).locator(".classwork-list").getByRole("button", { name: /Warm-up/ });

  // Picked up by hand (the strip appears once the drag starts).
  const pickUp = async () => {
    await inFolder.hover();
    await page.mouse.down();
    const box = await page.locator(".builder").boundingBox();
    await page.mouse.move(box.x + 40, box.y + 40, { steps: 5 });
    await expect(page.locator(".center-drop.is-strip")).toBeVisible();
    const zone = await page.locator(".center-drop").boundingBox();
    expect(Math.round(zone.y + zone.height)).toBe(page.viewportSize().height);
    expect(zone.height).toBeLessThan(120);
    return zone;
  };
  // Onto the timeline: a copy (the folder keeps the library one).
  await pickUp();
  const day = await page.locator(".timeline-day").nth(2).boundingBox();
  await page.mouse.move(day.x + day.width / 2, day.y + day.height / 2, { steps: 5 });
  await page.waitForTimeout(120);
  await page.mouse.move(day.x + day.width / 2 + 1, day.y + day.height / 2, { steps: 2 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await expect(labels(page)).toHaveCount(2);
  await expect(source(page, "Warm-ups")).toContainText("1");
  // Onto the strip: out of the folder.
  const zone = await pickUp();
  await page.mouse.move(zone.x + zone.width / 2, zone.y + zone.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect(source(page, "Warm-ups")).toContainText("0");
});

test("+ Add classwork asks: make new, or add a copy of existing classwork", async ({ page }) => {
  await someClasswork(page);
  await page.getByRole("heading", { name: "Coil pots", level: 1 }).click();
  await page.keyboard.press("i");
  const choose = page.getByRole("dialog", { name: "Add classwork to Coil pots" });
  await expect(choose.getByRole("button", { name: "Make new…" })).toBeFocused();
  await choose.getByRole("button", { name: "Add existing…" }).click();
  const pick = page.getByRole("dialog", { name: "Add existing classwork" });
  // Grouped by where it lives; the open unit's own classwork isn't offered.
  await expect(pick).toContainText("Not in a unit");
  await expect(pick).not.toContainText("Rolling coils");
  await pick.getByLabel(/Warm-up/).check();
  await pick.getByRole("button", { name: "Done" }).click();
  // After the last day (Rolling coils runs days 1–3).
  await expect(page.getByRole("button", { name: /^Warm-up, Do-now \/ warm-up, day 4/ })).toBeVisible();
  await expect(noUnitList(page)).toHaveCount(1);
  // Make new still opens a new item, as before.
  await page.keyboard.press("Escape");
  await page.getByRole("heading", { name: "Coil pots", level: 1 }).click();
  await page.keyboard.press("i");
  await choose.getByRole("button", { name: "Make new…" }).click();
  await expect(labels(page)).toHaveCount(3);
});
