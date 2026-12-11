import { test, expect } from "@playwright/test";
import { ticketToGrade } from "./helpers.js";
import { makePdf, PNG_4x2 } from "./fixtures/make-pdf.js";

const options = (page) => page.locator("#page-student-list").getByRole("option");
const strip = (page) => page.getByRole("list", { name: "Pages" }).getByRole("button");
const panel = (page) => page.getByRole("complementary", { name: "Student" });
const info = (page) => page.locator(".page-info");
const nameBox = (page) => page.locator("#page-student");

// A class of three and an exit ticket (quick 0-4 scale) given on Tuesday.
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
  await ticketToGrade(page);
  await addFiles(page, [pdf(["Ben", "Ana"])]);
  await expect.poll(() => drawn(page), { timeout: 10000 }).toBe(true);
  const keys = page.getByRole("complementary", { name: "Page keys" });
  await expect(keys).toBeVisible();
  await expect(keys).toContainText("rotate");
  await expect(keys).toContainText("zoom");
  // It sits in the gray, left of the page, never over it.
  const [k, c] = await Promise.all([keys.boundingBox(), page.locator(".page-canvas").boundingBox()]);
  expect(k.x + k.width).toBeLessThan(c.x);
  // While it fits there, the one-line version under the film strip stays hidden.
  const line = page.locator(".scan-footer .page-keys-line");
  await expect(line).toBeHidden();
  // Zoomed to page width, it steps aside, and the line shows instead.
  await page.keyboard.press("z");
  await expect(keys).toBeHidden();
  await expect(line).toBeVisible();
  await expect(line).toContainText("rotate");
  await expect(line).toContainText("all keys");
  await page.keyboard.press("z");
  await expect(line).toBeHidden();
  await keys.getByRole("button", { name: "Don’t show again" }).click();
  await expect(keys).toHaveCount(0);
  await expect(line).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await expect(strip(page)).toHaveCount(2);
  await expect(page.getByRole("complementary", { name: "Page keys" })).toHaveCount(0);
  await page.goto("/#/settings/guides");
  await page.getByLabel(/Show page keys/).check();
  expect(await page.evaluate(() => localStorage.getItem("pageKeysOff"))).toBeNull();
});

test("a page too wide for keys beside it shows them on one line under the film strip", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ticketToGrade(page);
  await addFiles(page, [{ name: "wide.png", mimeType: "image/png", buffer: PNG_4x2 }]);
  await expect.poll(() => page.locator(".page-canvas").evaluate((c) => !c.hidden && c.width > 50), { timeout: 10000 }).toBe(true);
  await expect(page.getByRole("complementary", { name: "Page keys" })).toBeHidden();
  const line = page.locator(".scan-footer .page-keys-line");
  await expect(line).toBeVisible();
  // At the right, across from the scans info (it wraps below it in a narrow window).
  const [l, footer] = await Promise.all([line.boundingBox(), page.locator(".scan-footer").boundingBox()]);
  expect(Math.abs(l.x + l.width - (footer.x + footer.width))).toBeLessThan(2);
});
