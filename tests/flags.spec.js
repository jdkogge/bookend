import { test, expect } from "@playwright/test";
import { makePdf } from "./fixtures/make-pdf.js";

const grid = (page) => page.getByRole("table", { name: "Grades" });
const rows = (page) => grid(page).locator("tbody tr");
const panel = (page) => page.getByRole("complementary", { name: "Student" });
const flagButton = (page, name) => panel(page).getByRole("group", { name: "Flags" }).getByRole("button", { name: new RegExp(name) });
const savedFlags = (page) =>
  page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const students = await db.getAll("students");
    const flags = await db.getAll("flags");
    return Object.fromEntries(
      (await db.getAll("submissions"))
        .filter((s) => s.flags?.length)
        .map((s) => [students.find((x) => x.id === s.studentId).name, s.flags.map((id) => flags.find((f) => f.id === id).name)]),
    );
  });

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
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Exit ticket: color");
}

test("a new workspace starts with four flags to rename", async ({ page }) => {
  await page.goto("/#/settings/flags");
  const list = page.getByRole("list", { name: "Flags" });
  await expect(list.getByRole("textbox")).toHaveCount(4);
  await expect(page.getByLabel("Flag 1 name")).toHaveValue("Needs conversation");
  await expect(page.getByLabel("Flag 3 name")).toHaveValue("Come back later");
});

test("F then a number flags the student; again removes it; numbers still grade", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("f");
  await expect(page.locator(".toolbar-status")).toContainText("1 Needs conversation");
  await page.keyboard.press("3");
  await expect(flagButton(page, "Come back later")).toHaveAttribute("aria-pressed", "true");
  // The flag didn't grade or move on.
  await expect(panel(page)).toContainText("Ana");
  await expect(rows(page).nth(0)).not.toContainText("/4");
  await expect(rows(page).nth(0).locator(".flag-cell")).toContainText("◆");
  // A number on its own still grades.
  await page.keyboard.press("3");
  await expect(rows(page).nth(0)).toContainText("3/4");
  await expect(panel(page)).toContainText("Ben");
  // Clicking a flag in the panel works too.
  await flagButton(page, "Needs conversation").click();
  await expect.poll(() => savedFlags(page)).toEqual({ Ana: ["Come back later"], Ben: ["Needs conversation"] });
  // Again removes it.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("f");
  await page.keyboard.press("3");
  await expect.poll(() => savedFlags(page)).toEqual({ Ben: ["Needs conversation"] });
  // F, then something other than a number: the F is forgotten.
  await page.keyboard.press("f");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("4");
  await expect(rows(page).nth(1)).toContainText("4/4");
  // A flag number that doesn't exist says so.
  await page.keyboard.press("f");
  await page.keyboard.press("8");
  await expect(page.locator(".toolbar-status")).toContainText("no flag 8");
});

test("show only flagged students; arrows skip the others", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("f");
  await page.keyboard.press("1");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("f");
  await page.keyboard.press("1");
  await page.getByLabel("Filter by flag").selectOption({ label: "● Needs conversation" });
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText("Ana");
  await expect(rows(page).nth(1)).toContainText("Cara");
  await expect(page.getByText("Showing 2 of 3")).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(panel(page)).toContainText("Ana");
  await page.keyboard.press("4"); // grades Ana, then on to Cara (not Ben)
  await expect(panel(page)).toContainText("Cara");
  await page.getByLabel("Filter by flag").selectOption({ label: "Filter by flag…" });
  await expect(rows(page)).toHaveCount(3);
});

test("pages: flags show in the film strip, and the filter shows just those pages", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("u");
  const dialog = page.getByRole("dialog", { name: /Add scans/ });
  await dialog.locator('input[type="file"]').setInputFiles([{ name: "stack.pdf", mimeType: "application/pdf", buffer: makePdf(["Ben", "Ana", "Cara"]) }]);
  await expect(dialog).toBeHidden();
  const strip = page.getByRole("list", { name: "Pages" }).getByRole("button");
  await expect(strip).toHaveCount(3);
  await page.keyboard.press("Enter"); // the name box stays open from page to page
  for (const name of ["ben", "ana", "cara"]) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Escape");
  await strip.nth(1).click();
  await page.keyboard.press("f");
  await page.keyboard.press("4");
  await expect(strip.nth(1)).toHaveAttribute("aria-label", /Ana, flagged: Great example/);
  await expect(strip.nth(1).locator(".thumb-flags")).toHaveText("■");
  await page.getByLabel("Filter by flag").selectOption({ label: "Any flag" });
  await expect(strip).toHaveCount(1);
  await expect(page.locator(".page-info")).toContainText("Ana");
  await page.getByLabel("Filter by flag").selectOption({ label: "Filter by flag…" });
  await expect(strip).toHaveCount(3);
});

test("rename, recolor, reorder, and delete flags in Settings", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("f");
  await page.keyboard.press("2"); // Ana: Misconception
  await expect.poll(() => savedFlags(page)).toEqual({ Ana: ["Misconception"] });
  await page.goto("/#/settings/flags");
  const name = page.getByLabel("Flag 2 name");
  await name.fill("Mixed up colors");
  await name.press("Enter");
  // Color and shape are picked separately: a new color keeps the shape.
  const row = page.getByRole("listitem").filter({ has: page.getByLabel("Flag 2 name") });
  await page.getByLabel("Flag 2 color").selectOption({ label: "Blue" });
  await expect(row.locator(".flag-mark")).toHaveText("▲");
  await expect(row.locator(".flag-mark")).toHaveClass(/flag-blue/);
  await page.getByLabel("Flag 2 shape").selectOption({ label: "★ Star" });
  await expect(row.locator(".flag-mark")).toHaveText("★");
  await expect(row.locator(".flag-mark")).toHaveClass(/flag-blue/);
  await page.getByRole("button", { name: "Move Mixed up colors up" }).click();
  await expect(page.getByLabel("Flag 1 name")).toHaveValue("Mixed up colors");
  await expect.poll(() => savedFlags(page)).toEqual({ Ana: ["Mixed up colors"] });
  // Add one, then delete the renamed one: it comes off Ana's work.
  await page.getByRole("button", { name: "+ Add flag" }).click();
  await expect(page.getByRole("list", { name: "Flags" }).getByRole("textbox")).toHaveCount(5);
  await page.getByRole("listitem").filter({ has: page.getByLabel("Flag 1 name") }).getByRole("button", { name: "Delete…" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("on 1 student’s work");
  await confirm.getByRole("button", { name: "Delete flag" }).click();
  await expect(page.getByLabel("Flag 1 name")).toHaveValue("Needs conversation");
  await expect.poll(() => savedFlags(page)).toEqual({});
  // Undo brings it back, on Ana's work too.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.getByLabel("Flag 1 name")).toHaveValue("Mixed up colors");
  await expect.poll(() => savedFlags(page)).toEqual({ Ana: ["Mixed up colors"] });
});

test("a backup from before flags existed gets the starter flags", async ({ page }) => {
  await page.goto("/#/grades");
  const names = await page.evaluate(async () => {
    const b = await import("/src/data/backup.js");
    const backup = await b.buildBackup();
    delete backup.stores.flags;
    await b.importWorkspace(backup);
    return (await (await import("/src/data/flags.js")).listFlags()).map((f) => f.name);
  });
  expect(names).toEqual(["Needs conversation", "Misconception", "Come back later", "Great example"]);
});
