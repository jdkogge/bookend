// Plans as folders, end to end, on a small 16:9 laptop (1366×768 at 125%
// zoom leaves about 1093×520 of page): the shelf and its left panel, the
// folder drawings, key caps, the cover's sheets, dragging folders onto
// and off shelves, and stepping in and out (shelf → cover → open → page).
import { test, expect } from "@playwright/test";
import { addFolderByHand, openGrasps, closeWindow, showGradeMenus } from "./helpers.js";

test.use({ viewport: { width: 1093, height: 520 } });

const left = (page) => page.getByRole("complementary", { name: "Plans" });
const shelves = (page) => page.getByRole("navigation", { name: "Shelves" });
const shelfRow = (page, name) => shelves(page).locator(".shelf-row", { hasText: name });
const folderRows = (page) => left(page).locator(".units-list .list-row");
const cards = (page) => page.locator(".plans-folder-card");
const card = (page, name) => page.locator(".plans-folder-card", { has: page.locator(".plans-folder-tab", { hasText: new RegExp(`^${name}$`) }) });
const path = (page) => page.locator(".plans-path-line");

// Made-up folders: Fiber art (5th, three classwork and a do-now) with a
// copy for 3rd grade, Masks (5th), Color wheel (3rd), an empty
// Printmaking (7th), a do-now not in a folder, and a shelf called Fall.
async function seed(page) {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const f = await import("/src/data/folders.js");
    const mk = async (title, grade, idea, works) => {
      const u = await c.createUnit({ grade });
      await c.saveUnit({ ...u, title, idea });
      let day = 1;
      for (const [t, type, days] of works) {
        const i = await c.createItem({ unitId: u.id, type, startDay: day, days });
        await c.saveItem({ ...i, title: t });
        day += days;
      }
      return u;
    };
    const fiber = await mk("Fiber art", "5", "Weaving, sewing, knitting", [
      ["Weaving", "lesson", 2],
      ["Sewing", "project-work", 3],
      ["Knitting", "project-work", 3],
      ["Yarn warm-up", "do-now", 1],
    ]);
    await mk("Masks", "5", "Faces that tell a story", [["Mask sketches", "lesson", 1], ["Mask build", "project-work", 4]]);
    await mk("Color wheel", "3", "Mixing primaries", [["Primary colors", "lesson", 1]]);
    await mk("Printmaking", "7", "", []);
    await c.reuseUnit(await c.getUnit(fiber.id), { grade: "3" });
    const d = await c.createItem({ type: "do-now", grade: "5" });
    await c.saveItem({ ...d, title: "Morning sketch" });
    await f.saveFolder({ kind: "folder", name: "Fall", members: [], createdAt: new Date().toISOString() });
  });
  await page.reload();
  await expect(cards(page)).toHaveCount(4);
}

// Every visible key cap sits inside its button's border.
async function keyCapsFit(page) {
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll("button kbd")]
      .map((k) => {
        const b = k.closest("button");
        const r = k.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        if (!br.width || !r.width || getComputedStyle(b).visibility === "hidden") return null;
        const border = parseFloat(getComputedStyle(b).borderTopWidth) || 0;
        const inside = r.left >= br.left + border - 0.5 && r.right <= br.right - border + 0.5 && r.top >= br.top + border - 0.5 && r.bottom <= br.bottom - border + 0.5;
        return inside ? null : b.textContent.trim();
      })
      .filter(Boolean),
  );
  expect(bad).toEqual([]);
}

// Every folder drawing's tab sits on its body: same left edge, and the
// tab's bottom covers the body's top line.
async function foldersDrawnRight(page) {
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll(".plans-folder")]
      .map((f) => {
        const tab = f.querySelector(":scope > .plans-folder-tab")?.getBoundingClientRect();
        const body = f.querySelector(":scope > .plans-folder-body")?.getBoundingClientRect();
        if (!tab || !body) return null;
        const ok = Math.abs(tab.left - body.left) < 0.5 && tab.bottom >= body.top + 1 && tab.bottom <= body.top + 4;
        return ok ? null : f.textContent.trim().slice(0, 30);
      })
      .filter(Boolean),
  );
  expect(bad).toEqual([]);
}

// No sideways scrolling of the whole page at this size.
async function noPageOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("the shelf's left panel: search, filter chips, shelves, folders with copies under their master", async ({ page }) => {
  await seed(page);
  await expect(left(page).getByRole("searchbox", { name: "Search folders and classwork" })).toBeVisible();
  await expect(left(page).locator(".plans-filters select")).toHaveCount(3);
  // Only All folders is built in; the teacher's own shelf follows it.
  await expect(shelves(page).locator(".shelf-row")).toHaveText([/^All folders\s*4$/, /^Fall\s*0$/]);
  await expect(shelfRow(page, "All folders")).toHaveAttribute("aria-pressed", "true");
  await expect(shelves(page)).not.toContainText("Not scheduled");
  await expect(shelves(page)).not.toContainText("Scheduled this week");
  await expect(shelves(page).getByRole("button", { name: "+ New shelf" })).toBeVisible();
  await expect(shelves(page).getByRole("button", { name: "+ Smart shelf" })).toBeVisible();
  // Folders with their classwork counts; the copy is listed under its master.
  const names = await folderRows(page).allTextContents();
  const fiber = names.findIndex((t) => /^Fiber art\s*4$/.test(t));
  expect(fiber).toBeGreaterThanOrEqual(0);
  expect(names[fiber + 1]).toMatch(/└ .*3rd grade copy\s*4$/);
  await expect(left(page).locator(".classwork-list")).toContainText("Morning sketch");
  await expect(left(page).getByRole("heading", { name: "Not in a folder" })).toBeVisible();
  // The shelf grid shows masters only, and says how many copies.
  await expect(card(page, "Fiber art")).toContainText("1 copy for other grades");
  await noPageOverflow(page);
});

test("filter chips and search narrow the list and the shelf grid", async ({ page }) => {
  await seed(page);
  const grade = left(page).getByRole("combobox", { name: "Filter by grade" });
  await expect(grade).toHaveText(/All grades/);
  await grade.selectOption("3");
  await expect(grade).toHaveClass(/is-on/);
  // A 3rd grade copy whose master isn't shown stands on its own.
  await expect(cards(page)).toHaveCount(2);
  await expect(folderRows(page)).toHaveText([/^Fiber art · 3rd grade\s*4$/, /^Color wheel\s*1$/]);
  await left(page).getByRole("button", { name: "× Clear" }).click();
  await expect(cards(page)).toHaveCount(4);
  await expect(grade).not.toHaveClass(/is-on/);
  // Search also finds classwork inside folders, and says which folder.
  await left(page).getByRole("searchbox").fill("sewing");
  await expect(left(page).locator(".classwork-list")).toContainText("Sewing");
  await expect(left(page).locator(".classwork-list")).toContainText("in Fiber art");
});

test("folders are drawn with their tab on the body, also after making a new one", async ({ page }) => {
  await seed(page);
  await foldersDrawnRight(page);
  // In one row, a short card next to a tall one (Fiber art) still sits under its tab.
  const heights = await cards(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(new Set(heights.map(Math.round)).size).toBeLessThanOrEqual(2);
  await addFolderByHand(page, "Untitled folder");
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  await expect(cards(page)).toHaveCount(5);
  // Back on the shelf, the new folder has the keyboard; its outline (tab
  // and body together) is drawn thicker, not a box floating off the body.
  const fresh = card(page, "Untitled folder");
  await expect(fresh).toBeFocused();
  await foldersDrawnRight(page);
  const widths = await fresh.evaluate((c) => [c.querySelector(".plans-folder-tab"), c.querySelector(".plans-folder-body")].map((e) => getComputedStyle(e).borderLeftWidth));
  expect(widths).toEqual(["2px", "2px"]);
  await expect(fresh).toHaveCSS("outline-style", "none");
});

test("key caps stay inside their buttons on the shelf, cover, open folder and full page", async ({ page }) => {
  await seed(page);
  await keyCapsFit(page);
  await card(page, "Fiber art").click();
  await expect(path(page)).toHaveText("All folders ▸ Fiber art");
  await keyCapsFit(page);
  await foldersDrawnRight(page);
  await page.keyboard.press("Enter"); // the sheets have the keyboard: open the folder
  await expect(page.locator(".plans-open")).toBeVisible();
  await keyCapsFit(page);
  await page.locator(".plans-sheets").getByText("Sewing", { exact: true }).first().dblclick();
  await expect(path(page)).toHaveText("All folders ▸ Fiber art ▸ Sewing");
  await keyCapsFit(page);
});

test("pressing the sheets sticking out of a cover opens the folder, even right after editing the cover", async ({ page }) => {
  await seed(page);
  await card(page, "Fiber art").click();
  const stack = page.locator(".plans-stack");
  await expect(stack).toBeVisible();
  // Edit the title, then reach for the sheets: the box saves as it loses
  // focus, and the sheets must stay put under the pointer.
  await page.locator("#u-title").fill("Fiber arts");
  const cover = await page.locator(".plans-cover").boundingBox();
  const box = await stack.boundingBox();
  const x = (cover.x + cover.width + box.x + box.width) / 2; // the part sticking out
  const y = box.y + box.height / 3;
  await page.mouse.move(x, y);
  await expect(page.locator(".plans-sheet").first()).toHaveAttribute("style", /translateX/);
  await page.mouse.down(); // the press itself opens it
  await page.mouse.up();
  await expect(page.locator(".plans-open")).toBeVisible();
  await expect(path(page)).toHaveText("All folders ▸ Fiber arts");
  // The edit was kept.
  await page.keyboard.press("Escape");
  await expect(page.locator("#u-title")).toHaveValue("Fiber arts");
});

test("Overview: the cover shows big idea and final work; the window shows one part in full and never moves", async ({ page }) => {
  await seed(page);
  // A folder from before the overview, with only a one-line idea: it becomes the big idea.
  await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const c = await import("/src/data/classwork.js");
    const masks = (await c.listUnits()).find((u) => u.title === "Masks");
    const { grasps, ...old } = masks;
    await db.put("units", { ...old, idea: "Faces that tell a story" });
  });
  await page.reload();
  await expect(card(page, "Masks")).toContainText("Faces that tell a story");
  await card(page, "Masks").click();
  const cover = page.locator(".plans-cover");
  await expect(cover).toContainText("Faces that tell a story");
  await expect(cover).toContainText("Not written yet"); // the product

  // Clicking a part on the cover opens the window there.
  await cover.getByRole("button", { name: "Not written yet" }).click();
  await expect(page.locator("#u-grasps-product")).toBeFocused();
  await page.keyboard.press("Escape");
  await openGrasps(page);
  await expect(page.locator("#u-grasps-goal")).toBeFocused();
  await expect(page.locator("#u-grasps-goal")).toHaveValue("Faces that tell a story");
  await expect(page.locator(".grasps-row .label")).toHaveText(["Big idea", "Final work", "Success", "Context", "Audience", "Student role"]);
  // Every label fits on one line.
  const heights = await page.locator(".grasps-row .label").evaluateAll((all) => all.map((l) => l.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThan(Math.min(...heights) * 1.5);

  // Only the part with the keyboard is open; long text scrolls in its box.
  const dialog = page.getByRole("dialog");
  const before = await dialog.boundingBox();
  const situation = page.locator("#u-grasps-situation");
  await situation.click();
  await situation.fill("The museum wants new masks for its gallery. ".repeat(30));
  await expect(page.locator(".grasps-row.is-current")).toHaveCount(1);
  expect(await situation.evaluate((b) => b.scrollHeight > b.clientHeight)).toBe(true);
  expect(await dialog.boundingBox()).toEqual(before);
  await page.locator("#u-grasps-role").click();
  await page.keyboard.type("Mask makers");
  expect(await dialog.boundingBox()).toEqual(before);

  // Undo goes back a part at a time, and what's left is saved.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("#u-grasps-role")).toHaveValue("");
  await page.locator("#u-grasps-product").click();
  await page.keyboard.type("A paper mask");
  await closeWindow(page);
  await expect(cover).toContainText("A paper mask");
  await page.reload();
  await expect(cover).toContainText("A paper mask");
});

test("drag a folder onto a shelf, then drag it out of the left panel onto the middle to take it off", async ({ page }) => {
  await seed(page);
  // From the shelf grid onto Fall in the left panel.
  await card(page, "Masks").dragTo(shelfRow(page, "Fall"));
  await expect(shelfRow(page, "Fall")).toHaveText(/^Fall\s*1$/);
  // From the left list too.
  await folderRows(page).filter({ hasText: /^Color wheel/ }).dragTo(shelfRow(page, "Fall"));
  await expect(shelfRow(page, "Fall")).toHaveText(/^Fall\s*2$/);
  await shelfRow(page, "Fall").click();
  await expect(path(page)).toHaveText("Fall");
  await expect(cards(page)).toHaveCount(2);
  await expect(folderRows(page)).toHaveCount(2);

  // Holding a folder from the left panel over the middle offers to take it off.
  const masks = folderRows(page).filter({ hasText: /^Masks/ });
  await masks.hover();
  await page.mouse.down();
  const main = await page.locator("main").boundingBox();
  await page.mouse.move(main.x + main.width / 2, main.y + main.height / 2, { steps: 8 });
  const zone = page.locator(".center-drop");
  await expect(zone).toContainText("Take off “Fall”");
  await page.mouse.move(main.x + main.width / 2 + 10, main.y + main.height / 2 + 10, { steps: 2 });
  await page.mouse.up();
  await expect(zone).toHaveCount(0);
  await expect(folderRows(page)).toHaveText([/^Color wheel/]);
  await expect(shelfRow(page, "Fall")).toHaveText(/^Fall\s*1$/);
  // The folder itself stays in Plans.
  await shelfRow(page, "All folders").click();
  await expect(cards(page)).toHaveCount(4);
});

test("stepping in and out: shelf → cover → open → full page, Esc back out", async ({ page }) => {
  await seed(page);
  // Only the shelves panel on the shelf (not the right one).
  await expect(left(page)).toBeVisible();
  await card(page, "Masks").focus();
  await page.keyboard.press("Enter");
  await expect(path(page)).toHaveText("All folders ▸ Masks");
  await expect(left(page)).toBeHidden();
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".plans-open")).toBeVisible();
  // The open folder fits: Close folder is in view without scrolling, and Back is in the toolbar.
  await expect(page.locator(".plans-close-strip")).toBeInViewport();
  await expect(page.locator('.toolbar [data-action="classwork-zoom-out"]')).toBeVisible();
  await expect(page.locator("#right-panel-body")).toBeVisible();
  await noPageOverflow(page);
  // A sheet: click selects, double-click opens the full page.
  const sheet = page.locator(".plans-sheets").getByText("Mask build", { exact: true }).first();
  await sheet.click();
  await expect(path(page)).toHaveText("All folders ▸ Masks ▸ Mask build");
  await sheet.dblclick();
  await expect(page.locator("main")).toContainText("in Masks");
  await noPageOverflow(page);
  await page.keyboard.press("Escape"); // full page → open
  await expect(page.locator(".plans-open")).toBeVisible();
  await page.keyboard.press("Escape"); // selection → none
  await page.keyboard.press("Escape"); // open → cover
  await expect(page.locator(".plans-cover")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator(".plans-open")).toBeVisible();
  await page.keyboard.press("Escape"); // open → cover
  await expect(page.locator(".plans-cover")).toBeVisible();
  await page.keyboard.press("Escape"); // cover → shelf
  await expect(path(page)).toHaveText("All folders");
  await expect(page.locator('.toolbar [data-action="classwork-zoom-out"]')).toBeHidden();
  await expect(card(page, "Masks")).toBeFocused();
});

test("a new folder asks for its name, grade and shelf, then shows its cover", async ({ page }) => {
  await seed(page);
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByRole("button", { name: "Cancel" }).click(); // nothing made
  await expect(cards(page)).toHaveCount(4);
  await page.keyboard.press("n");
  await dialog.getByLabel("Folder name").fill("Collage");
  await dialog.getByLabel("Grade level").selectOption({ label: "3rd grade" });
  await dialog.getByLabel("Shelf").selectOption({ label: "Fall" });
  await dialog.getByRole("button", { name: "Make folder" }).click();
  await expect(path(page)).toHaveText("All folders ▸ Collage");
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect(page.getByTitle("Change the grade level")).toHaveText("3rd grade");
  await expect(page.locator(".cover-facts")).toContainText("Fall");
  // Name, grade and shelf are one Undo step.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cards(page)).toHaveCount(4);
});

test("an empty folder: type its first classwork and press Enter", async ({ page }) => {
  await seed(page);
  await addFolderByHand(page, "Untitled folder");
  await page.keyboard.press("Enter"); // the keyboard is on its sheets
  await expect(page.locator(".plans-open")).toContainText("What’s the first classwork in this folder?");
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.type("Clay slab");
  await page.keyboard.press("Enter");
  await expect(page.locator(".plans-sheets")).toContainText("Clay slab");
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.press("Escape"); // leave the box
  await page.keyboard.press("Escape"); // let go of the new classwork
  await page.keyboard.press("Escape"); // back to the cover
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect(page.locator(".plans-stack")).toHaveAccessibleName(/Open Untitled folder \(1 classwork\)/);
});

test("an empty folder's cover points at its blank sheet: Add new classwork to this folder", async ({ page }) => {
  await seed(page);
  await card(page, "Printmaking").click();
  const note = page.locator(".plans-stack-add");
  await expect(note).toBeVisible();
  await expect(note).toContainText("Add new classwork to this folder");
  await noPageOverflow(page);
  // It sits to the right of the blank sheet, inside the window.
  const sheet = await page.locator(".plans-sheet.is-blank").boundingBox();
  const box = await note.boundingBox();
  expect(box.x).toBeGreaterThan(sheet.x + sheet.width);
  expect(box.x + box.width).toBeLessThanOrEqual(1093);
  // Clicking it opens the folder with the keyboard in the new-classwork box.
  await note.click();
  await expect(page.locator(".plans-open")).toBeVisible();
  // A folder with classwork shows its count instead.
  await page.keyboard.press("Escape");
  await page.locator(".plans-path .link-button").first().click();
  await card(page, "Masks").click();
  await expect(page.locator(".plans-stack-add")).toHaveCount(0);
});

test("the cover fits a small laptop: two columns, Back in the toolbar", async ({ page }) => {
  await seed(page);
  await card(page, "Fiber art").click();
  await noPageOverflow(page);
  await expect(page.locator('.toolbar [data-action="classwork-zoom-out"]')).toContainText("Back");
  await page.mouse.move(0, 0);
  // The sheets fan out for a moment, then rest tucked in until the mouse reaches them.
  await expect(page.locator(".plans-stack")).toHaveClass(/is-peeking/);
  await expect(page.locator(".plans-stack")).not.toHaveClass(/is-peeking/, { timeout: 4000 });
  expect(await page.locator(".plans-sheet").first().evaluate((s) => getComputedStyle(s).transform)).toBe("none");
  const cols = await page.locator(".cover-half").evaluateAll((halves) => halves.map((d) => d.getBoundingClientRect().left));
  expect(cols[1]).toBeGreaterThan(cols[0] + 100);
  // The grade box shows its whole choice.
  await showGradeMenus(page);
  const grade = page.locator("#u-grade");
  expect(await grade.evaluate((s) => s.scrollWidth <= s.clientWidth + 1)).toBe(true);
});

test("quick checks are one day long and drag to another day on the timeline", async ({ page }) => {
  await seed(page);
  // Saved as three days, a do-now still comes back as one.
  const days = await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const i = await c.createItem({ type: "exit-ticket", days: 3 });
    return (await c.getItem(i.id)).days;
  });
  expect(days).toBe(1);
  // Opened with the mouse, the cover's sheets have focus (Enter opens the
  // folder) but don't fan out and stay sticking out (as they did after a reload).
  await card(page, "Fiber art").click();
  await expect(page.locator(".plans-stack")).toBeFocused();
  await expect(page.locator(".plans-stack")).toHaveClass(/is-quiet/);
  await expect(page.locator(".plans-stack")).toHaveClass(/is-peeking/); // the peek still plays
  await page.keyboard.press("Enter");
  const check = page.locator(".ftl-check").first();
  await expect(check).toHaveAccessibleName(/Yarn warm-up, .*day 9/);
  // Drag it three days earlier.
  const dayWidth = (await page.locator(".ftl-day").first().boundingBox()).width;
  const box = await check.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - dayWidth * 1.5, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2 - dayWidth * 3, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".ftl-check").first()).toHaveAccessibleName(/Yarn warm-up, .*day 6/);
  // It can't be made longer, and says why.
  await page.locator(".ftl-check").first().click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator(".toolbar-status")).toContainText("Quick checks are always one day long.");
  // The right panel shows its day as text, with no length.
  await expect(page.getByRole("complementary", { name: "Details" }).locator(".days-fields")).toHaveText("Day 6");
  // The sheets leave out do-nows and exit tickets (they have their own
  // timeline rows) until the type filter says otherwise; it's remembered.
  await page.keyboard.press("Escape");
  const sheets = page.locator(".plans-pages button.plans-page");
  const kinds = page.getByRole("group", { name: "Show classwork of type" });
  const kind = (name) => kinds.getByRole("button", { name });
  await expect(kinds.getByRole("button")).toHaveText(["Main work 3", "Lessons 1", "Do-nows 1", "Projects 2", "All 4"]);
  await expect(kind("Main work 3")).toHaveAttribute("aria-pressed", "true");
  await expect(sheets).toHaveCount(3);
  await kind("Do-nows 1").click();
  await expect(sheets).toHaveCount(1);
  await expect(sheets).toContainText("Yarn warm-up");
  await kind("All 4").click();
  await expect(sheets).toHaveCount(4);
  await kind("Projects 2").click();
  await expect(kind("Projects 2")).toBeFocused();
  await expect(sheets).toHaveText([/Sewing/, /Knitting/]);
  // Kept on the way back from a full page; closing the folder resets it.
  await sheets.first().dblclick();
  await expect(page.locator(".plans-page-title-input")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(kind("Projects 2")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Close folder/ }).click();
  await page.locator(".plans-stack").press("Enter");
  await expect(kind("Main work 3")).toHaveAttribute("aria-pressed", "true");
});

// Movement breaks in the Masks folder (day 1 a lesson, days 2–5 a project).
async function seedBreaks(page, days = [1, 3, 5, 7], change = {}) {
  await page.evaluate(async ({ days, change }) => {
    const c = await import("/src/data/classwork.js");
    const u = (await c.listUnits()).find((x) => x.title === "Masks");
    for (const day of days) {
      const i = await c.createItem({ unitId: u.id, type: "other", startDay: day });
      await c.saveItem({ ...i, title: "Movement break", scoring: { kind: "none" }, ...change[day] });
    }
  }, { days, change });
  await card(page, "Masks").click();
  await page.locator(".plans-stack").press("Enter");
}
const breaks = (page) => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).filter((i) => /^(Movement|Dance) break$/.test(i.title)).sort((a, b) => a.startDay - b.startDay).map((i) => `${i.startDay} ${i.title} ${i.type} ${i.notes}`.trim()));
const daysOf = async (page) => (await breaks(page)).map((t) => Number(t.split(" ")[0]));
const details = (page) => page.getByRole("complementary", { name: "Details" });
const bars = (page, text = "Movement break") => page.locator(".ftl-bar, .ftl-check").filter({ hasText: text });

test("identical repeats are one page: edited once, counted once", async ({ page }) => {
  await seed(page);
  await seedBreaks(page);
  const sheets = page.locator(".plans-pages button.plans-page");
  await expect(sheets).toHaveCount(3);
  await expect(page.locator(".plans-open-head")).toContainText("3 classwork");
  const sheet = sheets.filter({ hasText: "break" });
  await expect(sheet).toContainText("Repeats 4 times · Other");
  await expect(sheet).toContainText("Days 1, 3, 5, 7");
  await sheet.click();
  await expect(page.locator(".ftl-bar.is-selected")).toHaveCount(4);
  await expect(details(page)).toContainText("Repeats 4 times");
  // Every day changes, in one Undo step each.
  await page.locator("#i-notes").fill("Stand up and stretch");
  await page.locator("#i-title").fill("Dance break");
  await expect.poll(() => breaks(page)).toEqual([1, 3, 5, 7].map((d) => `${d} Dance break other Stand up and stretch`));
  await page.locator("#i-type").selectOption("routine");
  await expect.poll(() => breaks(page)).toEqual([1, 3, 5, 7].map((d) => `${d} Dance break routine Stand up and stretch`));
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => breaks(page)).toEqual([1, 3, 5, 7].map((d) => `${d} Dance break other Stand up and stretch`));
});

test("clearing a repeated title while typing keeps its days together", async ({ page }) => {
  await seed(page);
  await seedBreaks(page);
  await page.locator(".plans-pages button.plans-page", { hasText: "break" }).click();
  await page.locator("#i-title").fill("");
  await page.waitForTimeout(700); // long enough to save
  await expect(page.locator(".plans-pages button.plans-page")).toHaveCount(3);
  await page.locator("#i-title").fill("Dance break");
  await expect.poll(() => breaks(page)).toEqual([1, 3, 5, 7].map((d) => `${d} Dance break other`));
});

test("deleting repeats: one day at once with nothing left over, all days from the sheet, never the folder", async ({ page }) => {
  await seed(page);
  await seedBreaks(page);
  // One day, on the timeline: gone for good, the rest stay. Undo brings it back.
  await bars(page).nth(1).click();
  await expect(page.locator(".ftl-bar.is-selected")).toHaveCount(1);
  await page.keyboard.press("Backspace");
  await expect.poll(() => daysOf(page)).toEqual([1, 5, 7]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(details(page)).toContainText("Repeats 3 times");
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => daysOf(page)).toEqual([1, 3, 5, 7]);
  // The × beside a day, then a day added.
  await page.locator(".plans-pages button.plans-page", { hasText: "break" }).click();
  await details(page).getByRole("button", { name: "Remove Day 7" }).click();
  await expect.poll(() => daysOf(page)).toEqual([1, 3, 5]);
  await expect(details(page)).toContainText("Repeats 3 times");
  await details(page).getByRole("button", { name: /Add a day/ }).click();
  await expect.poll(() => daysOf(page)).toEqual([1, 3, 5, 6]);
  // From the sheet: all of them, after asking, starting on Cancel.
  await page.locator(".plans-pages button.plans-page", { hasText: "break" }).click();
  await page.keyboard.press("Backspace");
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("Delete Movement break and all 4 days?");
  await expect(ask.getByRole("button", { name: "Cancel" })).toBeFocused();
  await ask.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => daysOf(page)).toEqual([]);
  await expect(page.locator(".plans-pages button.plans-page")).toHaveCount(2);
});

test("a repeated day with grades asks before it's removed; the last day left comes off the timeline", async ({ page }) => {
  await seed(page);
  await seedBreaks(page, [1, 3]);
  await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const i = (await db.getAll("assignments")).find((x) => x.title === "Movement break" && x.startDay === 3);
    await db.put("submissions", { itemId: i.id, classId: "x", studentId: "y", status: null, scores: {} });
  });
  await bars(page).nth(1).click();
  await page.keyboard.press("Backspace");
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("student work");
  await ask.getByRole("button", { name: "Remove" }).click();
  await expect.poll(() => daysOf(page)).toEqual([1]);
  await expect(details(page).locator(".repeat-box")).toBeHidden();
  await page.keyboard.press("Backspace");
  await expect(page.locator(".toolbar-status")).toContainText("off the timeline");
  await expect(page.locator(".plans-pages")).toContainText("No day yet");
});

test("one day made separate; same title but not identical share a sheet that unfolds", async ({ page }) => {
  await seed(page);
  await seedBreaks(page);
  await bars(page).nth(1).click();
  await details(page).getByRole("button", { name: "Make day 3 separate" }).click();
  await page.locator("#i-notes").fill("Quiet one");
  await expect.poll(() => breaks(page)).toEqual(["1 Movement break other", "3 Movement break other Quiet one", "5 Movement break other", "7 Movement break other"]);
  const sheets = page.locator(".plans-pages button.plans-page");
  const shared = page.locator(".plans-page.is-repeats");
  await expect(shared).toContainText("4 times, 2 versions");
  await expect(sheets).toHaveCount(3);
  await shared.click();
  await expect(shared).toBeFocused();
  await expect(sheets).toHaveCount(5);
  await expect(sheets.filter({ hasText: "Repeats 3 times" })).toHaveCount(1);
  // ⌫ on it asks about its classwork, not the folder.
  await page.keyboard.press("Backspace");
  await expect(page.getByRole("dialog")).toContainText("Delete Movement break and all 4 days?");
  await page.keyboard.press("Escape");
  // Matching again joins them.
  await sheets.filter({ hasText: "Day 3 · Other" }).click();
  await page.locator("#i-notes").fill("");
  await page.locator("#i-notes").blur();
  await details(page).getByRole("button", { name: "Join the other days again" }).click();
  await expect(shared).toHaveCount(0);
  await expect(sheets.filter({ hasText: "Repeats 4 times" })).toHaveCount(1);
});

test("routines: own row, out of Main work, block no days", async ({ page }) => {
  await seed(page);
  await seedBreaks(page, [2, 6, 7], { 2: { type: "routine" }, 6: { type: "routine" }, 7: { type: "routine" } });
  await expect(page.locator('.ftl-quick[data-type="routine"] .ftl-check')).toHaveCount(3);
  await page.locator(".ftl-check").first().click();
  await expect(page.locator("#i-prompt")).toBeHidden(); // no question to answer
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator(".toolbar-status")).toContainText("Routines are always one day long.");
  await page.keyboard.press("Escape");
  const kinds = page.getByRole("group", { name: "Show classwork of type" });
  await expect(kinds.getByRole("button")).toHaveText(["Main work 2", "Lessons 1", "Projects 1", "Routines 1", "All 3"]);
  await expect(page.locator(".plans-pages button.plans-page")).toHaveCount(2);
  await expect(page.locator(".plans-open-head")).toContainText("2 classwork · 1 routine");
  // New classwork takes day 6, though a routine is on it.
  await page.locator("#new-classwork").fill("Mask show");
  await page.locator("#new-classwork").press("Enter");
  await expect(page.locator(".ftl-bar", { hasText: "Mask show" })).toHaveAccessibleName(/day 6/);
  // New classwork set up as a routine has nothing more to answer.
  await page.locator("#new-classwork").press("Enter");
  await page.locator(".setup-choice", { hasText: "Routine / break" }).click();
  await expect(page.locator(".setup")).toHaveCount(0);
  await expect(page.locator('.ftl-quick[data-type="routine"] .ftl-check')).toHaveCount(4);
});

test("pressing the sheets while they fan out still opens the folder", async ({ page }) => {
  await seed(page);
  await card(page, "Fiber art").click();
  await page.mouse.move(0, 0);
  // Wait until they are partway out, then press where a sheet is right now.
  await page.waitForTimeout(700);
  await expect(page.locator(".plans-stack")).toHaveClass(/is-peeking/);
  const box = await page.locator(".plans-sheet").last().boundingBox();
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
  await expect(page.locator(".plans-open")).toBeVisible();
});

test("Recently deleted: a deleted folder comes back with its classwork, schedule and grades; classwork whose folder is gone comes back on its own", async ({ page }) => {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const db = await import("/src/data/db.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben"]);
    const students = await c.listStudents(k.id);
    const u = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...u, title: "Coil pots" });
    const a = await w.createItem({ unitId: u.id, startDay: 1, type: "project" });
    await w.saveItem({ ...a, title: "Pot" });
    const b = await w.createItem({ unitId: u.id, startDay: 2 });
    await w.saveItem({ ...b, title: "Sketch" });
    await s.scheduleUnit(u.id, [{ classId: k.id, date: "2026-12-02" }]);
    for (const st of students) await db.put("submissions", { itemId: a.id, classId: k.id, studentId: st.id, scores: {} });
    await w.deleteItems([b.id]);
    await w.deleteUnits([u.id]);
    await c.removeStudents([students.find((x) => x.name === "Ben").id]); // Ben's grade goes for good
  });
  const shelf = page.getByRole("button", { name: /^Recently deleted/ });
  await expect(shelf).toContainText("2");
  await shelf.click();
  const list = page.getByRole("list", { name: "Recently deleted" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list).toContainText("Coil pots · Folder · 1 piece of classwork · 1 grade · 30 days left");
  await list.getByRole("button", { name: "Restore Sketch" }).click();
  await expect(page.locator(".toolbar-status")).toContainText("Its folder is gone");
  await list.getByRole("button", { name: "Restore Coil pots" }).click();
  await expect(page.getByRole("main")).toContainText("Nothing deleted recently.");
  const counts = await page.evaluate(async () => (await import("/src/data/db.js")).countAll());
  expect(counts).toMatchObject({ units: 1, assignments: 2, scheduled: 1, submissions: 1, trash: 0 });

  // Deleted from the screen, then deleted for good.
  await page.getByRole("button", { name: /^All folders/ }).click();
  await page.getByRole("button", { name: /^Coil pots, / }).click();
  await page.getByRole("button", { name: "Delete folder…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Recently deleted shelf for 30 days");
  await dialog.getByRole("button", { name: "Delete folder" }).click();
  await shelf.click();
  await list.getByRole("button", { name: "Delete Coil pots for good" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByRole("main")).toContainText("Nothing deleted recently.");
});
