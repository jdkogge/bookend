import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
const status = (page) => page.locator(".toolbar-status");

// The color labels on each saved classwork item, by title.
const savedLabels = (page) =>
  page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const labels = await db.getAll("labels");
    return Object.fromEntries(
      (await db.getAll("assignments")).map((i) => [i.title, (i.labels ?? []).map((id) => labels.find((l) => l.id === id).name)]),
    );
  });

// A unit with two lessons, and two color labels.
async function setup(page, { withLabels = true } = {}) {
  await page.goto("/#/classwork");
  await page.evaluate(async (withLabels) => {
    const c = await import("/src/data/classwork.js");
    const l = await import("/src/data/labels.js");
    const db = await import("/src/data/db.js");
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Coil pots" });
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null }); // the folder is open
    const a = await c.createItem({ unitId: u.id, startDay: 1 });
    await c.saveItem({ ...a, title: "Intro" });
    const b = await c.createItem({ unitId: u.id, startDay: 2, type: "quiz" });
    await c.saveItem({ ...b, title: "Clay quiz" });
    if (withLabels) {
      const one = await l.addLabel();
      await l.updateLabel(one.id, { name: "High rigor" });
      const two = await l.addLabel();
      await l.updateLabel(two.id, { name: "Non-academic" });
    }
  }, withLabels);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Intro,/ })).toBeVisible();
}

test("Setup → Color labels: add, rename, delete (it comes off classwork)", async ({ page }) => {
  await setup(page, { withLabels: false });
  await page.goto("/#/settings/labels");
  const section = page.locator("#labels");
  await expect(section).toContainText("No color labels yet.");
  await section.getByRole("button", { name: "+ Add color label" }).click();
  await expect(section.getByLabel("Color label 1 name")).toBeFocused();
  await page.keyboard.type("High rigor");
  await page.keyboard.press("Enter");
  await expect(section.getByLabel("Color label 1 name")).toHaveValue("High rigor");

  // Put it on Intro, then delete the label: Intro loses it.
  await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const l = await import("/src/data/labels.js");
    const intro = (await db.getAll("assignments")).find((i) => i.title === "Intro");
    await l.toggleLabel([intro.id], (await l.listLabels())[0].id);
  });
  await expect.poll(() => savedLabels(page)).toEqual({ Intro: ["High rigor"], "Clay quiz": [] });
  await section.getByRole("button", { name: "Delete…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete the color label “High rigor”?" });
  await expect(dialog).toContainText("It’s on 1 classwork item");
  await dialog.getByRole("button", { name: "Delete color label" }).click();
  await expect(section).toContainText("No color labels yet.");
  await expect.poll(() => savedLabels(page)).toEqual({ Intro: [], "Clay quiz": [] });
});

test("Plans: L then a number puts a label on the selected classwork, or takes it off", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: /^Intro,/ }).click();
  await page.keyboard.press("l");
  await page.keyboard.press("1");
  await expect.poll(() => savedLabels(page)).toEqual({ Intro: ["High rigor"], "Clay quiz": [] });
  // The timeline bar shows it.
  await expect(page.getByRole("button", { name: "Intro, Lesson / work day, day 1, High rigor" })).toBeVisible();

  // Several selected: on for all unless all have it, then off for all.
  await page.getByRole("button", { name: /^Intro,/ }).focus();
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("l");
  await page.keyboard.press("1");
  await expect.poll(() => savedLabels(page)).toEqual({ Intro: ["High rigor"], "Clay quiz": ["High rigor"] });
  await page.keyboard.press("l");
  await page.keyboard.press("1");
  await expect.poll(() => savedLabels(page)).toEqual({ Intro: [], "Clay quiz": [] });

  // A number with no label, and L after something else, say why.
  await page.getByRole("button", { name: /^Clay quiz,/ }).click();
  await page.keyboard.press("l");
  // Each number is a bordered key, apart from the names.
  await expect(status(page).locator("kbd")).toHaveText(["1", "2"]);
  await expect(status(page)).toHaveText(/Color label:\s*1\s*High rigor\s*2\s*Non-academic/);
  await page.keyboard.press("7");
  await expect(status(page)).toHaveText("There’s no color label 7. They’re numbered 1–2 (Setup → Color labels).");

  // The classwork's full page has a button for each label.
  await page.getByRole("button", { name: /^Clay quiz,/ }).dblclick();
  const editor = page.getByRole("group", { name: "Color labels" });
  await editor.getByRole("button", { name: /Non-academic/ }).click();
  await expect.poll(() => savedLabels(page)).toEqual({ Intro: [], "Clay quiz": ["Non-academic"] });
  await expect(editor.getByRole("button", { name: /Non-academic/ })).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByRole("button", { name: /High rigor/ })).toHaveAttribute("aria-pressed", "false");
});

test("Plans: L says why when there are no labels or nothing is selected", async ({ page }) => {
  await setup(page, { withLabels: false });
  await page.keyboard.press("l");
  await expect(status(page)).toHaveText("No color labels yet. Add them in Setup → Color labels.");
  await page.evaluate(async () => (await import("/src/data/labels.js")).addLabel());
  // Plans picks up the new label a moment later.
  await expect(async () => {
    await page.keyboard.press("l");
    await expect(status(page)).toHaveText("Select classwork on the timeline first. Color labels go on classwork, not on folders.", { timeout: 500 });
  }).toPass();
});

test("Plans filter and the Schedule show color labels", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(SETUP);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 12 classes/)).toBeVisible();
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const l = await import("/src/data/labels.js");
    const sg = await import("/src/data/scheduling.js");
    const cl = await import("/src/data/classes.js");
    const label = await l.addLabel();
    await l.updateLabel(label.id, { name: "High rigor" });
    const quiz = await c.createItem({ type: "quiz", grade: "5" });
    await c.saveItem({ ...quiz, title: "Glaze quiz", labels: [label.id] });
    const other = await c.createItem({ grade: "5" });
    await c.saveItem({ ...other, title: "Free draw" });
    const k = (await cl.listClasses()).find((x) => x.name === "Test Class 06");
    await sg.scheduleItem(quiz.id, [{ classId: k.id, date: "2026-12-01" }]);
  });

  await page.goto("/#/classwork");
  const left = page.getByRole("complementary", { name: "Plans" });
  await expect(left.getByRole("button", { name: /Free draw/ })).toBeVisible();
  await left.getByLabel("Filter by color label").selectOption({ label: "● High rigor" });
  await expect(left.getByRole("button", { name: /Free draw/ })).toHaveCount(0);
  await expect(left.getByRole("button", { name: /Glaze quiz/ })).toContainText("●");

  await page.goto("/#/calendar");
  await expect(page.getByRole("button", { name: /^Glaze quiz, Assessment, .*High rigor$/ })).toBeVisible();
});

test("Setup → Color labels: nine labels get nine different colors (shapes may repeat)", async ({ page }) => {
  await page.goto("/#/settings/labels");
  const colors = await page.evaluate(async () => {
    const l = await import("/src/data/labels.js");
    for (let i = 0; i < 9; i++) await l.addLabel();
    return (await l.listLabels()).map((label) => {
      const mark = document.createElement("span");
      mark.className = `flag-${l.labelColor(label).id}`;
      document.body.append(mark);
      const color = getComputedStyle(mark).color;
      mark.remove();
      return color;
    });
  });
  expect(colors).toHaveLength(9);
  expect(new Set(colors).size).toBe(9);
});

test("Setup → Color labels: pick the color and the shape separately", async ({ page }) => {
  await setup(page);
  await page.goto("/#/settings/labels");
  const row = page.locator("#labels li").filter({ has: page.getByLabel("Color label 1 name") });
  await expect(row.locator(".flag-mark")).toHaveText("●");
  await page.getByLabel("Color label 1 shape").selectOption({ label: "✚ Cross" });
  await expect(row.locator(".flag-mark")).toHaveText("✚");
  await page.getByLabel("Color label 1 color").selectOption({ label: "Teal" });
  await expect(row.locator(".flag-mark")).toHaveText("✚");
  await expect(row.locator(".flag-mark")).toHaveClass(/flag-teal/);
  // Plans shows the new look too (on the shelf).
  await page.goto("/#/classwork");
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  await expect(page.getByRole("complementary", { name: "Plans" }).getByLabel("Label")).toContainText("✚ High rigor");
});
