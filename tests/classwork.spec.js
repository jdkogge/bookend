import { test, expect } from "@playwright/test";
import path from "node:path";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "sample-standards.json");
const heading = (page) => page.getByRole("heading", { level: 1 });
const details = (page) => page.getByRole("complementary", { name: "Details" });
const timeline = (page) => page.getByRole("region", { name: "Timeline" });
const saved = (page, where = page) => expect(where.getByRole("status").filter({ hasText: "Saved" }).first()).toBeVisible();

async function loadStandards(page) {
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 1 standards pack/)).toBeVisible();
}

async function newUnit(page, title, { goto = true } = {}) {
  if (goto) await page.goto("/#/classwork");

  await expect(page.locator('[data-path="classwork"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("n");
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.keyboard.type(title);
  await expect(heading(page)).toHaveText(title);
  await page.getByLabel("Title").blur();
}

// Add classwork to the open unit (I), name it, optionally set type/start/length.
async function addItem(page, title, { type, start, days } = {}) {
  await page.keyboard.press("i");
  const editor = details(page);
  await expect(editor.getByLabel("Title")).toBeFocused();
  await page.keyboard.type(title);
  if (type) await editor.getByLabel("Type").selectOption({ label: type });
  if (start) await editor.getByLabel("Starts on day").fill(String(start));
  if (days) await editor.getByLabel(/Lasts/).fill(String(days));
  await page.keyboard.press("Escape"); // leave the field so shortcuts work
  await saved(page, editor);
}

test("old #/assignments links open Plans", async ({ page }) => {
  await page.goto("/#/assignments");
  await expect(heading(page)).toHaveText("Plans");
});

test("a unit with a timeline of overlapping classwork", async ({ page }) => {
  await newUnit(page, "Coil pots");
  await addItem(page, "Intro");
  await addItem(page, "Coil practice", { start: 2, days: 2 });
  await addItem(page, "Exit ticket: coils", { type: "Exit ticket", start: 3 });
  await addItem(page, "Build the pot", { type: "Project work", start: 4, days: 4 });

  const rows = timeline(page).locator(".timeline-label");
  await expect(rows).toHaveCount(4);
  // Screen readers hear the days; the bars sit in the right columns.
  await expect(timeline(page).getByRole("button", { name: "Coil practice, Lesson / work day, days 2 to 3" })).toBeVisible();
  await expect(timeline(page).getByRole("button", { name: "Exit ticket: coils, Exit ticket, day 3" })).toBeVisible();
  const build = timeline(page).locator(".timeline-bar").nth(3);
  await expect(build).toHaveAttribute("style", /grid-column: 5 \/ span 4/);
  await expect(timeline(page).locator(".timeline-mark")).toHaveText("◆");

  // Unit summary works out the length.
  await details(page).getByRole("button", { name: "‹ Back to folder summary" }).click();
  await expect(details(page)).toContainText("7 class days");

  await page.reload();
  await expect(timeline(page).locator(".timeline-label")).toHaveCount(4);
});

test("keyboard: select items, move them, change their length", async ({ page }) => {
  await newUnit(page, "Keys");
  await addItem(page, "A");
  await addItem(page, "B", { start: 2 });
  await timeline(page).getByRole("button", { name: /^A,/ }).click();
  await page.keyboard.press("ArrowDown");
  await expect(details(page).getByLabel("Title")).toHaveValue("B");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(details(page).getByLabel("Starts on day")).toHaveValue("4");
  await expect(details(page).getByLabel(/Lasts/)).toHaveValue("2");
  await expect(timeline(page).getByRole("button", { name: "B, Lesson / work day, days 4 to 5" })).toBeVisible();
  await saved(page, details(page));
  await page.reload();
  await expect(timeline(page).getByRole("button", { name: "B, Lesson / work day, days 4 to 5" })).toBeVisible();

  // Delete asks first.
  await timeline(page).getByRole("button", { name: /^B,/ }).click();
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: "Delete B?" }).getByRole("button", { name: "Delete" }).click();
  await expect(timeline(page).locator(".timeline-label")).toHaveCount(1);
});

test("classwork starting the same day: do-now first, exit ticket last; Alt+↑/↓ changes the order", async ({ page }) => {
  await newUnit(page, "Order");
  await addItem(page, "Ticket", { type: "Exit ticket" });
  await addItem(page, "Warm-up", { type: "Do-now / warm-up", start: 1 });
  await addItem(page, "Later", { start: 2 });
  await page.reload();
  const names = () => timeline(page).locator(".timeline-name");
  await expect(names()).toHaveText(["Warm-up", "Ticket", "Later"]);

  // Move the ticket up: it stays there after a reload.
  await timeline(page).getByRole("button", { name: /^Ticket,/ }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(names()).toHaveText(["Ticket", "Warm-up", "Later"]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.getByText("Already first of the classwork starting on day 1.")).toBeVisible();
  // The new order is saved.
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).filter((i) => i.row !== undefined && i.row !== null).length)).toBe(2);
  await page.reload();
  await expect(names()).toHaveText(["Ticket", "Warm-up", "Later"]);

  // Only classwork starting the same day changes places.
  await timeline(page).getByRole("button", { name: /^Later,/ }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.getByText(/Nothing else starts on day 2/)).toBeVisible();
  await expect(names()).toHaveText(["Ticket", "Warm-up", "Later"]);
});

test("unit standards and targets; items pick from the unit's", async ({ page }) => {
  await loadStandards(page);
  await newUnit(page, "Fractions");
  await page.getByLabel("Grade level").selectOption({ label: "3rd grade" });
  await page.getByRole("region", { name: "Standards" }).getByRole("button", { name: "Choose standards…" }).click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await expect(picker.locator(".pick-item")).toHaveCount(2);
  await picker.getByLabel(/T:1\.3/).check();
  await picker.getByLabel(/T:2\.3/).check();
  await picker.getByRole("button", { name: "Done" }).click();

  const targets = page.getByRole("region", { name: "Learning targets" });
  await targets.getByLabel(/Write a new target/).fill("I can compare fractions.");
  await page.keyboard.press("Enter");
  await expect(targets.locator(".chip")).toHaveCount(1);
  await targets.getByLabel(/Write a new target/).blur();

  await addItem(page, "Fraction quiz", { type: "Quiz / test" });
  await details(page).getByLabel(/T:1\.3/).check();
  await details(page).getByLabel("I can compare fractions.").check();
  await saved(page, details(page));
  await page.reload();
  await timeline(page).getByRole("button", { name: /^Fraction quiz,/ }).click();
  await expect(details(page).getByLabel(/T:1\.3/)).toBeChecked();
  await expect(details(page).getByLabel(/T:2\.3/)).not.toBeChecked();
});

test("a unit has several objectives, each with some of its standards and targets", async ({ page }) => {
  await loadStandards(page);
  await newUnit(page, "Fractions");
  await page.getByLabel("Grade level").selectOption({ label: "3rd grade" });
  await page.getByRole("region", { name: "Standards" }).getByRole("button", { name: "Choose standards…" }).click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await picker.getByLabel(/T:1\.3/).check();
  await picker.getByLabel(/T:2\.3/).check();
  await picker.getByRole("button", { name: "Done" }).click();
  const targets = page.getByRole("region", { name: "Learning targets" });
  await targets.getByLabel(/Write a new target/).fill("I can name a fraction.");
  await page.keyboard.press("Enter");
  await expect(targets.locator(".chip")).toHaveCount(1);
  await page.getByLabel(/Write a new target/).first().blur();

  // O adds an objective and puts the cursor in it.
  const objectives = page.getByRole("region", { name: "Objectives" });
  await page.keyboard.press("o");
  await expect(objectives.getByLabel("Objective 1")).toBeFocused();
  await page.keyboard.type("Compare fractions.");
  await objectives.getByLabel("Objective 1").blur(); // saved before ticking (it redraws)
  await saved(page);
  await objectives.locator(".objective").first().getByLabel(/T:1\.3/).check();
  await expect(objectives.getByText("Not tied to an objective")).toBeVisible();
  await objectives.locator(".objective").first().getByLabel("I can name a fraction.").check();
  await expect(objectives.getByText("Not tied to an objective")).toBeHidden();

  // A second objective; a target written under it is tied to it only.
  await objectives.getByRole("button", { name: /Add objective/ }).click();
  await page.keyboard.type("Add fractions.");
  const second = objectives.locator(".objective").nth(1);
  await expect(second.getByLabel("I can name a fraction.")).toHaveCount(0); // tied to objective 1
  await second.getByLabel(/Write a new target for it/).fill("I can add fractions.");
  await page.keyboard.press("Enter");
  await expect(second.getByLabel("I can add fractions.")).toBeChecked();
  await expect(objectives.locator(".objective").first().getByLabel("I can add fractions.")).toHaveCount(0);
  await expect(targets.locator(".chip")).toHaveCount(2); // the unit has it too
  await second.getByLabel(/Write a new target for it/).blur();
  await saved(page);

  await page.reload();
  const first = objectives.locator(".objective").first();
  await expect(objectives.getByLabel("Objective 1")).toHaveValue("Compare fractions.");
  await expect(objectives.getByLabel("Objective 2")).toHaveValue("Add fractions.");
  await expect(first.getByLabel(/T:1\.3/)).toBeChecked();
  await expect(first.getByLabel(/T:2\.3/)).not.toBeChecked();
  await expect(first.getByLabel("I can name a fraction.")).toBeChecked();

  // Removing an objective (it has words, so it asks first) unties its targets.
  await first.getByRole("button", { name: "Remove objective…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(objectives.locator(".objective")).toHaveCount(1);
  await expect(objectives.getByLabel("Objective 1")).toHaveValue("Add fractions.");
  await expect(objectives.getByText("Not tied to an objective")).toBeVisible();
  await expect(objectives.locator(".objective").getByLabel("I can name a fraction.")).not.toBeChecked();
});

test("a unit can cover a range of grades; the standards picker starts on the range", async ({ page }) => {
  await loadStandards(page);
  await newUnit(page, "Lines");
  await page.getByLabel("Grade level").selectOption({ label: "Kindergarten" });
  await page.getByLabel(/^To grade/).selectOption({ label: "3rd grade" });
  await page.getByRole("region", { name: "Standards" }).getByRole("button", { name: "Choose standards…" }).click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await expect(picker.getByLabel("Grade")).toHaveValue("range");
  await expect(picker.getByLabel("Grade").locator("option:checked")).toHaveText("K–3rd grade");
  await expect(picker.locator(".pick-item")).toHaveCount(3);
  await picker.getByRole("button", { name: "Cancel" }).click();

  // A first grade after the last one clears the last one.
  await page.getByLabel("Grade level").selectOption({ label: "5th grade" });
  await expect(page.getByLabel(/^To grade/)).toHaveValue("");
  await page.getByLabel(/^To grade/).selectOption({ label: "8th grade" });
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0]?.gradeTo)).toBe("8");
  await page.reload();
  await expect(page.getByLabel(/^To grade/)).toHaveValue("8");
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  await expect(page.getByRole("complementary", { name: "Plans" }).getByText("5th–8th grade")).toBeVisible();
});

test("standalone classwork with its own grade, standards, and question", async ({ page }) => {
  await loadStandards(page);
  await page.goto("/#/classwork");

  await expect(page.locator('[data-path="classwork"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Shift+N");
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.keyboard.type("Friday warm-up");
  await page.getByLabel(/Question/).fill("What did you make this week?");
  await page.getByLabel("Grade level").selectOption({ label: "Kindergarten" });
  await page.getByRole("button", { name: "Choose standards…" }).click();
  await expect(page.getByRole("dialog").locator(".pick-item")).toHaveText([/T:1\.K/]);
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await saved(page);

  await page.reload();
  await expect(heading(page)).toHaveText("Friday warm-up");
  await expect(page.getByLabel(/Question/)).toHaveValue("What did you make this week?");
  // On the shelf it's listed as not in a folder.
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  const left = page.getByRole("complementary", { name: "Plans" });
  await expect(left.getByRole("button", { name: /Friday warm-up/ })).toContainText("not in a folder");
  await expect(page.locator(".plans-loose")).toContainText("Friday warm-up");
});

test("duplicate and delete a folder with its classwork", async ({ page }) => {
  await newUnit(page, "Masks");
  await addItem(page, "Sketch");
  await addItem(page, "Sculpt", { start: 2, days: 3 });
  await page.getByRole("button", { name: "Duplicate folder" }).click();
  await expect(heading(page)).toHaveText("Masks (copy)");
  await expect(timeline(page).locator(".timeline-label")).toHaveCount(2);

  await page.getByRole("button", { name: "Delete folder…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Masks (copy)?" });
  await expect(dialog).toContainText("2 classwork items");
  await dialog.getByRole("button", { name: "Delete folder" }).click();
  // Back on the shelf, with the original.
  await expect(page.locator(".plans-folder-card")).toHaveCount(1);
  await expect(page.locator(".plans-folder-card")).toContainText("Masks");
  const count = await page.evaluate(async () => (await import("/src/data/classwork.js")).listUnits().then((u) => u.length));
  expect(count).toBe(1);
});

test("⌫ with a folder open (nothing selected in it) offers to delete the whole folder", async ({ page }) => {
  await newUnit(page, "Masks");
  await addItem(page, "Sketch");
  // Let go of the classwork, then click the heading so focus is outside the lists.
  await details(page).getByRole("button", { name: "‹ Back to folder summary" }).click();
  await heading(page).click();
  await page.keyboard.press("Backspace");
  const dialog = page.getByRole("dialog", { name: "Delete Masks?" });
  await expect(dialog).toContainText("1 classwork item");
  await dialog.getByRole("button", { name: "Delete folder" }).click();
  const count = await page.evaluate(async () => (await import("/src/data/classwork.js")).listUnits().then((u) => u.length));
  expect(count).toBe(0);
});

test("assignments from before units are converted, nothing lost", async ({ context }) => {
  // A browser that used the app before units existed (database version 4).
  const old = await context.newPage();
  await old.goto("/src/ui/dom.js");
  await old.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("grading-studio", 4);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore("assignments", { keyPath: "id" });
          store.put({ id: "p1", title: "Coil pots", type: "project", grade: "5", prompt: "", objective: "Build a pot.", standardIds: [], targetIds: [], materials: "Clay", links: "", createdAt: "2026-12-01T00:00:00Z" });
          store.put({ id: "d1", title: "Warm-up", type: "do-now", grade: "5", prompt: "What is clay?", objective: "", standardIds: [], targetIds: [], materials: "", links: "", createdAt: "2026-12-02T00:00:00Z" });
        };
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      }),
  );
  await old.close();

  const page = await context.newPage();
  await page.goto("/#/classwork");
  const left = page.getByRole("complementary", { name: "Plans" });
  await expect(left.locator(".units-list")).toContainText("Coil pots");
  await expect(left.locator(".classwork-list")).toContainText("Warm-up");
  await left.getByRole("button", { name: /Coil pots/ }).click();
  await expect(page.locator(".cover-written")).toContainText("Build a pot.");
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter"); // the keyboard starts on the classwork sticking out: open
  await expect(heading(page)).toHaveText("Coil pots");
  await expect(page.getByLabel("Objective 1")).toHaveValue("Build a pot.");
  await page.keyboard.press("m");
  await left.getByRole("button", { name: /Warm-up/ }).click();
  await expect(page.getByLabel(/Question/)).toHaveValue("What is clay?");
});

test("text being typed in a new target survives a background save", async ({ page }) => {
  await newUnit(page, "Typing");
  const input = page.getByRole("region", { name: "Learning targets" }).getByLabel(/Write a new target/);
  await input.fill("I can keep typ");
  // Something else saves meanwhile (as autosave or another tab would).
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const [u] = await c.listUnits();
    await c.saveUnit({ ...u, materials: "Clay" });
  });
  await expect(input).toHaveValue("I can keep typ");
  await input.press("End");
  await page.keyboard.type("ing.");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Learning targets" }).locator(".chip")).toHaveText([/I can keep typing\./]);
});

test("zooming: shelf, cover, open folder; Esc steps back out, M goes to the shelf", async ({ page }) => {
  await newUnit(page, "Coil pots");
  await addItem(page, "Intro");
  await addItem(page, "Coil practice", { start: 2, days: 2 });
  const path = page.locator(".plans-path-line");
  await expect(path).toHaveText("All folders ▸ Coil pots ▸ Coil practice");
  // No left panel inside a folder; the right panel shows the classwork.
  await expect(page.getByRole("complementary", { name: "Plans" })).toBeHidden();
  // Esc: let go of the classwork, then close the folder (its cover).
  await page.keyboard.press("Escape");
  await expect(path).toHaveText("All folders ▸ Coil pots");
  await page.keyboard.press("Escape");
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Details" })).toBeHidden();
  await expect(page.locator(".cover-written")).toContainText("3 class days · 2 classwork");
  // The classwork sticks out of the cover, and has the keyboard: Enter opens.
  await expect(page.locator(".plans-sheet-title")).toHaveText(["Coil practice", "Intro"]);
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(timeline(page).locator(".timeline-label")).toHaveCount(2);
  // Close folder (the strip at the bottom) goes back to the cover; M to the shelf.
  await page.getByRole("button", { name: /^Close folder/ }).click();
  await expect(page.locator(".plans-cover")).toBeVisible();
  await page.keyboard.press("m");
  await expect(page.locator(".plans-folder-card")).toHaveText(/Coil pots/);
  await expect(page.locator(".plans-folder-card")).toBeFocused(); // back where you came from
  await expect(page.getByRole("complementary", { name: "Plans" })).toBeVisible();
  await page.keyboard.press("m");
  await expect(page.locator(".toolbar-status")).toContainText("on the shelf already");
  // Where you were is remembered.
  await page.locator(".plans-folder-card").click();
  await page.reload();
  await expect(page.locator(".plans-cover")).toBeVisible();
  // Typing on the cover changes the folder.
  await page.locator("#u-idea").fill("Building with coils");
  await page.locator("#u-idea").blur();
  await page.getByRole("button", { name: "All folders" }).click();
  await expect(page.locator(".plans-folder-card")).toContainText("Building with coils");
});

test("double-click or Enter edits a chosen target's wording", async ({ page }) => {
  await newUnit(page, "Wording");
  const targets = page.getByRole("region", { name: "Learning targets" });
  await targets.getByLabel(/Write a new target/).fill("I can draw a lnie.");
  await page.keyboard.press("Enter");
  await targets.locator(".chip-main").dblclick();
  const edit = targets.getByLabel(/^Edit target/);
  await expect(edit).toBeFocused();
  await edit.fill("I can draw a line.");
  // A background save mid-edit keeps the box and what's typed in it.
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const [u] = await c.listUnits();
    await c.saveUnit({ ...u, materials: "Paper" });
  });
  await expect(edit).toHaveValue("I can draw a line.");
  await expect(edit).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(targets.locator(".chip")).toHaveText([/I can draw a line\./]);
  await expect(targets.locator(".chip-main")).toBeFocused();
  // Enter on a selected target edits it too; Esc keeps the old wording.
  await page.keyboard.press("Enter");
  await targets.getByLabel(/^Edit target/).fill("Something else");
  await page.keyboard.press("Escape");
  await expect(targets.locator(".chip")).toHaveText([/I can draw a line\./]);
  await page.reload();
  await expect(page.getByRole("region", { name: "Learning targets" }).locator(".chip")).toHaveText([/I can draw a line\./]);
  // Clicking somewhere else lets go of the highlight.
  await page.getByRole("region", { name: "Learning targets" }).locator(".chip-main").click();
  await expect(page.locator(".chip.selected")).toHaveCount(1);
  await page.locator("h2, h3").first().click();
  await expect(page.locator(".chip.selected")).toHaveCount(0);
});

test("Shift+P prints the selected do-now or exit ticket as two slips on a sheet", async ({ page }) => {
  await newUnit(page, "Coil pots");
  await addItem(page, "Intro");
  // Print slips and Edit rubric show on the toolbar only when they apply.
  await expect(page.locator('[data-action="classwork-print-slips"]')).toBeHidden();
  await page.keyboard.press("Shift+P"); // a lesson: says why not
  await expect(page.locator(".toolbar-status")).toContainText("Slips are for do-nows and exit tickets");
  await details(page).getByLabel("How it’s scored").selectOption("rubric");
  await expect(page.locator('[data-action="classwork-edit-scoring"]')).toBeVisible();
  await details(page).getByLabel("How it’s scored").selectOption("none");
  await expect(page.locator('[data-action="classwork-edit-scoring"]')).toBeHidden();
  await addItem(page, "Ticket", { type: "Exit ticket" });
  await details(page).getByLabel("Question").fill("What is slip?");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.print = () => {
      window.printed = [...document.querySelectorAll(".slips-print")].pop().outerHTML;
    };
  });
  // On the toolbar too.
  await expect(page.locator('[data-action="classwork-print-slips"]')).toBeVisible();
  await page.keyboard.press("Shift+P");
  await expect.poll(() => page.evaluate(() => window.printed ?? "")).toContain("What is slip?");
  const html = await page.evaluate(() => window.printed);
  expect((html.match(/class="slip-page"/g) ?? []).length).toBe(1);
  expect((html.match(/class="slip"/g) ?? []).length).toBe(2);
});
