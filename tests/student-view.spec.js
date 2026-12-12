import { test, expect } from "@playwright/test";

// Student view (PLANS-REWORK step 11): for showing the screen to a class.
// Class 3A (Ana, Ben, Cara) with two graded exit tickets.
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
    const grade = async (title, date, levels) => {
      const item = await w.createItem({ type: "exit-ticket", grade: "3" });
      await w.saveItem({ ...item, title });
      await s.scheduleItem(item.id, [{ classId: k.id, date }]);
      const saved = (await w.listAllItems()).find((i) => i.id === item.id);
      const scoring = sc.itemScoring(saved, []);
      for (const [i, level] of levels.entries()) {
        const status = level === "M" ? "missing" : level === "A" ? "absent" : null;
        await sc.saveSubmission(
          { itemId: item.id, classId: k.id, studentId: students[i].id, status, scores: status ? {} : { quick: level } },
          { item: saved, scoring },
        );
      }
    };
    await grade("Ticket 1", "2026-10-20", [4, 2, 3]);
    await grade("Ticket 2", "2026-12-01", [3, "M", "A"]);
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3A");
}

const toggle = (page) => page.getByRole("button", { name: /Student view/ });

test("student view keeps class-wide data and hides each student's", async ({ page }) => {
  await setup(page);
  await expect(page.getByText("Ana").first()).toBeVisible();
  await page.keyboard.press("Shift+X");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");

  // Class overview: averages and counts, no names or student rows.
  const main = page.locator("main");
  await expect(main.locator(".data-summary")).toContainText("1 missing · 1 absent");
  await expect(main.locator("tfoot")).toContainText("Class average");
  await expect(main.locator("tbody tr")).toHaveCount(0);
  for (const name of ["Ana", "Ben", "Cara"]) await expect(page.getByText(name)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Export grades/ })).toBeHidden();

  // V skips the Student view: class overview ⇄ assignment.
  await page.keyboard.press("v");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Ticket/);
  await expect(main).toContainText("Spread of scores");
  await expect(main).not.toContainText("Every student");
  // Progress (class-wide) stays in student view.
  await page.keyboard.press("v");
  await expect(main).toContainText("Whole year · Progress");
  await page.keyboard.press("v");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3A");

  // Grades and Students are gone: no tab, their shortcuts say why, their
  // addresses open Calendar.
  for (const [name, key, route] of [["Grades", "g", "grades"], ["Students", "s", "classes"]]) {
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name })).toBeHidden();
    await page.keyboard.press(key);
    await expect(page.locator(".toolbar-status")).toContainText("Hidden in student view");
    await page.goto(`/#/${route}`);
    await expect(page).toHaveURL(/#\/calendar$/);
  }

  // It stays on after a reload.
  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
});

test("leaving student view asks first, starting on Cancel", async ({ page }) => {
  await setup(page);
  await toggle(page).click();
  await expect(page.getByText("Ana")).toHaveCount(0);

  await page.keyboard.press("Shift+X");
  const dialog = page.getByRole("dialog", { name: "Leave student view?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");

  await toggle(page).click();
  await dialog.getByRole("button", { name: "Leave student view" }).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Ana").first()).toBeVisible();
});
