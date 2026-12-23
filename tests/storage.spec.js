import { test, expect } from "@playwright/test";
import { makePdf } from "./fixtures/make-pdf.js";
import { undoKey } from "./helpers.js";

const storage = (page) => page.getByRole("region", { name: "Storage" });

// A class, an exit ticket given on Tuesday, and (optionally) a pretend
// large scan already kept in the app, for another class.
async function setup(page, { bigScanMB = 0 } = {}) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/grades");
  await page.evaluate(async (bigScanMB) => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const db = await import("/src/data/db.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben"]);
    const ticket = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...ticket, title: "Exit ticket: color" });
    await s.scheduleItem(ticket.id, [{ classId: k.id, date: "2026-12-01" }]);
    if (bigScanMB) {
      const other = await c.saveClass({ name: "4B", grade: "4" });
      const file = { id: "big-file", name: "big.pdf", kind: "pdf", type: "application/pdf", size: bigScanMB * 1e6, pageCount: 1, where: "app" };
      await db.write(["scans", "scanFiles"], async (tx) => {
        await tx.objectStore("scanFiles").put({ id: "big-file", bytes: new ArrayBuffer(8), name: "big.pdf", type: "application/pdf", size: file.size });
        await tx.objectStore("scans").put({ id: "big-scan", itemId: ticket.id, classId: other.id, files: [file], pages: [{ id: "p1", fileId: "big-file", index: 0, rotation: 0, hidden: false, studentId: null }] });
      });
    }
  }, bigScanMB);
  await page.reload();
  await page.getByRole("button", { name: /Exit ticket: color · 3A|Exit ticket: color\s*3A/ }).first().click();
}

async function addPdf(page) {
  await page.keyboard.press("u");
  const dialog = page.getByRole("dialog", { name: /Add scans/ });
  await expect(dialog).toContainText(/Scans kept in the app: .* of your 300 MB limit/);
  await dialog.locator('input[type="file"]').setInputFiles([{ name: "stack.pdf", mimeType: "application/pdf", buffer: makePdf(["Ben", "Ana"]) }]);
}

test("Manage storage lists scans kept in the app, largest first, against the limit", async ({ page }) => {
  await setup(page, { bigScanMB: 50 });
  await addPdf(page);
  await expect(page.getByRole("list", { name: "Pages" }).getByRole("button")).toHaveCount(2);
  await page.goto("/#/settings/storage");
  await expect(storage(page).getByRole("meter")).toHaveAttribute("aria-valuetext", /^50(\.\d)? MB of 300 MB$/);
  await expect(storage(page)).toContainText("2 sets of scans kept. Largest: Exit ticket: color · 4B (50 MB)");
  await storage(page).getByRole("button", { name: /Manage storage/ }).click();
  const box = page.getByRole("dialog", { name: "Manage storage" });
  const rows = box.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Exit ticket: color · 4B");
  await expect(rows.nth(0)).toContainText("50 MB");
  await expect(rows.nth(1)).toContainText("3A");
  // Remove the big one; Undo brings it back.
  await rows.nth(0).getByRole("button", { name: /^Remove scans for/ }).click();
  await page.getByRole("dialog", { name: "Remove these scans?" }).getByRole("button", { name: "Remove scans" }).click();
  await expect(rows).toHaveCount(1);
  await page.keyboard.press(undoKey);
  await expect(rows).toHaveCount(2);
  // Open goes to that classwork in Grades.
  await rows.nth(1).getByRole("button", { name: /^Open / }).click();
  await expect(box).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Exit ticket: color");
  await expect(page.getByText("3A · due")).toBeVisible();
});

test("Manage storage opens with its shortcut anywhere and removes ticked scans in one step", async ({ page }) => {
  await setup(page, { bigScanMB: 50 });
  await addPdf(page);
  await expect(page.getByRole("list", { name: "Pages" }).getByRole("button")).toHaveCount(2);
  await page.goto("/#/calendar");
  await page.keyboard.press("Shift+U");
  const box = page.getByRole("dialog", { name: "Manage storage" });
  const rows = box.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(box.getByRole("button", { name: "Remove ticked…" })).toBeDisabled();
  await box.getByLabel("Tick all scans").check();
  await box.getByRole("button", { name: /^Remove 2 ticked/ }).click();
  await page.getByRole("dialog", { name: "Remove 2 sets of scans?" }).getByRole("button", { name: "Remove scans" }).click();
  await expect(box).toContainText("No scans are kept in the app.");
  await page.keyboard.press(undoKey);
  await expect(rows).toHaveCount(2); // one Undo brings both back
});

test("adding scans past the limit offers to add them without a copy", async ({ page }) => {
  await setup(page, { bigScanMB: 299.99999 });
  await addPdf(page);
  const warning = page.getByRole("dialog", { name: "That’s over your limit for scans in the app" });
  await expect(warning).toBeVisible();
  await expect(warning.getByRole("button", { name: "Manage storage…" })).toBeVisible();
  await warning.getByRole("button", { name: "Add without a copy" }).click();
  await expect(page.getByRole("list", { name: "Pages" }).getByRole("button")).toHaveCount(2);
  await expect(page.getByText("kept on your computer, not in the app")).toBeVisible();
  const kept = await page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("scanFiles")).length);
  expect(kept).toBe(1); // only the pretend big one
});

test("the limit can be changed", async ({ page }) => {
  await page.goto("/#/settings/storage");
  await storage(page).getByLabel("Limit").selectOption("400");
  await expect(storage(page).getByRole("meter")).toHaveAttribute("aria-valuetext", /of 400 MB$/);
  await page.reload();
  await expect(storage(page).getByLabel("Limit")).toHaveValue("400");
});

test("Manage storage lists question images and Recently deleted, and clears them", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const quiz = await w.createItem({ type: "exit-ticket", grade: "3" });
    const image = { id: "img-1", bytes: new ArrayBuffer(2e6), type: "image/png", width: 10, height: 10, alt: "", size: "half" };
    await w.saveItem({ ...quiz, title: "Glaze quiz", questions: [{ id: "q1", kind: "label", text: "", points: 0, labels: [], image }] });
    const old = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...old, title: "Old sketch" });
    await w.deleteItem(old.id);
  });
  await page.keyboard.press("Shift+U");
  const box = page.getByRole("dialog", { name: "Manage storage" });
  const images = box.getByRole("table", { name: "Question images, largest first" }).locator("tbody tr");
  await expect(images).toHaveCount(1);
  await expect(images.first()).toContainText("Glaze quiz · question 1");
  await expect(images.first()).toContainText("2 MB");
  await expect(box).toContainText(/Everything else .*: 2(\.\d)? MB/); // pictures count, though they aren't text
  await images.first().getByRole("button", { name: /^Remove the image/ }).click();
  const ask = page.getByRole("dialog", { name: "Remove this image?" });
  await expect(ask).toContainText("Label the image question");
  await ask.getByRole("button", { name: "Remove image" }).click();
  await expect(box.getByRole("table", { name: "Question images, largest first" })).toHaveCount(0);
  await page.keyboard.press(undoKey);
  await expect(images).toHaveCount(1);

  const trash = box.getByRole("table", { name: "Recently deleted, largest first" }).locator("tbody tr");
  await expect(trash).toHaveCount(1);
  await expect(trash.first()).toContainText("Old sketch · classwork · 30 days left");
  await box.getByRole("button", { name: /^Empty Recently deleted/ }).click();
  await page.getByRole("dialog", { name: "Delete Old sketch for good?" }).getByRole("button", { name: "Delete for good" }).click();
  await expect(box.getByRole("table", { name: "Recently deleted, largest first" })).toHaveCount(0);
});
