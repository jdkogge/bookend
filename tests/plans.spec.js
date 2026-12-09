// Plans as folders, end to end, on a small 16:9 laptop (1366×768 at 125%
// zoom leaves about 1093×520 of page): the shelf and its left panel, the
// folder drawings, key caps, the cover's sheets, dragging folders onto
// and off shelves, and stepping in and out (shelf → cover → open → page).
import { test, expect } from "@playwright/test";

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
  // A new folder opens with the keyboard in its "first classwork" box.
  await page.keyboard.press("n");
  await expect(page.locator(".plans-open")).toBeVisible();
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.press("Escape"); // leave the box
  await page.keyboard.press("m"); // − Shelf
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
  // Edit the big idea, then reach for the sheets: the box saves as it
  // loses focus, and the sheets must stay put under the pointer.
  await page.locator("#u-idea").fill("Weaving and sewing");
  const cover = await page.locator(".plans-cover").boundingBox();
  const box = await stack.boundingBox();
  const x = (cover.x + cover.width + box.x + box.width) / 2; // the part sticking out
  const y = box.y + box.height / 3;
  await page.mouse.move(x, y);
  await expect(page.locator(".plans-sheet").first()).toHaveAttribute("style", /translateX/);
  const before = await stack.elementHandle();
  await page.mouse.down();
  expect(await before.evaluate((el) => el.isConnected)).toBe(true);
  await expect(page.locator(".plans-sheet").first()).toHaveAttribute("style", /translateX/);
  await page.mouse.up();
  await expect(page.locator(".plans-open")).toBeVisible();
  await expect(path(page)).toHaveText("All folders ▸ Fiber art");
  // The edit was kept.
  await page.keyboard.press("Escape");
  await expect(page.locator("#u-idea")).toHaveValue("Weaving and sewing");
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

test("stepping in and out: shelf → cover → open → full page, Esc back out, M to the shelf", async ({ page }) => {
  await seed(page);
  // Only the left panel on the shelf.
  await expect(left(page)).toBeVisible();
  await card(page, "Masks").focus();
  await page.keyboard.press("Enter");
  await expect(path(page)).toHaveText("All folders ▸ Masks");
  await expect(left(page)).toBeHidden();
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".plans-open")).toBeVisible();
  // The open folder fits: Close folder and − Shelf are in view without scrolling.
  await expect(page.locator(".plans-close-strip")).toBeInViewport();
  await expect(page.getByRole("button", { name: /− Shelf/ })).toBeInViewport();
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
  await page.keyboard.press("m"); // straight to the shelf
  await expect(path(page)).toHaveText("All folders");
  await expect(card(page, "Masks")).toBeFocused();
});

test("a new folder: type its first classwork and press Enter", async ({ page }) => {
  await seed(page);
  await page.keyboard.press("n");
  await expect(page.locator(".plans-open")).toContainText("What’s the first classwork in this folder?");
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

test("the cover fits a small laptop: two columns, path and − Shelf in one row", async ({ page }) => {
  await seed(page);
  await card(page, "Fiber art").click();
  await noPageOverflow(page);
  const pathBox = await path(page).boundingBox();
  const shelfButton = await page.getByRole("button", { name: /− Shelf/ }).boundingBox();
  // One row: the two overlap from top to bottom.
  expect(pathBox.y).toBeLessThan(shelfButton.y + shelfButton.height);
  expect(shelfButton.y).toBeLessThan(pathBox.y + pathBox.height);
  const cols = await page.locator(".cover-written > dl").evaluateAll((dls) => dls.map((d) => d.getBoundingClientRect().left));
  expect(cols[1]).toBeGreaterThan(cols[0] + 100);
  // The grade box shows its whole choice.
  const grade = page.locator("#u-grade");
  expect(await grade.evaluate((s) => s.scrollWidth <= s.clientWidth + 1)).toBe(true);
});
