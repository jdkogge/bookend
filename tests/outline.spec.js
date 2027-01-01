import { test, expect } from "@playwright/test";
import { undoKey } from "./helpers.js";

// The outline on an open folder's timeline: an optional first draft of its
// days. "City maps" is empty; its cover isn't needed here.
async function setup(page, { classwork = false } = {}) {
  await page.goto("/#/calendar");
  await page.evaluate(async (classwork) => {
    const w = await import("/src/data/classwork.js");
    const { setSetting } = await import("/src/data/db.js");
    const u = await w.createUnit({ title: "City maps", grade: "4" });
    if (classwork) await w.createItem({ unitId: u.id, title: "Reading a map", startDay: 1, days: 2 });
    await setSetting("classworkSelection", { unitId: u.id, level: "open" });
  }, classwork);
  await page.goto("/#/classwork");
  await expect(page.locator(".plans-open")).toBeVisible();
}
const saved = (page) =>
  page.evaluate(async () => ((await (await import("/src/data/classwork.js")).listUnits())[0].outline ?? []).map((p) => `${p.name} ${p.start}+${p.days}`));
const classwork = (page) =>
  page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).map((i) => `${i.title} ${i.startDay}+${i.days}`));
const timeline = (page) => page.getByRole("group", { name: "Timeline" });
const part = (page, name) => timeline(page).getByRole("button", { name: new RegExp(`^Outline: ${name},`) });
const toggle = (page) => page.locator(".plans-open-head").getByRole("button", { name: /^Outline/ });
const status = (page) => page.locator(".toolbar-status");
const nameBox = (page) => page.getByRole("searchbox", { name: "Outline part" });

// Where something is (asked again if the timeline was just being redrawn).
async function boxOf(locator) {
  let box = null;
  await expect.poll(async () => Boolean((box = await locator.boundingBox()))).toBe(true);
  return box;
}

// Drag from one day's column to another, at the height of `row`.
async function dragDays(page, from, to, row = page.locator('.ftl-quick[data-type="outline"]')) {
  const x = async (day) => {
    const b = await boxOf(page.locator(".ftl-day").nth(day - 1));
    return b.x + b.width / 2;
  };
  const r = await boxOf(row);
  const y = r.y + r.height / 2;
  await page.mouse.move(await x(from), y);
  await page.mouse.down();
  await page.mouse.move(await x(to), y, { steps: 6 });
  await page.mouse.up();
}

test("outline by mouse, in an empty folder: draw, name, move, lengthen, hide and keep", async ({ page }) => {
  await setup(page);
  await expect(timeline(page)).toHaveCount(0);
  await toggle(page).click();
  await expect(timeline(page)).toContainText("Drag across days");

  await dragDays(page, 1, 3);
  await nameBox(page).fill("Research");
  await nameBox(page).press("Enter");
  await expect(part(page, "Research")).toBeFocused();
  await expect.poll(() => saved(page)).toEqual(["Research 1+3"]);

  // Drawn back over a neighbor, a part stops there. Clicking away keeps the name.
  await dragDays(page, 6, 2);
  await nameBox(page).fill("Draw it");
  await page.locator(".plans-open-head h1").click();
  await expect(nameBox(page)).toHaveCount(0);
  await expect.poll(() => saved(page)).toEqual(["Research 1+3", "Draw it 4+3"]);
  await expect(page.locator(".plans-open-head")).toContainText("6 outlined · no classwork yet");

  // A part dragged onto an earlier one says what's in the way.
  await dragDays(page, 4, 2);
  await expect(status(page)).toContainText("“Research” is in the way");
  await dragDays(page, 4, 8);
  await expect.poll(() => saved(page)).toEqual(["Research 1+3", "Draw it 8+3"]);

  // The right edge: longer slides the later part along.
  const grip = await boxOf(part(page, "Research").locator(".ftl-grip"));
  const day = await boxOf(page.locator(".ftl-day").first());
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 5);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + day.width * 6, grip.y + 5, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => saved(page)).toEqual(["Research 1+9", "Draw it 10+3"]);

  // Double-click renames.
  await part(page, "Draw it").dblclick();
  await nameBox(page).fill("Draw the map");
  await nameBox(page).press("Enter");
  await expect.poll(() => saved(page)).toEqual(["Research 1+9", "Draw the map 10+3"]);

  // Hidden, it's kept, also after opening the app again.
  await toggle(page).click();
  await expect(timeline(page)).toHaveCount(0);
  await expect(status(page)).toContainText("kept");
  await expect(page.locator(".plans-open-head")).not.toContainText("outlined");
  await toggle(page).click();
  await page.reload();
  await expect(part(page, "Draw the map")).toBeVisible();
});

test("outline by keyboard: add, name, move, classwork from a part, delete, Undo; nothing else changes", async ({ page }) => {
  await setup(page, { classwork: true });
  await page.keyboard.press("a");
  await nameBox(page).pressSequentially("Research");
  await page.keyboard.press("Enter");
  await expect(part(page, "Research")).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("a");
  await nameBox(page).pressSequentially("Make the map");
  await page.keyboard.press("Escape");
  await expect(part(page, "Make the map")).toBeFocused();
  await expect.poll(() => saved(page)).toEqual(["Research 1+3", "Make the map 4+1"]);

  await page.keyboard.press("ArrowLeft");
  await expect(status(page)).toContainText("in the way");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  await expect(part(page, "Research")).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => saved(page)).toEqual(["Research 1+5", "Make the map 6+1"]);
  // One step each.
  await page.keyboard.press(undoKey);
  await expect.poll(() => saved(page)).toEqual(["Research 1+4", "Make the map 5+1"]);

  // The classwork and the folder's days didn't move.
  expect(await classwork(page)).toEqual(["Reading a map 1+2"]);
  await expect(page.locator(".plans-open-head")).toContainText("2 class days · 5 outlined");

  await part(page, "Research").click();
  await page.locator("#right-panel-body").getByRole("button", { name: /Make classwork/ }).click();
  await expect.poll(async () => (await classwork(page)).sort()).toEqual(["Reading a map 1+2", "Research 1+4"]);
  await expect(timeline(page).getByRole("button", { name: /^Research, .*days 1 to 4/ })).toHaveAttribute("aria-pressed", "true");
  await expect(part(page, "Research")).toHaveAttribute("aria-pressed", "false");

  await part(page, "Make the map").click();
  await page.keyboard.press("Backspace");
  await expect.poll(() => saved(page)).toEqual(["Research 1+4"]);
  await page.keyboard.press(undoKey);
  await expect.poll(() => saved(page)).toEqual(["Research 1+4", "Make the map 5+1"]);
  await page.keyboard.press("u");
  await expect(part(page, "Research")).toHaveCount(0);
});

test("leaving the folder while naming a part keeps it", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("a");
  await nameBox(page).fill("Research");
  await page.getByRole("button", { name: /^Close folder/ }).click();
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect.poll(() => saved(page)).toEqual(["Research 1+1"]);
  await page.locator("#u-title").fill("Maps of the city");
  await page.locator("#u-title").blur();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].title)).toBe("Maps of the city");
  expect(await saved(page)).toEqual(["Research 1+1"]);
});

test("a part's description: typed in the right panel, kept when it moves, and the notes of classwork made from it", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("a");
  await nameBox(page).fill("Research");
  await page.keyboard.press("Enter");
  const description = page.getByRole("textbox", { name: "Description" });
  const savedText = () => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].outline[0].description);
  await description.click();
  await page.keyboard.type("Look at old maps.");
  await expect.poll(savedText).toBe("Look at old maps.");
  // Saving doesn't take the box away: typing goes on in it.
  await page.waitForTimeout(300);
  await expect(description).toBeFocused();
  await page.keyboard.type(" Take notes.");
  await page.locator("#right-panel-body").getByRole("button", { name: /^Longer/ }).click();
  await expect.poll(() => saved(page)).toEqual(["Research 1+2"]);
  await expect(description).toHaveValue("Look at old maps. Take notes.");

  await page.locator("#right-panel-body").getByRole("button", { name: /^Rename/ }).click();
  await nameBox(page).fill("Map research");
  await page.keyboard.press("Enter");
  await expect.poll(() => saved(page)).toEqual(["Map research 1+2"]);
  await page.reload();
  await part(page, "Map research").click();
  await expect(description).toHaveValue("Look at old maps. Take notes.");

  await page.locator("#right-panel-body").getByRole("button", { name: /Make classwork/ }).click();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).map((i) => i.notes))).toEqual(["Look at old maps. Take notes."]);
});

test("a part's title can be changed in the right panel, and the timeline follows", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("a");
  await nameBox(page).fill("Research");
  await page.keyboard.press("Enter");
  const title = page.locator("#right-panel-body").getByRole("searchbox", { name: "Title" });
  await expect(title).toHaveValue("Research");
  await title.fill("Map");
  await expect(part(page, "Map")).toBeVisible();
  await expect.poll(() => saved(page)).toEqual(["Map 1+1"]);
  // Saving doesn't take the box away: typing goes on in it.
  await page.waitForTimeout(300);
  await expect(title).toBeFocused();
  await page.keyboard.type(" research");
  await page.keyboard.press("Enter");
  await expect(part(page, "Map research")).toBeFocused();
  await expect.poll(() => saved(page)).toEqual(["Map research 1+1"]);
  await page.reload();
  await part(page, "Map research").click();
  await expect(title).toHaveValue("Map research");

  await title.fill("Old maps");
  await page.keyboard.press("Enter");
  await expect.poll(() => saved(page)).toEqual(["Old maps 1+1"]);
  await page.keyboard.press(undoKey);
  await expect(part(page, "Map research")).toBeVisible();
  expect(await saved(page)).toEqual(["Map research 1+1"]);
});
