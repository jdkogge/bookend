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


test("page keys show in the gray beside the page; Hide, and Don't show again (back on in Settings)", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await setup(page);
  await addFiles(page, [pdf(["Ben", "Ana"])]);
  await expect.poll(() => drawn(page), { timeout: 10000 }).toBe(true);
  const keys = page.getByRole("complementary", { name: "Page keys" });
  await expect(keys).toBeVisible();
  await expect(keys).toContainText("rotate");
  await expect(keys).toContainText("zoom");
  // It sits in the gray, left of the page, never over it.
  const [k, c] = await Promise.all([keys.boundingBox(), page.locator(".page-canvas").boundingBox()]);
  expect(k.x + k.width).toBeLessThan(c.x);
  // Zoomed to page width, it steps aside.
  await page.keyboard.press("z");
  await expect(keys).toBeHidden();
  await page.keyboard.press("z");
  await keys.getByRole("button", { name: "Don’t show again" }).click();
  await expect(keys).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await expect(strip(page)).toHaveCount(2);
  await expect(page.getByRole("complementary", { name: "Page keys" })).toHaveCount(0);
  await page.goto("/#/settings/guides");
  await page.getByLabel(/Show page keys/).check();
  expect(await page.evaluate(() => localStorage.getItem("pageKeysOff"))).toBeNull();
});
