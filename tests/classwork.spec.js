// Plans: folders (a cover with standards, targets and objectives; an open
// folder with a timeline) and classwork, in or out of a folder.
import { test, expect } from "@playwright/test";
import path from "node:path";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "sample-standards.json");
const heading = (page) => page.getByRole("heading", { level: 1 });
const where = (page) => page.locator(".plans-path-line");
const details = (page) => page.getByRole("complementary", { name: "Details" });
const timeline = (page) => page.getByRole("group", { name: "Timeline" });
const bars = (page) => timeline(page).locator(".ftl-bar");
const checks = (page) => timeline(page).locator(".ftl-check");
const saved = (page, at = page) => expect(at.getByRole("status").filter({ hasText: "Saved" }).first()).toBeVisible();

async function loadStandards(page) {
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 1 standards pack/)).toBeVisible();
}

// A new folder (N), named on its cover. Ends on the cover.
async function newFolder(page, title) {
  await page.goto("/#/classwork");
  await expect(where(page)).toHaveText("All folders");
  await page.keyboard.press("n");
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.press("Escape"); // leave the box
  await page.keyboard.press("Escape"); // open folder → cover
  await page.locator("#u-title").fill(title);
  await page.locator("#u-title").blur();
  await expect(where(page)).toHaveText(`All folders ▸ ${title}`);
}

// New classwork in the folder (I, type its title, Enter): it goes on the
// first open day and stays selected, so its type can be set in the right
// panel. Its days are set on the timeline, as a teacher would: click it,
// then the keys for earlier / later and shorter / longer. Ends in the open
// folder with it selected.
async function addItem(page, title, { type, start, days } = {}) {
  await page.keyboard.press("i");
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape"); // leave the box; the new classwork stays selected
  const editor = details(page);
  await expect(editor.locator("#i-title")).toHaveValue(title);
  if (type) await editor.getByLabel("Type").selectOption({ label: type });
  if (start || days) {
    const now = await page.evaluate(async (title) => {
      const i = (await (await import("/src/data/classwork.js")).listAllItems()).find((x) => x.title === title);
      return [i.startDay, i.days];
    }, title);
    await timeline(page).locator(`[aria-label^="${title},"]`).click();
    const press = async (key, n) => {
      for (let k = 0; k < Math.abs(n); k++) await page.keyboard.press(n > 0 ? key[1] : key[0]);
    };
    if (start) await press(["ArrowLeft", "ArrowRight"], start - now[0]);
    if (days) await press(["Shift+ArrowLeft", "Shift+ArrowRight"], days - now[1]);
  }
  await expect
    .poll(() =>
      page.evaluate(async (title) => {
        const i = (await (await import("/src/data/classwork.js")).listAllItems()).find((x) => x.title === title);
        return i && [i.startDay, i.days];
      }, title),
    )
    .toEqual([start ?? expect.any(Number), days ?? expect.any(Number)]);
}

test("old #/assignments links open Plans", async ({ page }) => {
  await page.goto("/#/assignments");
  await expect(heading(page)).toHaveText("Plans");
});

test("a folder with a timeline of overlapping classwork", async ({ page }) => {
  await newFolder(page, "Coil pots");
  await addItem(page, "Intro");
  await addItem(page, "Coil practice", { start: 2, days: 2 });
  await addItem(page, "Exit ticket: coils", { type: "Exit ticket", start: 3 });
  await addItem(page, "Build the pot", { type: "Project work", start: 4, days: 4 });

  // Bars for the main classwork; the exit ticket fills its day in the Exit tickets row.
  await expect(bars(page)).toHaveCount(3);
  await expect(checks(page)).toHaveCount(1);
  // Screen readers hear the days; the bars sit in the right columns.
  await expect(timeline(page).getByRole("button", { name: "Coil practice, Lesson / work day, days 2 to 3" })).toBeVisible();
  await expect(timeline(page).getByRole("button", { name: "Exit ticket: coils, Exit ticket, day 3" })).toBeVisible();
  await expect(timeline(page).getByRole("button", { name: /^Build the pot,/ })).toHaveAttribute("style", /grid-column: 5 \/ span 4/);
  await expect(checks(page)).toContainText("E");

  // With nothing selected, the right panel sums up the folder.
  await page.keyboard.press("Escape");
  await expect(details(page)).toContainText("7 class days");

  await page.reload();
  await expect(bars(page)).toHaveCount(3);
});

test("keyboard: select classwork, move it, change its length", async ({ page }) => {
  await newFolder(page, "Keys");
  await addItem(page, "A");
  await addItem(page, "B", { start: 2 });
  await timeline(page).getByRole("button", { name: /^A,/ }).click();
  await page.keyboard.press("ArrowDown");
  await expect(details(page).locator("#i-title")).toHaveValue("B");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  // The right panel shows the days as text (they change on the timeline).
  await expect(details(page).locator(".days-fields")).toHaveText("Days 4–5 · 2 class days");
  await expect(timeline(page).getByRole("button", { name: "B, Lesson / work day, days 4 to 5" })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).find((i) => i.title === "B").startDay)).toBe(4);
  await page.reload();
  await expect(timeline(page).getByRole("button", { name: "B, Lesson / work day, days 4 to 5" })).toBeVisible();

  // ⌫ takes it off the timeline (it stays in the folder); again, it asks to delete it.
  await timeline(page).getByRole("button", { name: /^B,/ }).click();
  await page.keyboard.press("Backspace");
  await expect(bars(page)).toHaveCount(1);
  await expect(details(page).locator(".days-fields")).toHaveText("No day yet");
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: "Delete B?" }).getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).some((i) => i.title === "B"))).toBe(false);
});

test("do-nows and exit tickets get their own rows; Alt+↑/↓ changes the order of classwork starting the same day", async ({ page }) => {
  await newFolder(page, "Order");
  await addItem(page, "Ticket", { type: "Exit ticket", start: 1 });
  await addItem(page, "Warm-up", { type: "Do-now / warm-up", start: 1 });
  await addItem(page, "First", { start: 1 });
  await addItem(page, "Second", { start: 1 });
  await addItem(page, "Later", { start: 2 });
  await page.reload();
  // Each quick check fills its day in its own kind's row.
  await expect(timeline(page).locator('.ftl-quick[data-type="do-now"] .ftl-check')).toHaveAccessibleName(/^Warm-up,/);
  await expect(timeline(page).locator('.ftl-quick[data-type="exit-ticket"] .ftl-check')).toHaveAccessibleName(/^Ticket,/);
  const names = () => bars(page).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label").split(",")[0]));
  await expect.poll(names).toEqual(["First", "Second", "Later"]);

  // Move Second up: it stays there after a reload.
  await timeline(page).getByRole("button", { name: /^Second,/ }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(names).toEqual(["Second", "First", "Later"]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.locator(".toolbar-status")).toContainText("Already first of the classwork starting on day 1.");
  await page.reload();
  await expect.poll(names).toEqual(["Second", "First", "Later"]);

  // Only classwork starting the same day changes places.
  await timeline(page).getByRole("button", { name: /^Later,/ }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.locator(".toolbar-status")).toContainText("Nothing else starts on day 2");
});

test("standards and targets on the cover; classwork picks from the folder's", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Fractions");
  await page.locator("#u-grade").selectOption({ label: "3rd grade" });
  await page.locator("#u-standards").getByRole("button", { name: "Choose standards…" }).click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await expect(picker.locator(".pick-item")).toHaveCount(2);
  await picker.getByLabel(/T:1\.3/).check();
  await picker.getByLabel(/T:2\.3/).check();
  await picker.getByRole("button", { name: "Done" }).click();

  const targets = page.locator("#u-targets");
  await targets.getByLabel(/Write a new target/).fill("I can compare fractions.");
  await page.keyboard.press("Enter");
  await expect(targets.locator(".chip")).toHaveCount(1);
  await targets.getByLabel(/Write a new target/).blur();

  await addItem(page, "Fraction quiz", { type: "Quiz / test" });
  await expect(details(page)).toContainText("Covers (from Fractions)");
  await details(page).getByLabel(/T:1\.3/).check();
  await details(page).getByLabel("I can compare fractions.").check();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems())[0].targetIds.length)).toBe(1);
  await page.reload();
  await timeline(page).getByRole("button", { name: /^Fraction quiz,/ }).click();
  await expect(details(page).getByLabel(/T:1\.3/)).toBeChecked();
  await expect(details(page).getByLabel(/T:2\.3/)).not.toBeChecked();
});

test("a folder has several objectives, each covering some of its standards and targets", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Fractions");
  await page.locator("#u-grade").selectOption({ label: "3rd grade" });
  await page.locator("#u-standards").getByRole("button", { name: "Choose standards…" }).click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await picker.getByLabel(/T:1\.3/).check();
  await picker.getByLabel(/T:2\.3/).check();
  await picker.getByRole("button", { name: "Done" }).click();
  const targets = page.locator("#u-targets");
  await targets.getByLabel(/Write a new target/).fill("I can name a fraction.");
  await page.keyboard.press("Enter");
  await expect(targets.locator(".chip")).toHaveCount(1);
  await targets.getByLabel(/Write a new target/).blur();

  // O adds an objective and puts the cursor in it.
  const objectives = page.locator("#u-objectives");
  const objective = (n) => objectives.locator(".cover-objective").nth(n);
  await page.keyboard.press("o");
  await expect(objective(0).locator("textarea")).toBeFocused();
  await page.keyboard.type("Compare fractions.");
  await objective(0).locator("textarea").blur();
  // Covers… picks from the folder's standards and targets.
  const covers = page.getByRole("dialog", { name: "What this objective covers" });
  await objective(0).getByRole("button", { name: "Covers…" }).click();
  await covers.getByLabel(/T:1\.3/).check();
  await covers.getByLabel("I can name a fraction.").check();
  await covers.getByRole("button", { name: "Done" }).click();
  await expect(objective(0)).toContainText("Covers T:1.3 and 1 learning target.");

  // A second objective; a target goes with one objective, so ticking it
  // here takes it off the first.
  await objectives.getByRole("button", { name: /\+ Objective/ }).click();
  await page.keyboard.type("Add fractions.");
  await objective(1).locator("textarea").blur();
  await objective(1).getByRole("button", { name: "Covers…" }).click();
  await covers.getByLabel("I can name a fraction.").check();
  await covers.getByRole("button", { name: "Done" }).click();
  await expect(objective(1)).toContainText("Covers 1 learning target.");
  await expect(objective(0)).toContainText("Covers T:1.3.");
  await saved(page);

  await page.reload();
  await expect(objective(0).locator("textarea")).toHaveValue("Compare fractions.");
  await expect(objective(1).locator("textarea")).toHaveValue("Add fractions.");
  await expect(objective(0)).toContainText("Covers T:1.3.");

  // Removing an objective (it has words, so it asks first).
  await objective(0).hover();
  await objective(0).getByRole("button", { name: "Remove objective" }).click();
  await page.getByRole("dialog", { name: "Remove this objective?" }).getByRole("button", { name: "Remove" }).click();
  await expect(objectives.locator(".cover-objective")).toHaveCount(1);
  await expect(objective(0).locator("textarea")).toHaveValue("Add fractions.");
});

test("a folder can cover a range of grades; the standards picker starts on the range", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Lines");
  await page.locator("#u-grade").selectOption({ label: "Kindergarten" });
  await page.locator("#u-grade-to").selectOption({ label: "3rd grade" });
  await page.locator("#u-standards").getByRole("button", { name: "Choose standards…" }).click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await expect(picker.getByLabel("Grade")).toHaveValue("range");
  await expect(picker.getByLabel("Grade").locator("option:checked")).toHaveText("K–3rd grade");
  await expect(picker.locator(".pick-item")).toHaveCount(3);
  await picker.getByRole("button", { name: "Cancel" }).click();

  // A first grade after the last one clears the last one.
  await page.locator("#u-grade").selectOption({ label: "5th grade" });
  await expect(page.locator("#u-grade-to")).toHaveValue("");
  await page.locator("#u-grade-to").selectOption({ label: "8th grade" });
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0]?.gradeTo)).toBe("8");
  await page.reload();
  await expect(page.locator("#u-grade-to")).toHaveValue("8");
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  await expect(page.locator(".plans-folder-card")).toContainText("5th–8th grade");
});

test("classwork not in a folder, with its own grade, standards, and question", async ({ page }) => {
  await loadStandards(page);
  await page.goto("/#/classwork");
  await expect(where(page)).toHaveText("All folders");
  await page.keyboard.press("Shift+N");
  await expect(page.locator("#i-title")).toBeFocused();
  await page.keyboard.type("Friday warm-up");
  await page.getByLabel(/Question/).fill("What did you make this week?");
  await page.getByLabel("Grade level").selectOption({ label: "Kindergarten" });
  await page.getByRole("button", { name: "Choose standards…" }).click();
  await expect(page.getByRole("dialog").locator(".pick-item")).toHaveText([/T:1\.K/]);
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await saved(page);

  await page.reload();
  await expect(page.locator("#i-title")).toHaveValue("Friday warm-up");
  await expect(page.getByLabel(/Question/)).toHaveValue("What did you make this week?");
  // On the shelf it's listed under Not in a folder.
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  const left = page.getByRole("complementary", { name: "Plans" });
  await expect(left.getByRole("heading", { name: "Not in a folder" })).toBeVisible();
  await expect(left.locator(".classwork-list")).toContainText("Friday warm-up");
  await expect(page.locator(".plans-loose")).toContainText("Friday warm-up");
});

test("duplicate and delete a folder with its classwork", async ({ page }) => {
  await newFolder(page, "Masks");
  await addItem(page, "Sketch");
  await addItem(page, "Sculpt", { start: 2, days: 3 });
  await page.keyboard.press("Escape"); // let go of the classwork
  await page.keyboard.press("Escape"); // open folder → cover
  await page.getByRole("button", { name: "Duplicate folder" }).click();
  // The copy opens, with its classwork.
  await expect(where(page)).toHaveText(/Masks \(copy\)$/);
  await expect(bars(page)).toHaveCount(2);
  await page.keyboard.press("Escape"); // open folder → cover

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
  await newFolder(page, "Masks");
  await addItem(page, "Sketch");
  await page.keyboard.press("Escape"); // let go of the classwork
  await expect(where(page)).toHaveText("All folders ▸ Masks");
  await page.keyboard.press("Backspace");
  const dialog = page.getByRole("dialog", { name: "Delete Masks?" });
  await expect(dialog).toContainText("1 classwork item");
  await dialog.getByRole("button", { name: "Delete folder" }).click();
  const count = await page.evaluate(async () => (await import("/src/data/classwork.js")).listUnits().then((u) => u.length));
  expect(count).toBe(0);
});

test("assignments from before folders are converted, nothing lost", async ({ context }) => {
  // A browser that used the app before folders existed (database version 4).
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
  await expect(page.locator("#u-objectives textarea").first()).toHaveValue("Build a pot.");
  await expect(page.locator(".plans-stack")).toHaveAccessibleName(/\(1 classwork\)/);
  await page.keyboard.press("Escape"); // cover → shelf
  await left.getByRole("button", { name: /Warm-up/ }).click();
  await expect(page.getByLabel(/Question/)).toHaveValue("What is clay?");
});

test("text being typed in a new target survives a background save", async ({ page }) => {
  await newFolder(page, "Typing");
  const input = page.locator("#u-targets").getByLabel(/Write a new target/);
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
  await expect(page.locator("#u-targets .chip")).toHaveText([/I can keep typing\./]);
});

test("stepping in and out: shelf, cover, open folder; Close folder; where you were is remembered", async ({ page }) => {
  await newFolder(page, "Coil pots");
  await addItem(page, "Intro");
  await addItem(page, "Coil practice", { start: 2, days: 2 });
  await expect(where(page)).toHaveText("All folders ▸ Coil pots ▸ Coil practice");
  // No left panel inside a folder; the right panel shows the classwork.
  await expect(page.getByRole("complementary", { name: "Plans" })).toBeHidden();
  // Esc: let go of the classwork, then close the folder (its cover).
  await page.keyboard.press("Escape");
  await expect(where(page)).toHaveText("All folders ▸ Coil pots");
  await page.keyboard.press("Escape");
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect(details(page)).toBeHidden();
  await expect(page.locator(".cover-written")).toContainText("3 class days · 2 classwork");
  // The classwork sticks out of the cover, and has the keyboard: Enter opens.
  await expect(page.locator(".plans-sheet-title")).toHaveText(["Coil practice", "Intro"]);
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(bars(page)).toHaveCount(2);
  // Close folder (the strip at the bottom) goes back to the cover; Esc to the shelf.
  await page.getByRole("button", { name: /^Close folder/ }).click();
  await expect(page.locator(".plans-cover")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".plans-folder-card")).toHaveText(/Coil pots/);
  await expect(page.locator(".plans-folder-card")).toBeFocused(); // back where you came from
  await expect(page.getByRole("complementary", { name: "Plans" })).toBeVisible();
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
  await newFolder(page, "Wording");
  const targets = page.locator("#u-targets");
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
  await expect(targets.locator(".chip")).toHaveText([/I can draw a line\./]);
  // Clicking somewhere else lets go of the highlight.
  await targets.locator(".chip-main").click();
  await expect(page.locator(".chip.selected")).toHaveCount(1);
  await page.locator(".cover-written dt").first().click();
  await expect(page.locator(".chip.selected")).toHaveCount(0);
});

test("Shift+P prints the selected do-now or exit ticket as two slips on a sheet", async ({ page }) => {
  await newFolder(page, "Coil pots");
  await addItem(page, "Intro");
  // Print slips and Edit rubric show on the toolbar only when they apply.
  await expect(page.locator('[data-action="classwork-print-slips"]')).toBeHidden();
  await page.keyboard.press("Shift+P"); // a lesson: says why not
  await expect(page.locator(".toolbar-status")).toContainText("Slips are for do-nows, exit tickets and Feedback");
  await details(page).locator("#i-scoring").selectOption("rubric");
  await expect(page.locator('[data-action="classwork-edit-scoring"]')).toBeVisible();
  await details(page).locator("#i-scoring").selectOption("none");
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
