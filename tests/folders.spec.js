import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
const left = (page) => page.getByRole("complementary", { name: "Plans" });
// Shelves in Plans (stored as "folders"; a folder on screen is a unit).
const tree = (page) => page.getByRole("navigation", { name: "Shelves" });
const unitsList = (page) => left(page).locator(".units-list").getByRole("button");
// Classwork not in a folder (while searching, the list also shows classwork in folders, "in …").
const standaloneList = (page) => left(page).locator(".classwork-list").getByRole("button").filter({ hasText: "not in a folder" });
const source = (page, name) => tree(page).getByRole("button", { name: new RegExp(`^(Smart shelf: )?${name}`) });
const showAll = (page) => source(page, "All folders").click();
// Select folders in the list without going to their covers: ⌘/Ctrl-click.
const pick = (button) => button.click({ modifiers: ["ControlOrMeta"] });

// Three folders (two 5th grade, one 3rd) and a do-now not in a folder.
async function someClasswork(page) {
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(SETUP);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 12 classes/)).toBeVisible();
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const sg = await import("/src/data/scheduling.js");
    const cl = await import("/src/data/classes.js");
    const mk = async (title, grade, type) => {
      const u = await c.createUnit({ grade });
      await c.saveUnit({ ...u, title });
      const i = await c.createItem({ unitId: u.id, type, days: 3 });
      await c.saveItem({ ...i, title: `${title} work` });
      return u;
    };
    const coil = await mk("Coil pots", "5", "project-work");
    await mk("Masks", "5", "critique");
    await mk("Color wheel", "3", "lesson");
    const d = await c.createItem({ type: "do-now", grade: "5" });
    await c.saveItem({ ...d, title: "Warm-up" });
    const k = (await cl.listClasses()).find((x) => x.name === "Test Class 06");
    await sg.scheduleUnit(coil.id, [{ classId: k.id, date: "2026-12-01" }]);
  });
  await page.goto("/#/classwork");
  await expect(unitsList(page)).toHaveCount(3);
}

test("built-in shelves and the filter bar narrow the list", async ({ page }) => {
  await someClasswork(page);
  // All folders is chosen to start; it counts folders, and also lists
  // the classwork not in a folder.
  await expect(source(page, "All folders")).toHaveAttribute("aria-pressed", "true");
  await expect(source(page, "All folders")).toContainText("3");
  await expect(standaloneList(page)).toHaveText([/Warm-up/]);
  await expect(page.locator(".plans-folder-card")).toHaveCount(3);
  await expect(page.locator(".plans-loose")).toContainText("Not in a folder (1)");
  await source(page, "Scheduled this week").click();
  await expect(unitsList(page)).toHaveText([/Coil pots/]);
  await expect(page.locator(".plans-folder-card")).toHaveCount(1);
  await expect(page.locator(".plans-path-line")).toHaveText("Scheduled this week");
  await source(page, "Not scheduled").click();
  await expect(unitsList(page)).toHaveCount(2);
  // The chosen built-in shelf again: back to All folders.
  await source(page, "Not scheduled").click();
  await expect(source(page, "All folders")).toHaveAttribute("aria-pressed", "true");

  await left(page).getByRole("button", { name: "Filter" }).click();
  await left(page).getByLabel("Grade").selectOption({ label: "5th grade" });
  await expect(unitsList(page)).toHaveText([/Coil pots|Masks/, /Coil pots|Masks/]);
  await expect(page.locator(".plans-folder-card")).toHaveCount(2);
  await left(page).getByLabel("Type").selectOption({ label: "Critique" });
  await expect(unitsList(page)).toHaveText([/Masks/]);
  await expect(left(page).getByRole("button", { name: "Filter · 2" })).toBeVisible();
  await left(page).getByRole("button", { name: "Clear filters" }).click();
  await expect(unitsList(page)).toHaveCount(3);

  // Searching finds classwork inside folders too.
  await left(page).getByLabel("Search classwork").fill("masks work");
  await expect(left(page).locator(".classwork-list").getByRole("button")).toHaveText([/Masks work.*in Masks/]);
  await left(page).locator(".classwork-list").getByRole("button").click();
  await expect(page.locator(".plans-path-line")).toHaveText("All folders ▸ Masks ▸ Masks work");
  await expect(page.locator(".timeline-label").first()).toHaveAttribute("aria-pressed", "true");
});

test("the Grade filter and rule include classwork whose range covers that grade", async ({ page }) => {
  await someClasswork(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const u = (await c.listUnits()).find((x) => x.title === "Color wheel");
    await c.saveUnit({ ...u, gradeTo: "5" });
  });
  await page.reload();
  await expect(left(page).getByText("3rd–5th grade")).toBeVisible();
  await left(page).getByRole("button", { name: "Filter" }).click();
  await left(page).getByLabel("Grade").selectOption({ label: "5th grade" });
  await expect(unitsList(page)).toHaveCount(3);
  await left(page).getByLabel("Grade").selectOption({ label: "4th grade" });
  await expect(unitsList(page)).toHaveText([/Color wheel/]);
});

test("grade bands: a Band filter and a \"Grade band is\" rule; lists name the band", async ({ page }) => {
  await someClasswork(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const b = await import("/src/data/grade-bands.js");
    const band = await b.addBand();
    await b.updateBand(band.id, { name: "Upper", from: "3", to: "5" });
    const units = await c.listUnits();
    const wheel = units.find((x) => x.title === "Color wheel");
    await c.saveUnit({ ...wheel, gradeTo: "5" });
    const masks = units.find((x) => x.title === "Masks");
    await c.saveUnit({ ...masks, gradeTo: "6" }); // 5th–6th: not inside Upper
  });
  await page.reload();
  await expect(left(page).getByText("Upper · 3rd–5th grade")).toBeVisible();

  await left(page).getByRole("button", { name: "Filter" }).click();
  await left(page).getByLabel("Band").selectOption({ label: "Upper" });
  await expect(unitsList(page)).toHaveCount(2); // Coil pots (5th), Color wheel (3rd–5th)
  await expect(standaloneList(page)).toHaveText([/Warm-up/]);
  await left(page).getByRole("button", { name: "Clear filters" }).click();
  await expect(unitsList(page)).toHaveCount(3);

  await tree(page).getByRole("button", { name: "+ Smart shelf" }).click();
  const dialog = page.getByRole("dialog", { name: "New smart shelf" });
  await dialog.getByLabel("Name").fill("Upper grades");
  await dialog.getByLabel("Rule 1 field").selectOption({ label: "Grade band is" });
  await dialog.getByLabel("Rule 1 value").selectOption({ label: "Upper" });
  await expect(dialog.getByRole("status")).toHaveText("3 match right now.");
  await dialog.getByRole("button", { name: "Make smart shelf" }).click();
  await expect(unitsList(page)).toHaveText([/Coil pots|Color wheel/, /Coil pots|Color wheel/]);
});

test("shelves: a folder can be on several; taking it off a shelf doesn't delete it", async ({ page }) => {
  await someClasswork(page);
  await tree(page).getByRole("button", { name: "+ Shelf", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "New shelf" });
  await dialog.getByLabel("Name").fill("Clay");
  await dialog.getByRole("button", { name: "Make shelf" }).click();
  // An empty new shelf isn't chosen: the folders stay in view to drag onto it.
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "false");
  await expect(unitsList(page)).toHaveCount(3);

  // Select two folders, then F to put them on Clay.
  await pick(unitsList(page).filter({ hasText: "Coil pots" }));
  await pick(unitsList(page).filter({ hasText: "Masks" }));
  await expect(page.locator(".plans-folder-card.is-selected")).toHaveCount(2);
  await page.keyboard.press("f");
  const picker = page.getByRole("dialog", { name: "Put these 2 on shelves" });
  await picker.getByLabel("Clay").check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(source(page, "Clay")).toContainText("2");

  // A second shelf can hold the same folder.
  await page.keyboard.press("Escape"); // nothing selected (a new shelf takes in what's selected)
  await tree(page).getByRole("button", { name: "+ Shelf", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "New shelf" });
  await dialog.getByLabel("Name").fill("Favorites");
  await dialog.getByRole("button", { name: "Make shelf" }).click();
  await pick(unitsList(page).filter({ hasText: "Coil pots" }));
  await page.keyboard.press("f");
  await page.getByRole("dialog").getByLabel("Favorites").check();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await expect(source(page, "Favorites")).toContainText("1");
  await expect(source(page, "Clay")).toContainText("2");

  // The cover lists its shelves.
  await showAll(page);
  await unitsList(page).filter({ hasText: "Coil pots" }).click();
  await expect(page.locator(".cover-written")).toContainText("Clay, Favorites");
  await page.keyboard.press("m");

  // On a shelf, Delete takes it off the shelf only.
  await source(page, "Clay").click();
  await pick(unitsList(page).filter({ hasText: "Masks" }));
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: "Take it off Clay?" }).getByRole("button", { name: "Take off the shelf" }).click();
  await expect(unitsList(page)).toHaveText([/Coil pots/]);
  await showAll(page);
  await expect(unitsList(page)).toHaveCount(3);
});

test("smart shelves fill themselves from rules and keep up", async ({ page }) => {
  await someClasswork(page);
  await tree(page).getByRole("button", { name: "+ Smart shelf" }).click();
  const dialog = page.getByRole("dialog", { name: "New smart shelf" });
  await dialog.getByLabel("Name").fill("5th grade, not scheduled");
  await dialog.getByLabel("Rule 1 value").selectOption({ label: "5th grade" });
  await dialog.getByRole("button", { name: "+ Add rule" }).click();
  await dialog.getByLabel("Rule 2 field").selectOption({ label: "Scheduled" });
  await dialog.getByLabel("Rule 2 value").selectOption({ label: "for no class yet" });
  await expect(dialog.getByRole("status")).toHaveText("2 match right now."); // Masks + the do-now
  await dialog.getByRole("button", { name: "Make smart shelf" }).click();

  await expect(source(page, "5th grade, not scheduled")).toHaveAttribute("aria-pressed", "true");
  await expect(source(page, "5th grade, not scheduled")).toContainText("◇");
  await expect(unitsList(page)).toHaveText([/Masks/]);
  await expect(standaloneList(page)).toHaveText([/Warm-up/]);

  // Scheduling Masks takes it off automatically.
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const sg = await import("/src/data/scheduling.js");
    const cl = await import("/src/data/classes.js");
    const masks = (await c.listUnits()).find((u) => u.title === "Masks");
    const k = (await cl.listClasses())[0];
    await sg.scheduleUnit(masks.id, [{ classId: k.id, date: "2026-12-07" }]);
  });
  await expect(unitsList(page)).toHaveCount(0);

  // "Any" matching, and a text rule.
  await tree(page).getByRole("button", { name: "+ Smart shelf" }).click();
  const d2 = page.getByRole("dialog", { name: "New smart shelf" });
  await d2.getByLabel("Name").fill("Clay or masks");
  await d2.getByLabel("Match").selectOption("any");
  await d2.getByLabel("Rule 1 field").selectOption({ label: "Title, objective, or notes contain" });
  await d2.getByLabel("Rule 1 value").fill("coil");
  await d2.getByRole("button", { name: "+ Add rule" }).click();
  await d2.getByLabel("Rule 2 field").selectOption({ label: "Has classwork of type" });
  await d2.getByLabel("Rule 2 value").selectOption({ label: "Critique" });
  await d2.getByRole("button", { name: "Make smart shelf" }).click();
  await expect(unitsList(page)).toHaveText([/Coil pots|Masks/, /Coil pots|Masks/]);
});

test("older data with folder groups: the groups are skipped, their shelves stay", async ({ page }) => {
  await someClasswork(page);
  await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    await db.put("folders", { id: "g1", kind: "group", name: "SY27", createdAt: "2026-01-01" });
    await db.put("folders", { id: "f1", kind: "folder", name: "Clay", parentId: "g1", members: [], createdAt: "2026-01-01" });
  });
  await page.reload();
  await expect(source(page, "Clay")).toBeVisible();
  await expect(tree(page).getByRole("button", { name: /SY27/ })).toHaveCount(0);
  await expect(tree(page).getByRole("button", { name: "+ Group" })).toHaveCount(0);
});

test("dragging folders onto a shelf puts them on it", async ({ page }) => {
  await someClasswork(page);
  await page.evaluate(async () => {
    const f = await import("/src/data/folders.js");
    await f.saveFolder({ kind: "folder", name: "Clay", members: [] });
  });
  await expect(source(page, "Clay")).toBeVisible();
  await unitsList(page).filter({ hasText: "Coil pots" }).dragTo(source(page, "Clay"));
  await expect(source(page, "Clay")).toContainText("1");
});

test("double-click a shelf to edit it; built-in shelves can't be edited", async ({ page }) => {
  await someClasswork(page);
  await expect(left(page).locator(".source-name")).toHaveText("Showing: All folders");
  await source(page, "Not scheduled").click();
  await expect(left(page).locator(".source-name")).toContainText("Not scheduled");
  await source(page, "Not scheduled").dblclick();
  await expect(page.locator(".toolbar-status")).toContainText("built in");
  await makeFolder(page, "Clay");
  await source(page, "Clay").dblclick();
  await expect(page.getByRole("dialog", { name: "Edit shelf" })).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel("Name")).toHaveValue("Clay");
});

async function makeFolder(page, name) {
  await tree(page).getByRole("button", { name: "+ Shelf", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New shelf" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Make shelf" }).click();
  await expect(source(page, name)).toBeVisible();
}

test("folded away or clicked off means the shelf isn't selected", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "true");
  // Folding Shelves lets go of Clay: back to All folders.
  await tree(page).getByRole("button", { name: /^Shelves/ }).click();
  await tree(page).getByRole("button", { name: /^Shelves/ }).click();
  await expect(source(page, "All folders")).toHaveAttribute("aria-pressed", "true");
  // Empty space in the left panel lets go too.
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "true");
  await tree(page).locator(".folder-heading").dispatchEvent("pointerdown"); // beside "Shelves", not on it
  await expect(source(page, "All folders")).toHaveAttribute("aria-pressed", "true");
});

test("classwork in a folder: F puts it on a shelf, where it's listed from its folder", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await unitsList(page).filter({ hasText: "Masks" }).click();
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter"); // open the folder
  await page.locator(".timeline-label").first().click();
  await page.keyboard.press("f");
  const picker = page.getByRole("dialog", { name: /^Put “.*” on shelves$/ });
  await picker.getByLabel("Clay").check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(picker).toBeHidden();
  await page.keyboard.press("m");
  await expect(source(page, "Clay")).toContainText("1");
  // On the shelf, it's listed "in Masks"; clicking it opens the folder with it selected.
  await source(page, "Clay").click();
  const fromUnits = left(page).locator(".classwork-list").getByRole("button").filter({ hasText: "· in " });
  await expect(fromUnits).toHaveText([/Masks work.*in Masks/]);
  await fromUnits.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masks");
  await expect(page.locator(".plans-path-line")).toHaveText("Clay ▸ Masks ▸ Masks work");
  await expect(page.locator(".timeline-label").first()).toHaveAttribute("aria-pressed", "true");
});

test("drag shelves to reorder them; shelves and smart shelves each sit together", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Zebra");
  await makeFolder(page, "Apple");
  await page.evaluate(async () => {
    const f = await import("/src/data/folders.js");
    await f.saveFolder({ kind: "smart", name: "Aardvark", rules: { match: "all", conditions: [{ field: "grade", value: "5" }] }, createdAt: "2026-01-01" });
  });
  // The teacher's own, after the three built in.
  const rows = async () => (await tree(page).locator(".folder-row .folder-name").allTextContents()).slice(3);
  // Shelves first, then smart shelves.
  await expect.poll(rows).toEqual([expect.stringContaining("Apple"), expect.stringContaining("Zebra"), expect.stringContaining("Aardvark")]);
  await source(page, "Zebra").dragTo(source(page, "Apple"));
  await expect.poll(rows).toEqual([expect.stringContaining("Zebra"), expect.stringContaining("Apple"), expect.stringContaining("Aardvark")]);
  // A shelf can't go among smart shelves.
  await source(page, "Zebra").dragTo(source(page, "Aardvark"));
  await expect.poll(rows).toEqual([expect.stringContaining("Zebra"), expect.stringContaining("Apple"), expect.stringContaining("Aardvark")]);
  // Onto the Shelves heading: to the end of its kind.
  await source(page, "Zebra").dragTo(tree(page).getByRole("button", { name: /^Shelves/ }));
  await expect.poll(rows).toEqual([expect.stringContaining("Apple"), expect.stringContaining("Zebra"), expect.stringContaining("Aardvark")]);
});

test("clicking the chosen shelf goes back to All folders; ⌫ with a shelf chosen deletes it (after asking)", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "true");
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "false");
  await expect(source(page, "All folders")).toHaveAttribute("aria-pressed", "true");
  // ⌫ asks, starting on Cancel.
  await source(page, "Clay").click();
  await page.keyboard.press("Backspace");
  const confirm = page.getByRole("dialog", { name: "Delete the shelf Clay?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Delete shelf" }).click();
  await expect(source(page, "Clay")).toHaveCount(0);
  await expect(unitsList(page)).toHaveCount(3); // the folders stay
});

test("drag a shelf onto the middle to delete it; drag a folder there to take it off the shelf", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await makeFolder(page, "Paint");
  await unitsList(page).filter({ hasText: "Masks" }).dragTo(source(page, "Clay"));
  await expect(source(page, "Clay")).toContainText("1");
  await source(page, "Clay").click();
  // Dragged by hand: the middle changes once the drag starts.
  const dragToMiddle = async (from) => {
    await from.hover();
    await page.mouse.down();
    const box = await page.locator(".builder").boundingBox();
    await page.mouse.move(box.x + 40, box.y + 40, { steps: 5 });
    await expect(page.locator(".center-drop")).toBeVisible();
    // It fills the middle down to the bottom of the window.
    const zone = await page.locator(".center-drop").boundingBox();
    expect(Math.round(zone.y + zone.height)).toBe(page.viewportSize().height);
    await page.mouse.move(box.x + 60, box.y + 60, { steps: 3 });
    await page.mouse.up();
  };
  await dragToMiddle(unitsList(page).filter({ hasText: "Masks" }));
  await expect(source(page, "Clay")).toContainText("0");
  await expect(page.locator(".center-drop")).toHaveCount(0);
  // A shelf, deleted (its folders stay; Undo brings it back).
  await dragToMiddle(source(page, "Paint"));
  await expect(source(page, "Paint")).toHaveCount(0);
  await expect(page.locator(".toolbar-status")).toContainText("Its folders and classwork stay");
});
