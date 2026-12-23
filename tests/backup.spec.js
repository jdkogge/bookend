import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Save a record straight to the database, the way later features will.
async function addClass(page, name) {
  await page.evaluate(async (name) => {
    const { put } = await import("/src/data/db.js");
    await put("classes", { name });
  }, name);
}

async function exportBackup(page) {
  const downloadPromise = page.waitForEvent("download");
  await page.keyboard.press("Shift+B");
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^bookended-backup-\d{4}-\d{2}-\d{2}\.json$/);
  return download.path();
}

test("export downloads everything and clears the 'not backed up' note", async ({ page }) => {
  await page.goto("/#/settings");
  await expect(page.getByText("Nothing. Everything is in your last backup.")).toBeVisible();
  await addClass(page, "Test 3A");
  await expect(page.getByText(/^Changes since/)).toBeVisible();
  await expect(page.getByText("1 class")).toBeVisible();

  const backup = JSON.parse(fs.readFileSync(await exportBackup(page), "utf8"));
  expect(backup.app).toBe("grading-studio");
  expect(backup.stores.classes.map((c) => c.name)).toEqual(["Test 3A"]);
  await expect(page.getByText("Nothing. Everything is in your last backup.")).toBeVisible();
});

test("import replaces everything, after confirming", async ({ page }) => {
  await page.goto("/#/settings");
  await addClass(page, "Test 3A");
  const file = await exportBackup(page);
  await addClass(page, "Test 3B");
  const storage = page.getByRole("region", { name: "Storage" });
  await expect(storage).toContainText("2 classes");

  // Cancel changes nothing.
  await page.locator('input[type="file"]').setInputFiles(file);
  const dialog = page.getByRole("dialog", { name: "Replace everything with this backup?" });
  await expect(dialog).toContainText("1 class");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(storage).toContainText("2 classes");

  // Confirm replaces.
  await page.locator('input[type="file"]').setInputFiles(file);
  await dialog.getByRole("button", { name: "Replace everything" }).click();
  await expect(page.getByText("Backup imported.")).toBeVisible();
  await expect(storage).toContainText("1 class");
});

test("a file that isn't a backup is refused", async ({ page }) => {
  await page.goto("/#/settings");
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"hello": "world"}'),
  });
  await expect(page.getByRole("alert").filter({ hasText: "isn't a Bookended backup" })).toBeVisible();
});

// Setup files saved by other programs (Windows Notepad, older "ANSI" text,
// a hidden .txt ending) still load.
const STANDARDS_TEXT = fs.readFileSync(path.join(import.meta.dirname, "fixtures", "sample-standards.json"), "utf8");
const savedAs = {
  "UTF-8 with a byte-order mark": Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(STANDARDS_TEXT)]),
  "Windows line endings": Buffer.from(STANDARDS_TEXT.replace(/\n/g, "\r\n")),
  "UTF-16 (Notepad's Unicode)": Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(STANDARDS_TEXT.replace(/\n/g, "\r\n"), "utf16le")]),
  // Windows-1252: 0x96 is an en dash, 0x93/0x94 are curly quotes.
  "Windows-1252 (ANSI)": Buffer.concat([
    Buffer.from(STANDARDS_TEXT.split("Count objects.")[0]),
    Buffer.from("Count objects \x96 \x93fast\x94.", "latin1"),
    Buffer.from(STANDARDS_TEXT.split("Count objects.")[1]),
  ]),
};
for (const [how, buffer] of Object.entries(savedAs)) {
  test(`a setup file saved as ${how} loads`, async ({ page }) => {
    await page.goto("/#/settings");
    await page.locator('#backup input[type="file"]').setInputFiles({ name: "standards.json.txt", mimeType: "text/plain", buffer });
    const dialog = page.getByRole("dialog", { name: "Add this setup to the app?" });
    await expect(dialog).toContainText("1 standards pack");
    await dialog.getByRole("button", { name: "Add setup" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Added" })).toContainText("1 standards pack");
    if (how.startsWith("Windows-1252")) {
      const text = await page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("standards")).map((s) => s.text).join("|"));
      expect(text).toContain("Count objects – “fast”.");
    }
  });
}

test("the file box also lists .txt files (Windows may hide a .json.txt ending)", async ({ page }) => {
  await page.goto("/#/settings");
  await expect(page.locator('#backup input[type="file"]')).toHaveAttribute("accept", /\.txt/);
});

test("a file that can't be read says what it looks like", async ({ page }) => {
  await page.goto("/#/settings");
  const input = page.locator('#backup input[type="file"]');
  await input.setInputFiles({ name: "standards.json", mimeType: "text/csv", buffer: Buffer.from("code,text\nT:1,Count\n") });
  await expect(page.getByRole("alert").filter({ hasText: "standards.json" })).toContainText("spreadsheet (CSV)");
  await input.setInputFiles({ name: "empty.json", mimeType: "application/json", buffer: Buffer.from("") });
  await expect(page.getByRole("alert").filter({ hasText: "empty.json" })).toContainText("empty");
});

test("reminder appears after a day of unsaved changes and stays until a backup", async ({ page }) => {
  const start = new Date("2026-12-01T09:00:00");
  await page.clock.install({ time: start });
  await page.goto("/");
  await addClass(page, "Test 3A");
  const reminder = page.getByText(/aren’t in a backup yet/);
  await expect(reminder).toBeHidden();

  const recheck = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.clock.setSystemTime(new Date("2026-12-02T10:00:00"));
  await recheck();
  await expect(reminder).toBeVisible();
  await expect(page.getByRole("button", { name: /Remind me/ })).toHaveCount(0); // it can't be put off

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Back up now/ }).click();
  await download;
  await expect(reminder).toBeHidden();
});

// Classwork in a folder has no materials list of its own: an older
// backup's classwork materials join the folder's Main materials (no
// repeats, ticks kept), and so do a copy's when it's copied into a folder.
test("classwork materials join their folder's list when a backup is opened or classwork is copied in", async ({ page }) => {
  await page.goto("/#/settings");
  const result = await page.evaluate(async () => {
    const b = await import("/src/data/backup.js");
    const w = await import("/src/data/classwork.js");
    const old = await b.buildBackup();
    old.stores.units = [{ id: "u1", title: "Coil pots", grade: "5", materials: "Clay\nSponges", materialsDone: [], links: "" }];
    old.stores.assignments = [
      { id: "i1", unitId: "u1", title: "Rolling coils", type: "lesson", startDay: 1, days: 1, materials: "sponge\nSlip", materialsDone: ["Slip"] },
      { id: "i2", unitId: null, title: "Loose one", type: "lesson", grade: "5", materials: "Paper" },
    ];
    await b.importWorkspace(old);
    const unit = (await w.listUnits()).find((u) => u.id === "u1");
    const items = await w.listAllItems();
    await w.copyItems(["i2"], "u1");
    const after = (await w.listUnits()).find((u) => u.id === "u1");
    const copy = (await w.listAllItems()).find((i) => i.unitId === "u1" && i.title === "Loose one");
    return { unit, i1: items.find((i) => i.id === "i1"), i2: items.find((i) => i.id === "i2"), after, copy };
  });
  expect(result.unit.materials).toBe("Clay\nSponges\nSlip");
  expect(result.unit.materialsDone).toEqual(["Slip"]);
  expect(result.i1.materials).toBeUndefined();
  expect(result.i2.materials).toBe("Paper"); // not in a folder: keeps its own
  expect(result.after.materials).toBe("Clay\nSponges\nSlip\nPaper");
  expect(result.copy.materials).toBeUndefined();
});
