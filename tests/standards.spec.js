import { test, expect } from "@playwright/test";
import path from "node:path";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "sample-standards.json");
const section = (page) => page.getByRole("region", { name: "Standards", exact: true });
const rows = (page) => section(page).locator(".std-tile-row");

test.beforeEach(async ({ page }) => {
  await page.goto("/#/settings/standards");
});

test("the free NCAS anchor standards can be added once, with attribution", async ({ page }) => {
  await section(page).getByRole("button", { name: /Add the NCAS anchor standards/ }).click();
  await expect(section(page)).toContainText("NCAS Anchor Standards (all arts) · 11 standards");
  await expect(section(page)).toContainText("Rights administered by Young Audiences, Inc.");
  await expect(rows(page)).toHaveCount(11);
  await expect(rows(page).first()).toContainText("Anchor 1");
  await expect(rows(page).first()).toContainText("Generate and conceptualize artistic ideas and work.");
  await expect(section(page).getByRole("button", { name: /Add the NCAS anchor standards/ })).toBeHidden();
  // Adding again (e.g. from another tab) does nothing.
  const again = await page.evaluate(async () => (await import("/src/data/standards.js")).addBuiltInAnchors());
  expect(again).toBeNull();
});

test("paste standards: CSV, tabs, header, grade ranges, and problems", async ({ page }) => {
  await section(page).getByRole("button", { name: "Paste standards…" }).click();
  const dialog = page.getByRole("dialog", { name: "Import standards" });
  await dialog.getByLabel(/Pack name/).fill("District Science");
  await dialog.getByLabel("Standards").fill("Code,Grade,Standard\nSCI.1,K-2,Observe weather.\nSCI.2,oops,Bad grade\n");
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Line 3: couldn’t read the grade “oops”.");

  await dialog
    .getByLabel("Standards")
    .fill('Code,Grade,Standard\nSCI.1,K-2,Observe weather.\n"SCI.2",9-12,"Model energy, matter, and change."\nSCI.3\t5\tClassify rocks.');
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog).toBeHidden();
  await expect(section(page)).toContainText("District Science · 3 standards");
  await expect(rows(page).filter({ hasText: "SCI.1" })).toContainText("K–2");
  await expect(rows(page).filter({ hasText: "SCI.2" })).toContainText("Model energy, matter, and change.");
  await expect(rows(page).filter({ hasText: "SCI.2" })).toContainText("9–12");

  // Importing into the same pack again skips codes already there.
  await section(page).getByRole("button", { name: "Paste standards…" }).click();
  await dialog.getByLabel(/Pack name/).fill("District Science");
  await dialog.getByLabel("Standards").fill("SCI.1,K-2,Observe weather.\nSCI.4,5,Describe erosion.");
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(page.locator(".toolbar-status")).toHaveText("Added 1 standards to District Science; skipped 1 already there.");
});

test("a setup file with a standards pack imports once, then filters by grade and search", async ({ page }) => {
  for (let i = 0; i < 2; i++) {
    await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
    await page.getByRole("dialog", { name: "Add this setup to the app?" }).getByRole("button", { name: "Add setup" }).click();
  }
  await expect(page.getByText(/Skipped \(already there\): 1 standards pack · 4 standards/)).toBeVisible();
  await expect(section(page)).toContainText("Test Pack · 4 standards");

  await section(page).getByLabel("Grade").selectOption({ label: "3rd grade" });
  await expect(rows(page)).toHaveCount(2);
  await section(page).getByLabel("Search").fill("fraction");
  await expect(rows(page)).toHaveCount(1);
  await expect(section(page).getByRole("status")).toHaveText("1 of 4 standards");
  await section(page).getByLabel("Grade").selectOption({ label: "10th grade" });
  await section(page).getByLabel("Search").fill("");
  await expect(rows(page)).toHaveText([/T:1\.HS/]);
});

test("retired standards stay in the library but aren't offered for planning", async ({ page }) => {
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  await section(page).getByRole("button", { name: "Edit T:1.3" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit standard" });
  await dialog.getByLabel("Status").selectOption("retired");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(rows(page).filter({ hasText: "T:1.3" })).toContainText("(retired)");

  const offered = await page.evaluate(async () => {
    const { standardsForGrade } = await import("/src/data/standards.js");
    return (await standardsForGrade("3")).map((s) => s.code);
  });
  expect(offered).toEqual(["T:2.3"]);
});

test("grades are read from common ways of writing them", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { parseGrades } = await import("/src/data/standards.js");
    return ["K-2", "9-12", "HS", "3, 4", "Pre-K", "3rd", "Grade 5", "All", "nonsense"].map((t) => parseGrades(t).join(" "));
  });
  expect(results).toEqual([
    "K 1 2",
    "9 10 11 12",
    "9 10 11 12",
    "3 4",
    "PK",
    "3",
    "5",
    "PK K 1 2 3 4 5 6 7 8 9 10 11 12 other",
    "",
  ]);
});

test("the anchor standards are only offered while the library is empty", async ({ page }) => {
  const offer = section(page).getByRole("button", { name: /Add the NCAS anchor standards/ });
  await expect(offer).toBeVisible();
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(section(page)).toContainText("Test Pack · 4 standards");
  await expect(offer).toBeHidden();
});

test("deleting a pack deletes its standards", async ({ page }) => {
  await section(page).getByRole("button", { name: /Add the NCAS anchor standards/ }).click();
  await section(page).getByRole("button", { name: "Delete pack NCAS Anchor Standards (all arts)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete pack" }).click();
  await expect(section(page)).toContainText("No standards yet.");
  const left = await page.evaluate(async () => (await (await import("/src/data/standards.js")).listStandards()).length);
  expect(left).toBe(0);
});
