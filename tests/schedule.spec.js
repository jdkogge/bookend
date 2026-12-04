import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");

async function importSetup(page) {
  await page.locator('input[type="file"]').setInputFiles(SETUP);
  const dialog = page.getByRole("dialog", { name: "Add this setup to the app?" });
  await dialog.getByRole("button", { name: "Add setup" }).click();
  await expect(dialog).toBeHidden();
}

const rotationsTable = (page) => page.getByRole("region", { name: "Rotations" }).locator("tbody tr");

test.beforeEach(async ({ page }) => {
  await page.goto("/#/settings");
});

test("setup file adds the schedule, and student days match the planner", async ({ page }) => {
  await importSetup(page);
  await expect(page.getByText(/Added 12 classes · 4 periods/)).toBeVisible();

  // The planner's student days for rotations 4–12.
  const expected = [17, 15, 13, 14, 13, 15, 13, 15, 19];
  await expect(rotationsTable(page)).toHaveCount(9);
  for (const [i, days] of expected.entries()) {
    await expect(rotationsTable(page).nth(i).locator("td").nth(2)).toHaveText(String(days));
  }
  // End of quarter is marked, and closures are listed.
  await expect(rotationsTable(page).nth(2)).toContainText("end of Q2");
  await expect(rotationsTable(page).nth(5)).toContainText("Spring Break");
});

test("importing the same setup twice adds nothing the second time", async ({ page }) => {
  await importSetup(page);
  await importSetup(page);
  await expect(page.getByText(/^Added nothing new\. Skipped \(already there\): 12 classes/)).toBeVisible();
  await expect(rotationsTable(page)).toHaveCount(9);
});

test("an existing class with the same name is reused, not duplicated", async ({ page }) => {
  await page.evaluate(async () => {
    const { saveClass } = await import("/src/data/classes.js");
    await saveClass({ name: "Test Class 01", grade: "8" });
  });
  await importSetup(page);
  await expect(page.getByText(/Added 11 classes · 4 periods/)).toBeVisible();
  const groupA = page.getByRole("region", { name: "Rotation groups" }).locator("tbody tr").first();
  await expect(groupA).toContainText("Test Class 01");
});

test("weeks are worked out like the planner (rotation 4)", async ({ page }) => {
  const weeks = await page.evaluate(async () => {
    const s = await import("/src/data/schedule.js");
    const closed = s.closedDays([
      { start: "2026-11-02", end: "2026-11-02", label: "Conferences" },
      { start: "2026-11-03", end: "2026-11-03", label: "Election Day" },
      { start: "2026-11-11", end: "2026-11-11", label: "PD Day" },
    ]);
    return s.rotationWeeks({ start: "2026-10-26", end: "2026-11-20" }, closed).map((w) => [w.start, w.end, w.studentDays]);
  });
  expect(weeks).toEqual([
    ["2026-10-26", "2026-10-30", 5],
    ["2026-11-02", "2026-11-06", 3],
    ["2026-11-09", "2026-11-13", 4],
    ["2026-11-16", "2026-11-20", 5],
  ]);
});

test("adding a rotation suggests the next number, group, and start day", async ({ page }) => {
  await importSetup(page);
  await expect(rotationsTable(page)).toHaveCount(9);
  await page.getByRole("button", { name: "+ Add rotation" }).click();
  const dialog = page.getByRole("dialog", { name: "Add rotation" });
  await expect(dialog.getByLabel("Rotation number")).toHaveValue("13");
  await expect(dialog.getByLabel("First day")).toHaveValue("2027-06-14"); // the Monday after Jun 11
  await expect(dialog.getByLabel("Group")).toHaveText(/Group A/); // after C comes A
  await expect(dialog.getByLabel("Group").locator("option:checked")).toHaveText("Group A");

  // An end before the start is refused with a message.
  await dialog.getByLabel("Last day").fill("2027-06-01");
  await dialog.getByRole("button", { name: "Add rotation" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("The last day you entered is before the first day.");
  await dialog.getByLabel("Last day").fill("2027-06-30");
  await dialog.getByRole("button", { name: "Add rotation" }).click();
  await expect(rotationsTable(page)).toHaveCount(10);
});

test("add, edit, and delete a period", async ({ page }) => {
  const section = page.getByRole("region", { name: "Bell schedule" });
  await section.getByRole("button", { name: "+ Add period" }).click();
  const dialog = page.getByRole("dialog", { name: "Add period" });
  await dialog.getByLabel("Starts").fill("07:55");
  await dialog.getByLabel("Ends").fill("08:55");
  await dialog.getByRole("button", { name: "Add period" }).click();
  await expect(section.locator("tbody tr")).toHaveText([/Period 1\s*7:55–8:55/]);

  await section.getByRole("button", { name: "Edit Period 1" }).click();
  await page.getByRole("dialog", { name: "Edit period" }).getByRole("button", { name: "Delete period…" }).click();
  await page.getByRole("dialog", { name: "Delete Period 1?" }).getByRole("button", { name: "Delete period" }).click();
  await expect(section.getByText("No periods yet.")).toBeVisible();
});
