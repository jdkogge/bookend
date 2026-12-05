import { test, expect } from "@playwright/test";
import { makePdf, PNG_4x2 } from "./fixtures/make-pdf.js";

const options = (page) => page.locator("#page-student-list").getByRole("option");
const strip = (page) => page.getByRole("list", { name: "Pages" }).getByRole("button");
const panel = (page) => page.getByRole("complementary", { name: "Student" });
const info = (page) => page.locator(".page-info");
const nameBox = (page) => page.locator("#page-student");

// A class of three and an exit ticket (quick 0-4 scale) given on Tuesday.
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/grades");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
    const ticket = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...ticket, title: "Exit ticket: color" });
    await s.scheduleItem(ticket.id, [{ classId: k.id, date: "2026-12-01" }]);
  });
  await page.reload();
  await expect(page.locator('[data-path="grades"]').first()).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Exit ticket: color");
}

async function addFiles(page, files, { keep = true } = {}) {
  await page.keyboard.press("u");
  const dialog = page.getByRole("dialog", { name: /Add scans/ });
  await expect(dialog).toBeVisible();
  if (!keep) await dialog.getByLabel("Keep a copy in the app").uncheck();
  await dialog.locator('input[type="file"]').setInputFiles(files);
  await expect(dialog).toBeHidden();
}

const pdf = (labels, name = "stack.pdf") => ({ name, mimeType: "application/pdf", buffer: makePdf(labels) });

// Is a page drawn? (The canvas has a real size and isn't blank.)
const drawn = (page) =>
  page.locator(".page-canvas").evaluate((c) => {
    if (c.hidden || c.width < 50) return false;
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 128) return true; // some dark ink
    return false;
  });

test("add a PDF: pages show large, with a film strip", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana", "Ana p2"])]);
  await expect(strip(page)).toHaveCount(3);
  await expect(info(page)).toContainText("Page 1 of 3");
  await expect(info(page)).toContainText("not named yet");
  await expect.poll(() => drawn(page), { timeout: 10000 }).toBe(true);
  await expect(page.getByText("3 pages · kept in the app")).toBeVisible();
  // Thumbnails are drawn too.
  await expect.poll(() => strip(page).first().locator("img").getAttribute("src")).toMatch(/^data:image/);
});

test("name pages by typing, with suggestions; = for a second page of the same student", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana", "Ana p2"])]);
  await expect(strip(page)).toHaveCount(3);
  await page.keyboard.press("Enter");
  await expect(nameBox(page)).toBeFocused();
  await page.keyboard.type("be");
  await expect(options(page)).toHaveText(["Ben"]);
  await page.keyboard.press("Enter");
  // On to page 2, still typing.
  await expect(info(page)).toContainText("Page 2 of 3");
  await expect(nameBox(page)).toBeFocused();
  await page.keyboard.type("a");
  await expect(options(page).first()).toHaveText(/^Ana/);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(info(page)).toContainText("Page 3 of 3");
  await page.keyboard.press("=");
  await expect(strip(page)).toHaveText([/Ben/, /Ana 1\/2/, /Ana 2\/2/]);
  // Saved.
  const named = () => page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("scans"))[0].pages.filter((p) => p.studentId).length);
  await expect.poll(named).toBe(3);
  await page.reload();
  await expect(strip(page)).toHaveText([/Ben/, /Ana 1\/2/, /Ana 2\/2/]);
});

test("grade from the pages: the page's student is graded, then on to the next student", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana", "Ana p2"])]);
  await page.keyboard.press("3");
  await expect(page.locator(".toolbar-status")).toContainText("Name this page first");
  await page.keyboard.press("Enter");
  await page.keyboard.type("ben");
  await page.keyboard.press("Enter");
  await page.keyboard.type("ana");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.keyboard.press("=");
  await strip(page).first().click();
  await expect(panel(page)).toContainText("Ben");
  await page.keyboard.press("3");
  await expect(panel(page)).toContainText("Ana");
  await expect(panel(page)).toContainText("2 pages");
  await page.keyboard.press("4");
  // The roster shows both grades and page counts; Cara has no pages.
  await page.keyboard.press("v");
  const rows = page.getByRole("table", { name: "Grades" }).locator("tbody tr");
  await expect(rows.nth(0)).toContainText("4/4");
  await expect(rows.nth(1)).toContainText("3/4");
  await expect(rows.nth(0)).toContainText("2");
  // Cara has no pages and no grade: "No work yet" (not saved) until marked.
  await expect(rows.nth(2)).toContainText("No work yet");
  await expect(page.locator(".scan-progress")).toContainText(/No work yet\s*1/);
  await page.getByRole("button", { name: "Mark missing…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Mark missing" }).click();
  await expect(rows.nth(2)).toContainText("Missing");
  await expect(rows.nth(2)).not.toContainText("No work yet");
  // Enter on a student with pages shows them.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(info(page)).toContainText("Ana");
});

test("rotate and hide pages, several at once", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["one", "blank", "two", "blank"])]);
  await expect(strip(page)).toHaveCount(4);
  await page.keyboard.press("Shift+ArrowRight"); // pages 1 and 2 selected
  await page.keyboard.press("r");
  const rotations = () =>
    page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("scans"))[0].pages.map((p) => p.rotation));
  await expect.poll(rotations).toEqual([90, 90, 0, 0]);
  await page.keyboard.press("Shift+R");
  await expect.poll(rotations).toEqual([0, 0, 0, 0]);
  // Hide page 2 and page 4.
  await strip(page).nth(1).click();
  await strip(page).nth(3).click({ modifiers: ["ControlOrMeta"] });
  await page.keyboard.press("h");
  await expect(strip(page)).toHaveCount(2);
  await page.keyboard.press("Shift+H");
  await expect(strip(page)).toHaveCount(4);
  await expect(page.locator(".thumb.is-hidden")).toHaveCount(2);
  // Undo brings them back.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.locator(".thumb.is-hidden")).toHaveCount(0);
});

test("photos are added too, and files that can't be opened are explained", async ({ page }) => {
  await setup(page);
  await addFiles(page, [
    { name: "pot.png", mimeType: "image/png", buffer: PNG_4x2 },
    { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.from("not really a photo") },
  ]);
  const problem = page.getByRole("dialog", { name: "Some files weren’t added" });
  await expect(problem).toContainText("IMG_0001.HEIC");
  await problem.getByRole("button", { name: "OK" }).click();
  await expect(strip(page)).toHaveCount(1);
  await expect.poll(() => page.locator(".page-canvas").evaluate((c) => !c.hidden && c.width > 50)).toBe(true);
});

test("scans not kept in the app: the file is asked for again after a reload", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana"], "period3.pdf")], { keep: false });
  await expect(strip(page)).toHaveCount(2);
  await expect(page.getByText("kept on your computer, not in the app")).toBeVisible();
  const kept = await page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("scanFiles")).length);
  expect(kept).toBe(0);
  await page.reload();
  const prompt = page.locator(".reopen");
  await expect(prompt).toContainText("period3.pdf");
  await prompt.locator('input[type="file"]').setInputFiles([pdf(["Ben", "Ana"], "period3.pdf")]);
  await expect.poll(() => drawn(page), { timeout: 10000 }).toBe(true);
});

test("scans are in backups, and deleting the classwork removes them", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["Ben"])]);
  await expect(strip(page)).toHaveCount(1);
  const backup = await page.evaluate(async () => {
    const b = await (await import("/src/data/backup.js")).buildBackup();
    return { scans: b.stores.scans.length, file: b.stores.scanFiles[0].bytes.__bytes.slice(0, 30) };
  });
  expect(backup.scans).toBe(1);
  expect(backup.file).toMatch(/^data:/);
  const left = await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const [item] = await w.listAllItems();
    await w.deleteItems([item.id]);
    return (await db.getAll("scans")).length + (await db.getAll("scanFiles")).length;
  });
  expect(left).toBe(0);
});

test("a backup with scans restores them, pages and all", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana"])]);
  await expect(strip(page)).toHaveCount(2);
  await page.evaluate(async () => {
    const b = await import("/src/data/backup.js");
    const text = JSON.stringify(await b.buildBackup());
    const db = await import("/src/data/db.js");
    // Start from nothing, then restore the backup.
    await db.write(["scans", "scanFiles"], async (tx) => {
      await tx.objectStore("scans").clear();
      await tx.objectStore("scanFiles").clear();
    });
    await b.importWorkspace(JSON.parse(text));
  });
  await page.reload();
  await expect(strip(page)).toHaveCount(2);
  await expect.poll(() => drawn(page), { timeout: 10000 }).toBe(true);
});

test("PDFs still draw in browsers a version behind (e.g. Safari 18)", async ({ page }) => {
  // Remove newer JavaScript features that pdf.js uses, in the page and in
  // pdf.js's background worker, the way an older browser would lack them.
  const removeNewFeatures = `for (const [o, k] of [[Map.prototype,"getOrInsertComputed"],[Map.prototype,"getOrInsert"],[WeakMap.prototype,"getOrInsertComputed"],[WeakMap.prototype,"getOrInsert"],[Math,"sumPrecise"]]) { try { delete o[k]; } catch {} }`;
  await page.addInitScript((code) => {
    new Function(code)();
    const RealWorker = window.Worker;
    window.Worker = function (url) {
      const src = `${code}\nawait import(${JSON.stringify(new URL(url, location.href).href)});`;
      return new RealWorker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })), { type: "module" });
    };
  }, removeNewFeatures);
  await setup(page);
  expect(await page.evaluate(() => typeof Map.prototype.getOrInsertComputed)).toBe("undefined");
  await addFiles(page, [pdf(["Ben", "Ana"])]);
  await expect(strip(page)).toHaveCount(2);
  await expect.poll(() => drawn(page), { timeout: 10000 }).toBe(true);
});

test("full screen (Shift+F): just the work and a thin bar; grading keys still work; Esc leaves", async ({ page }) => {
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana"])]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("ben");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await strip(page).first().click();

  await page.keyboard.press("Shift+F");
  await expect(page.locator("body")).toHaveClass(/grades-focus/);
  const bar = page.locator(".focus-bar");
  await expect(bar).toContainText("Ben");
  await expect(bar).toContainText("not scored");
  // The work covers the window; the header and panels are behind it.
  const box = await page.locator(".grades.is-pages").boundingBox();
  const size = page.viewportSize();
  expect(box.x).toBe(0);
  expect(box.y).toBe(0);
  expect(Math.round(box.width)).toBe(size.width);
  await expect(page.locator(".film-strip")).toBeHidden();

  await page.keyboard.press("3");
  await expect(bar).toContainText(/Total 3/);

  await page.keyboard.press("Escape");
  await expect(page.locator("body")).not.toHaveClass(/grades-focus/);
  await expect(page.locator(".film-strip")).toBeVisible();
});

test("a Full screen button beside the student box goes in and out of full screen", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana"])]);
  // Beside the student box: in the header, or on the page line in full screen.
  const bar = page.locator(".grades");
  await bar.getByRole("button", { name: "Full screen (Shift+F)" }).click();
  await expect(page.locator("body")).toHaveClass(/grades-focus/);
  await page.locator(".page-bar").getByRole("button", { name: "Exit full screen (Esc)" }).click();
  await expect(page.locator("body")).not.toHaveClass(/grades-focus/);
  // On the same line as the student box, never over the work.
  const [b, box, loupe] = await Promise.all([
    bar.getByRole("button", { name: "Full screen (Shift+F)" }).boundingBox(),
    page.locator("#page-student").boundingBox(),
    page.locator(".loupe").boundingBox(),
  ]);
  expect(Math.abs(b.y + b.height / 2 - (box.y + box.height / 2))).toBeLessThan(4);
  expect(b.y + b.height).toBeLessThanOrEqual(loupe.y);
  // Resizing and zooming redraw without the "Something went wrong" box.
  for (const width of [900, 1300, 1000]) await page.setViewportSize({ width, height: 800 });
  await page.keyboard.press("z");
  await page.keyboard.press("z");
  await expect(page.getByText(/Something went wrong/)).toHaveCount(0);
  expect(errors.filter((m) => !m.includes("ResizeObserver"))).toEqual([]);
  // The one-line page keys wrap instead of running off the edge.
  await page.setViewportSize({ width: 1000, height: 800 });
  const footer = await page.locator(".scan-footer").boundingBox();
  for (const part of await page.locator(".page-keys-line .page-keys-part").all()) {
    if (await part.isVisible()) expect((await part.boundingBox()).x + (await part.boundingBox()).width).toBeLessThanOrEqual(footer.x + footer.width + 1);
  }
  await page.screenshot({ path: "/private/tmp/claude-501/s/324298862177/scratchpad/fs.png" });
});
