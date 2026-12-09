import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
const left = (page) => page.getByRole("complementary", { name: "Classwork" });
const tree = (page) => page.getByRole("navigation", { name: "Views and folders" });
const unitsList = (page) => left(page).locator(".units-list").getByRole("button");
// Classwork not in a unit (the Classwork list also shows unit classwork, "in …").
const standaloneList = (page) => left(page).locator(".classwork-list").getByRole("button").filter({ hasText: "no unit" });
const source = (page, name) => tree(page).getByRole("button", { name: new RegExp(`^(Smart folder: )?${name}`) });
// Show everything: click the selected view or open folder again (it deselects).
async function showAll(page) {
  const on = tree(page).locator('.folder-row[aria-pressed="true"], .folder-row.is-open-quiet');
  for (let i = 0; i < 2 && (await on.count()); i++) await on.first().click();
}

// Three units (two 5th grade, one 3rd) and a standalone do-now.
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

test("Library views and the filter bar narrow the list", async ({ page }) => {
  await someClasswork(page);
  // There's no All classwork row. The Classwork count matches its list:
  // 1 not in a unit + 3 in units.
  await expect(source(page, "All classwork")).toHaveCount(0);
  await expect(source(page, "Classwork")).toContainText("4");
  await source(page, "Classwork").click();
  await expect(standaloneList(page)).toHaveText([/Warm-up/]);
  await expect(unitsList(page)).toHaveCount(0);
  await source(page, "Scheduled this week").click();
  await expect(unitsList(page)).toHaveText([/Coil pots/]);
  await source(page, "Not scheduled").click();
  await expect(unitsList(page)).toHaveCount(2);

  await showAll(page);
  await left(page).getByRole("button", { name: "Filter" }).click();
  await left(page).getByLabel("Grade").selectOption({ label: "5th grade" });
  await expect(unitsList(page)).toHaveText([/Coil pots|Masks/, /Coil pots|Masks/]);
  await left(page).getByLabel("Type").selectOption({ label: "Critique" });
  await expect(unitsList(page)).toHaveText([/Masks/]);
  await expect(left(page).getByRole("button", { name: "Filter · 2" })).toBeVisible();
  await left(page).getByRole("button", { name: "Clear filters" }).click();
  await expect(unitsList(page)).toHaveCount(3);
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

  await tree(page).getByRole("button", { name: "+ Smart" }).click();
  const dialog = page.getByRole("dialog", { name: "New smart folder" });
  await dialog.getByLabel("Name").fill("Upper grades");
  await dialog.getByLabel("Rule 1 field").selectOption({ label: "Grade band is" });
  await dialog.getByLabel("Rule 1 value").selectOption({ label: "Upper" });
  await expect(dialog.getByRole("status")).toHaveText("3 match right now.");
  await dialog.getByRole("button", { name: "Create smart folder" }).click();
  await expect(unitsList(page)).toHaveText([/Coil pots|Color wheel/, /Coil pots|Color wheel/]);
});

test("folders: a unit can be in several; removing from a folder doesn't delete it", async ({ page }) => {
  await someClasswork(page);
  await tree(page).getByRole("button", { name: "+ Folder" }).click();
  let dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Name").fill("Clay");
  await dialog.getByRole("button", { name: "Create folder" }).click();
  // An empty new folder isn't opened: the units stay in view to drag onto it.
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "false");
  await expect(unitsList(page)).toHaveCount(3);

  // Select two units with everything showing, then F to add them to Clay.
  await showAll(page);
  await unitsList(page).filter({ hasText: "Coil pots" }).click();
  await unitsList(page).filter({ hasText: "Masks" }).click({ modifiers: ["ControlOrMeta"] });
  await page.keyboard.press("f");
  const picker = page.getByRole("dialog", { name: "Put these 2 in folders" });
  await picker.getByLabel("Clay").check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(source(page, "Clay")).toContainText("2");

  // A second folder can hold the same unit. (Select just one unit first:
  // a new folder takes in whatever is selected.)
  await unitsList(page).filter({ hasText: "Color wheel" }).click();
  await tree(page).getByRole("button", { name: "+ Folder" }).click();
  dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Name").fill("Favorites");
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await showAll(page);
  await unitsList(page).filter({ hasText: "Coil pots" }).click();
  await page.keyboard.press("f");
  await page.getByRole("dialog").getByLabel("Favorites").check();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await expect(source(page, "Favorites")).toContainText("1");
  await expect(source(page, "Clay")).toContainText("2");

  // In a folder, Delete removes from the folder only.
  await source(page, "Clay").click();
  await unitsList(page).filter({ hasText: "Masks" }).click();
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: "Remove it from Clay?" }).getByRole("button", { name: "Remove from folder" }).click();
  await expect(unitsList(page)).toHaveText([/Coil pots/]);
  await showAll(page);
  await expect(unitsList(page)).toHaveCount(3);
});

test("smart folders fill themselves from rules and keep up", async ({ page }) => {
  await someClasswork(page);
  await tree(page).getByRole("button", { name: "+ Smart" }).click();
  const dialog = page.getByRole("dialog", { name: "New smart folder" });
  await dialog.getByLabel("Name").fill("5th grade, not scheduled");
  await dialog.getByLabel("Rule 1 value").selectOption({ label: "5th grade" });
  await dialog.getByRole("button", { name: "+ Add rule" }).click();
  await dialog.getByLabel("Rule 2 field").selectOption({ label: "Scheduled" });
  await dialog.getByLabel("Rule 2 value").selectOption({ label: "for no class yet" });
  await expect(dialog.getByRole("status")).toHaveText("2 match right now."); // Masks + the do-now
  await dialog.getByRole("button", { name: "Create smart folder" }).click();

  await expect(source(page, "5th grade, not scheduled")).toHaveAttribute("aria-pressed", "true");
  await expect(unitsList(page)).toHaveText([/Masks/]);
  await expect(standaloneList(page)).toHaveText([/Warm-up/]);

  // Scheduling Masks takes it out automatically.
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
  await tree(page).getByRole("button", { name: "+ Smart" }).click();
  const d2 = page.getByRole("dialog", { name: "New smart folder" });
  await d2.getByLabel("Name").fill("Clay or masks");
  await d2.getByLabel("Match").selectOption("any");
  await d2.getByLabel("Rule 1 field").selectOption({ label: "Title, objective, or notes contain" });
  await d2.getByLabel("Rule 1 value").fill("coil");
  await d2.getByRole("button", { name: "+ Add rule" }).click();
  await d2.getByLabel("Rule 2 field").selectOption({ label: "Has classwork of type" });
  await d2.getByLabel("Rule 2 value").selectOption({ label: "Critique" });
  await d2.getByRole("button", { name: "Create smart folder" }).click();
  await expect(unitsList(page)).toHaveText([/Coil pots|Masks/, /Coil pots|Masks/]);
});

test("older data with folder groups: the groups are skipped, their folders stay", async ({ page }) => {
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
test("dragging units onto a folder adds them", async ({ page }) => {
  await someClasswork(page);
  await page.evaluate(async () => {
    const f = await import("/src/data/folders.js");
    await f.saveFolder({ kind: "folder", name: "Clay", members: [] });
  });
  await expect(source(page, "Clay")).toBeVisible();
  await unitsList(page).filter({ hasText: "Coil pots" }).dragTo(source(page, "Clay"));
  await expect(source(page, "Clay")).toContainText("1");
});

test("double-click a folder to edit it; the open folder heads its contents", async ({ page }) => {
  await someClasswork(page);
  await expect(left(page).locator(".source-name")).toHaveText("Showing: All classwork");
  await source(page, "Not scheduled").click();
  await expect(left(page).locator(".source-name")).toContainText("Not scheduled");
  await source(page, "Not scheduled").dblclick();
  await expect(page.locator(".toolbar-status")).toContainText("built-in view");
  await tree(page).getByRole("button", { name: "+ Folder" }).click();
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Name").fill("Clay");
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await source(page, "Clay").dblclick();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel("Name")).toHaveValue("Clay");
});

async function makeFolder(page, name) {
  await tree(page).getByRole("button", { name: "+ Folder" }).click();
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await expect(source(page, name)).toBeVisible();
}

test("folded away or clicked off means not selected; the middle takes over from folders", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "true");
  // Folding Folders lets go of Clay.
  await tree(page).getByRole("button", { name: /^Folders/ }).click();
  await expect(tree(page).locator('.folder-row[aria-pressed="true"]')).toHaveCount(0); // nothing selected
  await tree(page).getByRole("button", { name: /^Folders/ }).click();
  // Empty space in the left panel lets go too.
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "true");
  await tree(page).locator(".folder-heading").dispatchEvent("pointerdown"); // beside "Folders", not on it
  await expect(tree(page).locator('.folder-row[aria-pressed="true"]')).toHaveCount(0); // nothing selected
  // The middle: Clay stays open but isn't selected; a click selects it again.
  await source(page, "Clay").click();
  await page.locator(".builder").click({ position: { x: 5, y: 5 } });
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "false");
  await expect(left(page).locator(".folder-contents")).toBeVisible();
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "true");
});

test("timeline classwork: F adds it to a folder, where it's listed from its unit; dragging works too", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await makeFolder(page, "Paint");
  await unitsList(page).filter({ hasText: "Masks" }).click();
  await page.locator(".timeline-label").first().click();
  await page.keyboard.press("f");
  const picker = page.getByRole("dialog", { name: /^Put “.*” in folders$/ });
  await picker.getByLabel("Clay").check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(source(page, "Clay")).toContainText("1");
  // Drag a timeline row onto Paint.
  await page.locator(".timeline-label").first().dragTo(source(page, "Paint"));
  await expect(source(page, "Paint")).toContainText("1");
  // In the folder, it's listed "in Masks"; clicking it opens the unit with it selected.
  await source(page, "Clay").click();
  const fromUnits = left(page).locator(".classwork-list").getByRole("button").filter({ hasText: "· in " });
  await expect(fromUnits).toHaveText([/Masks work.*in Masks/]);
  await showAll(page);
  await unitsList(page).filter({ hasText: "Coil pots" }).click();
  await source(page, "Clay").click();
  await fromUnits.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masks");
  await expect(page.locator(".timeline-label").first()).toHaveAttribute("aria-pressed", "true");
});

test("drag folders to reorder them; folders and smart folders each sit together", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Zebra");
  await makeFolder(page, "Apple");
  await page.evaluate(async () => {
    const f = await import("/src/data/folders.js");
    await f.saveFolder({ kind: "smart", name: "Aardvark", rules: { match: "all", conditions: [{ field: "grade", value: "5" }] }, createdAt: "2026-01-01" });
  });
  const rows = () => tree(page).locator(".folder-list:not(.library-list) .folder-row .folder-name").allTextContents();
  // Folders first, then smart folders.
  await expect.poll(rows).toEqual(["Apple", "Zebra", "Smart folder: Aardvark"].map((t) => expect.stringContaining(t.replace("Smart folder: ", ""))));
  await source(page, "Zebra").dragTo(source(page, "Apple"));
  await expect.poll(rows).toEqual([expect.stringContaining("Zebra"), expect.stringContaining("Apple"), expect.stringContaining("Aardvark")]);
  // A folder can't go among smart folders.
  await source(page, "Zebra").dragTo(source(page, "Aardvark"));
  await expect.poll(rows).toEqual([expect.stringContaining("Zebra"), expect.stringContaining("Apple"), expect.stringContaining("Aardvark")]);
  // Onto the Folders heading: to the end of its kind.
  await source(page, "Zebra").dragTo(tree(page).getByRole("button", { name: /^Folders/ }));
  await expect.poll(rows).toEqual([expect.stringContaining("Apple"), expect.stringContaining("Zebra"), expect.stringContaining("Aardvark")]);
});

test("clicking the open folder closes it; ⌫ with a folder selected deletes the folder (after asking)", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "true");
  await source(page, "Clay").click();
  await expect(source(page, "Clay")).toHaveAttribute("aria-pressed", "false");
  await expect(tree(page).locator('.folder-row[aria-pressed="true"]')).toHaveCount(0); // nothing selected
  // ⌫ asks, starting on Cancel.
  await source(page, "Clay").click();
  await page.keyboard.press("Backspace");
  const confirm = page.getByRole("dialog", { name: "Delete Clay?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Delete folder" }).click();
  await expect(source(page, "Clay")).toHaveCount(0);
  await expect(unitsList(page)).toHaveCount(3); // the units stay
});

test("drag a folder onto the middle to delete it; drag classwork there to take it out of the folder", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await makeFolder(page, "Paint");
  await unitsList(page).filter({ hasText: "Masks" }).dragTo(source(page, "Clay"));
  await expect(source(page, "Clay")).toContainText("1");
  // No Delete… button on the folder any more.
  await source(page, "Clay").click();
  await expect(left(page).locator(".source-actions").getByRole("button", { name: "Delete…" })).toHaveCount(0);
  // Classwork out of the folder (dragged by hand: the middle changes once the drag starts).
  const dragToMiddle = async (from) => {
    await from.hover();
    await page.mouse.down();
    const box = await page.locator(".builder").boundingBox();
    await page.mouse.move(box.x + 40, box.y + 40, { steps: 5 });
    await expect(page.locator(".center-drop")).toBeVisible();
    // It fills the middle down to the bottom of the window, even when the middle is nearly empty.
    const zone = await page.locator(".center-drop").boundingBox();
    expect(Math.round(zone.y + zone.height)).toBe(page.viewportSize().height);
    await page.mouse.move(box.x + 60, box.y + 60, { steps: 3 });
    await page.mouse.up();
  };
  await dragToMiddle(unitsList(page).filter({ hasText: "Masks" }));
  await expect(source(page, "Clay")).toContainText("0");
  await expect(page.locator(".center-drop")).toHaveCount(0);
  // A folder, deleted (its classwork stays; Undo brings it back).
  await dragToMiddle(source(page, "Paint"));
  await expect(source(page, "Paint")).toHaveCount(0);
  await expect(page.locator(".toolbar-status")).toContainText("Its classwork stays");
});

test("clicking the selected view again deselects it; everything shows", async ({ page }) => {
  await someClasswork(page);
  await source(page, "Classwork").click();
  await expect(source(page, "Classwork")).toHaveAttribute("aria-pressed", "true");
  await expect(unitsList(page)).toHaveCount(0);
  await source(page, "Classwork").click();
  await expect(tree(page).locator('.folder-row[aria-pressed="true"]')).toHaveCount(0);
  await expect(unitsList(page)).toHaveCount(3);
  await expect(standaloneList(page)).toHaveCount(1);
});

test("closing a folder or deselecting a view hands over to the timeline: its top classwork is selected", async ({ page }) => {
  await someClasswork(page);
  await makeFolder(page, "Clay");
  await unitsList(page).filter({ hasText: "Masks" }).click();
  const top = page.locator(".timeline-label").first();
  await expect(top).toHaveAttribute("aria-pressed", "false");
  await source(page, "Clay").click();
  await source(page, "Clay").click(); // closes it
  await expect(top).toHaveAttribute("aria-pressed", "true");
  await expect(top).toBeFocused();
  // A view, deselected.
  await source(page, "Units").click();
  await expect(top).toHaveAttribute("aria-pressed", "false"); // (the left panel took over)
  await source(page, "Units").click();
  await expect(top).toHaveAttribute("aria-pressed", "true");
  await expect(top).toBeFocused();
});

test("clicking classwork in the open unit selects it there", async ({ page }) => {
  await someClasswork(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const u = (await c.listUnits()).find((x) => x.title === "Masks");
    const i = await c.createItem({ unitId: u.id, type: "lesson", days: 1 });
    await c.saveItem({ ...i, title: "Glaze test", startDay: 4 });
  });
  const work = left(page).locator(".classwork-list").getByRole("button");
  await work.filter({ hasText: "Glaze test" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masks");
  await expect(work.filter({ hasText: "Glaze test" })).toHaveAttribute("aria-pressed", "true");
  // Another piece of classwork in the same (now open) unit.
  await work.filter({ hasText: "Masks work" }).click();
  await expect(work.filter({ hasText: "Masks work" })).toHaveAttribute("aria-pressed", "true");
  await expect(work.filter({ hasText: "Glaze test" })).toHaveAttribute("aria-pressed", "false");
  await work.filter({ hasText: "Glaze test" }).click();
  await expect(work.filter({ hasText: "Glaze test" })).toHaveAttribute("aria-pressed", "true");
});
