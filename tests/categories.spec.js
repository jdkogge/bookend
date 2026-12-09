import { test, expect } from "@playwright/test";

// Gradebook categories: one score per category per student, in Data and
// Export grades. Each piece counts the same within a category.

test("the math: average of percents, missing by its rule, absent left out", async ({ page }) => {
  await page.goto("/#/data");
  const out = await page.evaluate(async () => {
    const c = await import("/src/data/categories.js");
    const categories = { list: [{ id: "t", name: "Tickets" }, { id: "p", name: "Projects" }], byType: { "exit-ticket": "t" } };
    const r = (type, extra) => ({ task: { item: { type, ...extra.item } }, status: null, percent: null, credit: null, ...extra });
    const results = [
      r("exit-ticket", { percent: 100 }),
      r("exit-ticket", { percent: 50 }),
      r("exit-ticket", { status: "missing", credit: 0 }),
      r("exit-ticket", { status: "absent" }),
      r("quiz", { percent: 80, item: { category: "p" } }), // picked its own
      r("lesson", { percent: 70 }), // no category for its type
      r("exit-ticket", { percent: 90, item: { category: "none" } }),
    ];
    return {
      scores: c.categoryScores(results, categories),
      gone: c.categoryIdOf({ type: "quiz", category: "deleted" }, categories),
    };
  });
  expect(out.scores).toEqual([
    { id: "t", name: "Tickets", pieces: 3, total: 4, percent: 50 },
    { id: "p", name: "Projects", pieces: 1, total: 1, percent: 80 },
    { id: "none", name: "No category", pieces: 2, total: 2, percent: 80 },
  ]);
  expect(out.gone).toBe("none");
});

// Class 3A. Ticket 1: Ana 4, Ben 2, Cara missing. Ticket 2: Ana 2, Ben 4,
// Cara absent. Do-now: Ana 0, Ben 4, Cara 4. (All 0–4.)
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/data");
  return page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
    const students = (await c.listStudents(k.id)).sort((a, b) => a.name.localeCompare(b.name));
    const ids = {};
    for (const [type, title, date, levels] of [
      ["exit-ticket", "Ticket 1", "2026-12-01", [4, 2, "M"]],
      ["exit-ticket", "Ticket 2", "2026-12-02", [2, 4, "A"]],
      ["do-now", "Warm-up 1", "2026-12-03", [0, 4, 4]],
    ]) {
      const item = await w.createItem({ type, grade: "3" });
      await w.saveItem({ ...item, title });
      await s.scheduleItem(item.id, [{ classId: k.id, date }]);
      const saved = (await w.listAllItems()).find((i) => i.id === item.id);
      const scoring = sc.itemScoring(saved, []);
      for (const [i, level] of levels.entries()) {
        const status = level === "M" ? "missing" : level === "A" ? "absent" : null;
        await sc.saveSubmission({ itemId: item.id, classId: k.id, studentId: students[i].id, status, scores: status ? {} : { quick: level } }, { item: saved, scoring });
      }
      ids[title] = item.id;
    }
    return ids;
  });
}

async function exportLines(page, shape) {
  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog", { name: "Export grades" });
  if (shape) await dialog.getByRole("radio", { name: shape }).check();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Export CSV" }).click()]);
  const fs = await import("node:fs/promises");
  return (await fs.readFile(await download.path(), "utf8")).replace(/^﻿/, "").trim().split("\r\n");
}

test("Setup categories → Data table, student page and export by category", async ({ page }) => {
  await setup(page);
  // None yet: no category table, no export choice.
  await page.reload();
  await expect(page.getByRole("table", { name: "Class overview" })).toBeVisible();
  await expect(page.getByRole("table", { name: "By gradebook category" })).toHaveCount(0);

  await page.goto("/#/settings/categories");
  const section = page.locator("#categories");
  await expect(section.getByText("No categories yet.")).toBeVisible();
  await section.getByRole("button", { name: "+ Add category" }).click();
  await expect(section.getByLabel("Category 1 name")).toBeFocused();
  await page.keyboard.type("Tickets");
  await page.keyboard.press("Enter");
  await section.getByRole("button", { name: "+ Add category" }).click();
  await expect(section.getByLabel("Category 2 name")).toBeFocused();
  await page.keyboard.type("Warm-ups");
  await page.keyboard.press("Enter");
  await expect(section.getByLabel("Category 2 name")).toHaveValue("Warm-ups");
  await section.getByLabel("Exit ticket").selectOption({ label: "Tickets" });
  await section.getByLabel("Do-now / warm-up").selectOption({ label: "Warm-ups" });

  await page.goto("/#/data");
  const table = page.getByRole("table", { name: "By gradebook category" });
  await expect(table.locator("thead th")).toHaveText(["Student", "Tickets", "Warm-ups"]);
  const rows = table.locator("tbody tr");
  // Ana (100+50)/2, Ben (50+100)/2, Cara: missing 0, absent left out.
  await expect(rows.nth(0).locator("td")).toHaveText(["75%", "0%"]);
  await expect(rows.nth(1).locator("td")).toHaveText(["75%", "100%"]);
  await expect(rows.nth(2).locator("td")).toHaveText(["0%", "100%"]);
  await expect(rows.nth(2).locator("td").first()).toHaveAttribute("title", "1 of 2 pieces counted");
  await expect(table.locator("tfoot td")).toHaveText(["50%", "67%"]);

  expect(await exportLines(page, /By gradebook category/)).toEqual(["Student,Tickets,Warm-ups", "Out of (%),100,100", "Ana,75,0", "Ben,75,100", "Cara,0,100"]);
  // The other shapes still work.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await exportLines(page, /^Grid/))[0]).toBe("Student,Ticket 1,Ticket 2,Warm-up 1");

  // Student page: a bar per category.
  await rows.nth(1).getByRole("button", { name: "Ben" }).click();
  const bars = page.getByRole("list", { name: "By gradebook category" });
  await expect(bars.locator("li")).toHaveText([/Tickets.*75% · 2 pieces/, /Warm-ups.*100% · 1 piece/]);
});

test("Plans: one classwork picks its own category; deleting the category is one Undo step", async ({ page }) => {
  const ids = await setup(page);
  await page.evaluate(async (id) => {
    const c = await import("/src/data/categories.js");
    const db = await import("/src/data/db.js");
    const t = await c.addCategory("Tickets");
    await c.addCategory("Projects");
    await c.setTypeCategory("exit-ticket", t.id);
    await db.setSetting("classworkSelection", { itemId: id, level: "open" });
  }, ids["Ticket 2"]);

  await page.goto("/#/classwork");
  const menu = page.getByLabel("Gradebook category", { exact: true });
  await expect(menu.locator("option:checked")).toHaveText("From type: Tickets");
  await menu.selectOption({ label: "Projects" });

  await page.goto("/#/data");
  const table = page.getByRole("table", { name: "By gradebook category" });
  await expect(table.locator("thead th")).toHaveText(["Student", "Tickets", "Projects", "No category"]);
  await expect(table.locator("tbody tr").first().locator("td")).toHaveText(["100%", "50%", "0%"]);

  // Delete Projects: Ticket 2 goes back to its type's category.
  await page.goto("/#/settings/categories");
  const section = page.locator("#categories");
  await section.getByLabel("Category 2 name").hover();
  await section.getByRole("button", { name: "Delete Projects" }).click();
  const confirm = page.getByRole("dialog", { name: /Delete the category/ });
  await expect(confirm).toContainText("1 piece of classwork picked it");
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Delete category" }).click();
  await expect(section.getByLabel("Category 2 name")).toHaveCount(0);
  const picked = () => page.evaluate(async (id) => (await (await import("/src/data/db.js")).get("assignments", id)).category ?? null, ids["Ticket 2"]);
  expect(await picked()).toBeNull();

  // One Undo brings back the category and the classwork's choice.
  await page.getByRole("button", { name: "Undo: Delete gradebook category" }).click();
  await expect(section.getByLabel("Category 2 name")).toHaveValue("Projects");
  expect(await picked()).not.toBeNull();
});
