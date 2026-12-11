import { test, expect } from "@playwright/test";
import { waitForPage } from "./helpers.js";

// Grading options: curves, a minimum score, and what missing work counts as.

test("the math: curve, then minimum; missing credit in the overall", async ({ page }) => {
  await page.goto("/#/data");
  const out = await page.evaluate(async () => {
    const g = await import("/src/data/grading.js");
    const ins = await import("/src/data/insights.js");
    const grading = { ...g.DEFAULT_GRADING, minimum: 50 };
    const add = g.adjustPercent(62, { curve: { kind: "add", amount: 10 }, grading: g.DEFAULT_GRADING });
    const capped = g.adjustPercent(95, { curve: { kind: "add", amount: 10 }, grading: g.DEFAULT_GRADING });
    const top = g.adjustPercent(60, { curve: { kind: "top" }, top: 80, grading: g.DEFAULT_GRADING });
    const floor = g.adjustPercent(20, { curve: { kind: "add", amount: 10 }, grading });
    const results = (credit) => [
      { status: null, points: 3, max: 4, percent: 75 },
      { status: "missing", points: 0, max: 4, percent: null, credit },
    ];
    return {
      add, capped, top, floor,
      zero: ins.overall(results(0)),
      half: ins.overall(results(50)),
      skip: ins.overall(results(null)),
      credit: [g.missingCredit(g.DEFAULT_GRADING), g.missingCredit({ missing: "percent", missingPercent: 50 }), g.missingCredit({ missing: "skip" })],
    };
  });
  expect(out.add).toEqual({ percent: 72, notes: ["curved +10"] });
  expect(out.capped.percent).toBe(100);
  expect(out.top.percent).toBe(75);
  expect(out.floor).toEqual({ percent: 50, notes: ["curved +10", "minimum 50%"] });
  expect([out.zero, out.half, out.skip]).toEqual([37.5, 62.5, 75]);
  expect(out.credit).toEqual([0, 50, null]);
});

// Class 3A: Ana 4/4, Ben 1/4, Cara missing on one exit ticket (0-4).
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/data");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
    const students = (await c.listStudents(k.id)).sort((a, b) => a.name.localeCompare(b.name));
    const item = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...item, title: "Ticket 1" });
    await s.scheduleItem(item.id, [{ classId: k.id, date: "2026-12-01" }]);
    const saved = (await w.listAllItems()).find((i) => i.id === item.id);
    const scoring = sc.itemScoring(saved, []);
    for (const [i, level] of [4, 1, "M"].entries()) {
      const status = level === "M" ? "missing" : null;
      await sc.saveSubmission({ itemId: item.id, classId: k.id, studentId: students[i].id, status, scores: status ? {} : { quick: level } }, { item: saved, scoring });
    }
  });
}

async function exportLines(page) {
  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog", { name: "Export grades" });
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Export CSV" }).click()]);
  const fs = await import("node:fs/promises");
  return (await fs.readFile(await download.path(), "utf8")).replace(/^﻿/, "").trim().split("\r\n");
}

test("Setup → Grading: missing work and a minimum change Data and export; checklist ticks", async ({ page }) => {
  await setup(page);
  // The checklist offers it, not done yet.
  await page.goto("/#/welcome");
  const checkItem = page.locator(".check-item", { hasText: "Grading options" });
  await expect(checkItem).toContainText("(to do)");

  await page.goto("/#/settings/grading");
  const section = page.locator("#grading");
  await expect(section.getByRole("radio", { name: "0% (usual)" })).toBeChecked();
  await section.getByRole("button", { name: "Keep the usual rules" }).click();
  await expect(section.getByRole("button", { name: "Keep the usual rules" })).toBeHidden();
  await page.goto("/#/welcome");
  await expect(checkItem).toContainText("(done)");

  // Missing counts as 60%, minimum 50%.
  await page.goto("/#/settings/grading");
  // Wait for the saved value to show (typing into the still-empty box can
  // land before it and become "5060").
  await expect(section.getByLabel("Missing work counts as this percent")).toHaveValue("50");
  await section.getByLabel("Missing work counts as this percent").fill("60");
  await section.getByLabel("Missing work counts as this percent").blur();
  await expect(section.getByRole("radio", { name: /A set percent/ })).toBeChecked();
  await section.getByRole("checkbox").check();

  await page.goto("/#/data");
  const rows = page.getByRole("table", { name: "Class overview" }).locator("tbody tr");
  // Ben 25% -> 50% (minimum); Cara's missing work counts as 60%.
  await expect(rows.nth(1).locator(".data-overall")).toHaveText("50%");
  await expect(rows.nth(2).locator(".data-overall")).toHaveText("60%");
  // The adjusted cell has a * and the raw score on hover; the notes say how missing counts.
  const benCell = rows.nth(1).locator("td").nth(1);
  await expect(benCell).toHaveText("50%*");
  await expect(benCell).toHaveAttribute("title", "Raw 25% · minimum 50%");
  await expect(page.locator(".insight-notes").last()).toContainText("Missing (M) counts as 60%");
  await expect(page.locator(".insight-notes").last()).toContainText("* changed by a curve or the minimum score");
  expect(await exportLines(page)).toEqual(["Student,Ticket 1", "Out of,4", "Ana,4", "Ben,2", "Cara,2.4"]);

  // Not counted: Cara's missing work exports as M and has no overall.
  await page.goto("/#/settings/grading");
  await section.getByRole("radio", { name: /Not counted/ }).check();
  await page.goto("/#/data");
  await expect(rows.nth(2).locator(".data-overall")).not.toContainText("%");
  expect((await exportLines(page)).at(-1)).toBe("Cara,M");
});

test("Shift+C curves one piece of classwork in the Assignment view; Undo removes it", async ({ page }) => {
  await setup(page);
  await page.reload();
  await waitForPage(page, "data"); // so the key goes to the page
  // Not in the Assignment view: it says why.
  await page.keyboard.press("Shift+C");
  await expect(page.getByRole("status").filter({ hasText: "Assignment view" }).first()).toBeVisible();
  // The toolbar's Curve… button only shows in the Assignment view.
  const curveButton = page.locator(".toolbar").getByRole("button", { name: /Curve…/ });
  await expect(curveButton).toBeHidden();

  await page.keyboard.press("v");
  await page.keyboard.press("v");
  await expect(page.locator(".data-summary")).toContainText("Class average");
  await expect(curveButton).toBeVisible();
  await page.keyboard.press("Shift+C");
  const dialog = page.getByRole("dialog", { name: "Curve" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "No curve" })).toBeChecked();
  // Ana 100%, Ben 25%: average 63%.
  await expect(dialog).toContainText("average 63% · range 25%–100%");
  await dialog.getByLabel("Points to add").fill("10");
  await expect(dialog.getByRole("radio", { name: /^Add/ })).toBeChecked();
  await expect(dialog).toContainText("average 68% · range 35%–100%");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);

  await expect(page.locator(".data-summary")).toContainText("curved +10");
  await expect(page.locator(".data-summary").getByRole("button", { name: /curve/i })).toHaveCount(0);
  const ben = page.getByRole("table", { name: "Each student's score" }).locator("tbody tr").nth(1);
  await expect(ben.locator(".data-score")).toHaveText("1.4/4 · 35%*");
  await expect(ben.locator(".data-score")).toHaveAttribute("title", "Raw 25% · curved +10");
  expect(await exportLines(page)).toEqual(["Student,Ticket 1", "Out of,4", "Ana,4", "Ben,1.4", "Cara,M"]);

  // Undo takes the curve away.
  await page.keyboard.press("Meta+z");
  await expect(page.locator(".data-summary")).not.toContainText("curved");
});
